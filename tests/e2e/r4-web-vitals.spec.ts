import { expect, test } from "@playwright/test";
import { getAdminCookies } from "./admin-session";

interface WebVitalsMetrics {
  lcpMs: number;
  cls: number;
  inpMs: number;
}

declare global {
  interface Window {
    __ojVitals?: WebVitalsMetrics;
  }
}

test("v1.0 R4: Core Web Vitals stay within LCP<=2.5s, INP<=200ms, CLS<=0.1", async ({
  browser,
}) => {
  const cookies = await getAdminCookies(browser);
  const context = await browser.newContext();
  await context.addCookies(cookies);

  const page = await context.newPage();
  await page.addInitScript(() => {
    const vitals: WebVitalsMetrics = { lcpMs: 0, cls: 0, inpMs: 0 };
    window.__ojVitals = vitals;

    try {
      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) {
          vitals.lcpMs = Math.max(vitals.lcpMs, last.startTime);
        }
      }).observe({ type: "largest-contentful-paint", buffered: true });
    } catch {
      // Browser engine without LCP observer support.
    }

    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & {
            hadRecentInput?: boolean;
            value?: number;
          };
          if (!shift.hadRecentInput && typeof shift.value === "number") {
            vitals.cls += shift.value;
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
    } catch {
      // Browser engine without layout-shift observer support.
    }

    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const eventEntry = entry as PerformanceEntry & { duration?: number };
          if (typeof eventEntry.duration === "number") {
            vitals.inpMs = Math.max(vitals.inpMs, eventEntry.duration);
          }
        }
      }).observe({
        type: "event",
        buffered: true,
        durationThreshold: 16,
      } as PerformanceObserverInit);
    } catch {
      // Browser engine without Event Timing observer support.
    }
  });

  const results: Record<string, WebVitalsMetrics> = {};
  for (const route of ["/", "/problems", "/problems/a-plus-b"]) {
    await page.goto(route, { waitUntil: "networkidle" });
    await page.locator("#main-content").waitFor({ state: "visible" });
    await page.locator("#main-content").click({ position: { x: 20, y: 20 } });
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(150);
    await page.keyboard.press("Escape");

    const metrics = await page.evaluate(() => {
      return window.__ojVitals ?? { lcpMs: 0, cls: 0, inpMs: 0 };
    });
    results[route] = {
      lcpMs: Number(metrics.lcpMs.toFixed(2)),
      cls: Number(metrics.cls.toFixed(4)),
      inpMs: Number(metrics.inpMs.toFixed(2)),
    };

    expect(metrics.lcpMs).toBeLessThanOrEqual(2500);
    expect(metrics.cls).toBeLessThanOrEqual(0.1);
    expect(metrics.inpMs).toBeLessThanOrEqual(200);
  }

  console.log("CWV_METRICS", JSON.stringify(results));
  await context.close();
});
