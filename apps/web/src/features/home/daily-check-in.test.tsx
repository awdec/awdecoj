import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiRequestError } from "@/lib/api";
import type { DailyCheckInResponse } from "./api";
import { createDailyCheckIn, getDailyCheckIn } from "./api";
import { DailyCheckInCard } from "./daily-check-in";

vi.mock("./api", () => ({
  getDailyCheckIn: vi.fn(),
  createDailyCheckIn: vi.fn(),
}));

const getMock = vi.mocked(getDailyCheckIn);
const createMock = vi.mocked(createDailyCheckIn);

const quote = {
  content: "千淘万漉虽辛苦，吹尽狂沙始到金。",
  source: "刘禹锡",
};

function response(
  totalDays: number,
  streakDays: number,
  today: DailyCheckInResponse["today"] = null,
  checkInDate = "2026-12-24",
): DailyCheckInResponse {
  return {
    checkInDate,
    timeZone: "Asia/Shanghai",
    totalDays,
    streakDays,
    today,
  };
}

function renderCard() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <DailyCheckInCard timeZone="Asia/Shanghai" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-24T12:00:00Z"));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.useRealTimers();
});

describe("DailyCheckInCard", () => {
  it("keeps the successful draw if the following refresh fails", async () => {
    getMock.mockResolvedValueOnce(response(0, 0)).mockRejectedValue(new Error("offline"));
    createMock.mockResolvedValue(response(1, 1, { fortune: "吉", quote }));
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "立即打卡" }));
    expect(await screen.findByRole("button", { name: "今日已打卡" })).toBeDisabled();
    expect(screen.getByTestId("daily-check-in-fortune")).toHaveTextContent("吉");
    expect(screen.getByText("总打卡天数").parentElement).toHaveTextContent("1");
  });

  it("disables another draw after a timezone conflict", async () => {
    getMock.mockResolvedValue(response(0, 0));
    createMock.mockRejectedValue(new ApiRequestError("conflict", 409, "already_checked_in"));
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "立即打卡" }));
    expect(await screen.findByRole("button", { name: "今日已打卡" })).toBeDisabled();
    expect(screen.queryByText("重试打卡")).toBeNull();
  });

  it("checks in once, shows the drawn fortune and quote, and updates both counters", async () => {
    const checked = response(3, 2, { fortune: "大吉", quote });
    getMock.mockResolvedValueOnce(response(2, 1)).mockResolvedValue(checked);
    let resolveCreate!: (value: DailyCheckInResponse) => void;
    createMock.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    renderCard();

    const initialButton = await screen.findByRole("button", { name: "立即打卡" });
    expect(initialButton).toBeEnabled();
    expect(screen.getByText("总打卡天数").parentElement).toHaveTextContent("2");
    expect(screen.getByText("连续打卡天数").parentElement).toHaveTextContent("1");
    expect(getMock.mock.calls.at(0)?.[0]).toBe("Asia/Shanghai");

    fireEvent.click(initialButton);
    expect(await screen.findByRole("button", { name: "打卡中…" })).toBeDisabled();
    await act(async () => {
      resolveCreate(checked);
    });

    expect(await screen.findByRole("button", { name: "今日已打卡" })).toBeDisabled();
    expect(screen.getByText("今日运势：")).toBeInTheDocument();
    expect(screen.getByTestId("daily-check-in-fortune")).toHaveTextContent("大吉");
    expect(screen.getByLabelText("今日语录")).toHaveTextContent(quote.content);
    expect(screen.getByLabelText("今日语录")).toHaveTextContent("刘禹锡");
    expect(screen.getByText("总打卡天数").parentElement).toHaveTextContent("3");
    expect(screen.getByText("连续打卡天数").parentElement).toHaveTextContent("2");
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls.at(0)?.[0]).toBe("Asia/Shanghai");
  });

  it("restores an existing daily result and prevents another draw", async () => {
    getMock.mockResolvedValue(
      response(4, 3, {
        fortune: "吉",
        quote,
      }),
    );
    renderCard();

    expect(await screen.findByTestId("daily-check-in-fortune")).toHaveTextContent("吉");
    const button = screen.getByRole("button", { name: "今日已打卡" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(createMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText("今日语录")).toHaveTextContent("刘禹锡");
  });

  it.each([
    ["吉", "text-green-700"],
    ["大吉", "text-green-900"],
    ["凶", "text-slate-500"],
    ["大凶", "text-slate-800"],
  ] as const)(
    "styles %s with the requested size, calligraphy font, and text color without a background box",
    async (fortune, textColor) => {
      getMock.mockResolvedValue(response(1, 1, { fortune, quote }));
      renderCard();

      const result = await screen.findByTestId("daily-check-in-fortune");
      expect(result).toHaveClass("text-5xl", "font-calligraphy", "tracking-wider", textColor);
      expect(result.className).not.toMatch(/\bbg-|\bborder-/);
    },
  );

  it("advances to a new local day while the homepage stays open", async () => {
    let advanceDate: (() => void) | undefined;
    vi.spyOn(window, "setInterval").mockImplementation(((
      callback: TimerHandler,
      delay?: number,
    ) => {
      if (delay === 30_000 && typeof callback === "function") {
        advanceDate = callback as () => void;
      }
      return 1;
    }) as typeof window.setInterval);
    getMock
      .mockResolvedValueOnce(response(1, 1, { fortune: "吉", quote }))
      .mockResolvedValueOnce(response(1, 1, null, "2026-12-25"));
    renderCard();

    expect(await screen.findByTestId("daily-check-in-fortune")).toHaveTextContent("吉");
    const callback = advanceDate;
    if (!callback) throw new Error("local-date refresh was not scheduled");
    vi.setSystemTime(new Date("2026-12-24T16:30:00Z"));
    await act(async () => callback());

    expect(await screen.findByRole("button", { name: "立即打卡" })).toBeEnabled();
    expect(screen.queryByTestId("daily-check-in-fortune")).toBeNull();
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it("does not let a late previous-day mutation poison the new day", async () => {
    let advanceDate: (() => void) | undefined;
    vi.spyOn(window, "setInterval").mockImplementation(((
      callback: TimerHandler,
      delay?: number,
    ) => {
      if (delay === 30_000 && typeof callback === "function") {
        advanceDate = callback as () => void;
      }
      return 1;
    }) as typeof window.setInterval);
    let resolveCreate!: (value: DailyCheckInResponse) => void;
    createMock.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    getMock
      .mockResolvedValueOnce(response(0, 0))
      .mockResolvedValueOnce(response(1, 1, null, "2026-12-25"));
    renderCard();

    fireEvent.click(await screen.findByRole("button", { name: "立即打卡" }));
    expect(await screen.findByRole("button", { name: "打卡中…" })).toBeDisabled();
    const callback = advanceDate;
    if (!callback) throw new Error("local-date refresh was not scheduled");
    vi.setSystemTime(new Date("2026-12-24T16:30:00Z"));
    await act(async () => callback());
    await waitFor(() => {
      expect(screen.getByText("总打卡天数").parentElement).toHaveTextContent("1");
    });

    await act(async () => {
      resolveCreate(response(1, 1, { fortune: "吉", quote }));
    });
    expect(await screen.findByRole("button", { name: "立即打卡" })).toBeEnabled();
    expect(screen.queryByTestId("daily-check-in-fortune")).toBeNull();
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it("renders the server's date instead of locking on client clock skew", async () => {
    getMock.mockResolvedValue(response(0, 0, null, "2026-12-23"));
    renderCard();

    expect(await screen.findByRole("button", { name: "立即打卡" })).toBeEnabled();
    expect(screen.getByText("总打卡天数").parentElement).toHaveTextContent("0");
  });

  it("reconciles server-day rollover even when the client date stays fixed", async () => {
    let refreshServer: (() => void) | undefined;
    vi.spyOn(window, "setInterval").mockImplementation(((
      callback: TimerHandler,
      delay?: number,
    ) => {
      if (delay === 60_000 && typeof callback === "function") {
        refreshServer = callback as () => void;
      }
      return 1;
    }) as typeof window.setInterval);
    getMock
      .mockResolvedValueOnce(response(0, 0))
      .mockResolvedValueOnce(response(1, 1, null, "2026-12-25"));
    createMock.mockRejectedValue(new Error("offline"));
    renderCard();

    fireEvent.click(await screen.findByRole("button", { name: "立即打卡" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("打卡失败，请稍后重试。");
    const callback = refreshServer;
    if (!callback) throw new Error("authoritative refetch was not scheduled");
    await act(async () => callback());

    expect(await screen.findByRole("button", { name: "立即打卡" })).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it("hides a stale mutation error after a visibility refetch finds today's record", async () => {
    getMock
      .mockResolvedValueOnce(response(0, 0))
      .mockResolvedValueOnce(response(1, 1, { fortune: "大吉", quote }));
    createMock.mockRejectedValue(new Error("offline"));
    renderCard();

    fireEvent.click(await screen.findByRole("button", { name: "立即打卡" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("打卡失败，请稍后重试。");
    await act(async () => {
      window.dispatchEvent(new Event("visibilitychange"));
    });

    expect(await screen.findByTestId("daily-check-in-fortune")).toHaveTextContent("大吉");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "今日已打卡" })).toBeDisabled();
  });

  it("keeps the persisted draw visible when a background refetch fails", async () => {
    getMock
      .mockResolvedValueOnce(response(3, 2, { fortune: "吉", quote }))
      .mockRejectedValueOnce(new Error("transient network error"));
    renderCard();

    expect(await screen.findByTestId("daily-check-in-fortune")).toHaveTextContent("吉");
    await act(async () => {
      window.dispatchEvent(new Event("visibilitychange"));
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("状态刷新失败");
    expect(screen.getByTestId("daily-check-in-fortune")).toHaveTextContent("吉");
    expect(screen.getByText("总打卡天数").parentElement).toHaveTextContent("3");
  });

  it("shows a Chinese error and allows retrying a failed check-in", async () => {
    getMock
      .mockResolvedValueOnce(response(0, 0))
      .mockResolvedValue(response(1, 1, { fortune: "凶", quote }));
    createMock
      .mockRejectedValueOnce(new Error("network unavailable"))
      .mockResolvedValueOnce(response(1, 1, { fortune: "凶", quote }));
    renderCard();

    fireEvent.click(await screen.findByRole("button", { name: "立即打卡" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("打卡失败，请稍后重试。");
    const retry = screen.getByRole("button", { name: "重试打卡" });
    expect(retry).toBeEnabled();
    fireEvent.click(retry);

    expect(await screen.findByRole("button", { name: "今日已打卡" })).toBeDisabled();
    expect(screen.getByTestId("daily-check-in-fortune")).toHaveTextContent("凶");
    expect(createMock).toHaveBeenCalledTimes(2);
  });

  it("retries loading when the initial status request fails", async () => {
    getMock.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(response(0, 0));
    renderCard();

    expect(await screen.findByRole("alert")).toHaveTextContent("打卡记录加载失败，请重试。");
    fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
    expect(await screen.findByRole("button", { name: "立即打卡" })).toBeEnabled();
    expect(getMock).toHaveBeenCalledTimes(2);
  });
});
