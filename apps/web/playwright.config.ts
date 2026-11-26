import { defineConfig, devices } from "@playwright/test";

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const requestedBrowsers = (process.env.E2E_BROWSERS ?? "chromium,firefox,webkit")
  .split(",")
  .map((item) => item.trim().toLowerCase())
  .filter(Boolean);

const allProjects = [
  {
    name: "chromium",
    use: {
      ...devices["Desktop Chrome"],
      launchOptions: executablePath
        ? { executablePath, args: ["--no-sandbox", "--disable-gpu"] }
        : undefined,
    },
  },
  {
    name: "firefox",
    use: {
      ...devices["Desktop Firefox"],
    },
  },
  {
    name: "webkit",
    use: {
      ...devices["Desktop Safari"],
    },
  },
];

export default defineConfig({
  testDir: "../../tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:5173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: allProjects.filter((project) => requestedBrowsers.includes(project.name)),
  webServer: {
    command: "make -C ../.. dev",
    // The Vite proxy path proves both the Web listener and API are ready.
    url: "http://127.0.0.1:5173/api/v1/readyz",
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
