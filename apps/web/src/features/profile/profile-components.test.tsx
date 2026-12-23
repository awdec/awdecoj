import { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import * as authApi from "@/lib/auth";
import type { AuthUser, PublicUser } from "@/lib/auth";
import { AccountSettingsDialog } from "./account-settings-dialog";
import { LanguageBreakdown } from "./language-breakdown";
import { ProfileHeatmap } from "./profile-heatmap";
import { ProfileHeader } from "./profile-header";
import { SolvedOverviewCard } from "./solved-overview-card";

vi.mock("@/features/auth/use-auth", () => ({
  useAuth: () => ({
    refresh: vi.fn().mockResolvedValue(undefined),
  }),
}));

afterEach(cleanup);

function withRouter(ui: ReactNode, initialPath = "/") {
  const root = createRootRoute({
    component: () => ui,
  });
  const index = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => ui,
  });
  const problems = createRoute({
    getParentRoute: () => root,
    path: "/problems",
    component: () => <div>题库</div>,
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [initialPath] }),
    routeTree: root.addChildren([index, problems]),
  });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

const publicUser: PublicUser = {
  id: "u1",
  username: "alice",
  displayName: "Alice",
  avatarId: 0,
  bio: "第一行\n第二行",
  createdAt: "2026-01-05T00:00:00Z",
};

describe("ProfileHeader", () => {
  it("renders the saved preset on a visitor view", async () => {
    withRouter(<ProfileHeader user={{ ...publicUser, avatarId: 20 }} isOwnProfile={false} />);
    expect(await screen.findByRole("img", { name: "围巾企鹅" })).toHaveAttribute(
      "src",
      "/avatars/20.webp",
    );
  });
  it("shows edit button and badge only on own profile", async () => {
    const onEdit = vi.fn();
    withRouter(<ProfileHeader user={publicUser} isOwnProfile onEditProfile={onEdit} />);
    const button = await screen.findByRole("button", { name: "编辑资料" });
    expect(screen.getByTestId("user-bio")).toHaveTextContent("第一行");
    expect(screen.getByText("本人")).toBeInTheDocument();
    fireEvent.click(button);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("hides settings entry for visitors", async () => {
    withRouter(<ProfileHeader user={publicUser} isOwnProfile={false} />);
    await screen.findByText("Alice");
    expect(screen.queryByRole("button", { name: "编辑资料" })).not.toBeInTheDocument();
    expect(screen.queryByText("本人")).not.toBeInTheDocument();
  });

  it("places a yellow ICPC-right pill toggle left of edit profile and switches to blue IOI", async () => {
    const onJudgeModeChange = vi.fn();
    const onEditProfile = vi.fn();
    withRouter(
      <ProfileHeader
        user={publicUser}
        isOwnProfile
        onEditProfile={onEditProfile}
        judgeMode="icpc"
        onJudgeModeChange={onJudgeModeChange}
      />,
    );
    const editButton = await screen.findByRole("button", { name: "编辑资料" });
    const toggle = screen.getByRole("switch", { name: /左 IOI 右 ICPC/ });
    expect(toggle.compareDocumentPosition(editButton)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(toggle).toHaveTextContent("IOI");
    expect(toggle).toHaveTextContent("ICPC");
    expect(toggle.className).toContain("rounded-full");
    expect(toggle.className).toContain("border-yellow-400/70");
    expect(screen.getByTestId("judge-mode-thumb").className).toContain("bg-yellow-400");
    expect(screen.getByTestId("judge-mode-thumb").className).toContain("translate-x-full");

    fireEvent.click(toggle);
    expect(onJudgeModeChange).toHaveBeenCalledWith("ioi");
    expect(onEditProfile).not.toHaveBeenCalled();
  });

  it("hides the judge mode switch on visitor profiles", async () => {
    withRouter(
      <ProfileHeader
        user={publicUser}
        isOwnProfile={false}
        judgeMode="ioi"
        onJudgeModeChange={() => undefined}
      />,
    );
    await screen.findByText("Alice");
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByTestId("profile-header-actions")).not.toBeInTheDocument();
  });
});

describe("LanguageBreakdown", () => {
  it("renders progress bars with percentage labels", async () => {
    withRouter(<LanguageBreakdown languageStats={[{ language: "cpp20", count: 4 }]} />);
    const bar = await screen.findByRole("progressbar", { name: "C++20 提交占比" });
    expect(bar).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByText(/4 次 · 100%/)).toBeInTheDocument();
  });
});

describe("SolvedOverviewCard", () => {
  it("renders easy, medium and hard solved problem counts", async () => {
    withRouter(
      <SolvedOverviewCard
        stats={{ solvedProblems: 9, solvedByDifficulty: { easy: 5, medium: 3, hard: 1 } }}
        isOwnProfile
      />,
    );
    expect(await screen.findByText("各难度通过")).toBeInTheDocument();
    expect(screen.getByText("简单")).toBeInTheDocument();
    expect(screen.getByText("中等")).toBeInTheDocument();
    expect(screen.getByText("困难")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("shows placeholders instead of fake zeroes when API has not provided difficulty counts", async () => {
    withRouter(<SolvedOverviewCard stats={{ solvedProblems: 9 }} isOwnProfile={false} />);
    await screen.findByText("各难度通过");
    expect(screen.getAllByText("—")).toHaveLength(3);
  });
});

describe("ProfileHeatmap", () => {
  it("exposes accessible date cells and primary-token classes", async () => {
    const today = new Date().toISOString().slice(0, 10);
    withRouter(<ProfileHeatmap points={[{ date: today, count: 9 }]} />);
    const cell = await screen.findByRole("button", { name: `${today}：9 次提交` });
    expect(cell.className).toContain("bg-primary");
    expect(screen.getByText(/活跃 1 天/)).toBeInTheDocument();
  });
});

const authUser: AuthUser = {
  ...publicUser,
  email: "alice@example.com",
  roles: ["user"],
  status: "ACTIVE",
};

describe("AccountSettingsDialog", () => {
  it("keeps profile edits compatible with servers predating avatars", async () => {
    const legacy = { ...authUser, avatarId: undefined };
    const update = vi.spyOn(authApi, "updateMe").mockResolvedValue(authUser);
    try {
      withRouter(<AccountSettingsDialog user={legacy} open onOpenChange={() => undefined} />);
      await screen.findByText(/当前服务尚不支持头像/);
      expect(screen.queryByRole("radio")).not.toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("个人简介"), { target: { value: "更新简介" } });
      fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
      await screen.findByText("个人资料已更新");
      expect(update).toHaveBeenCalledWith({
        displayName: authUser.displayName,
        email: authUser.email,
        bio: "更新简介",
      });
    } finally {
      update.mockRestore();
    }
  });
  it("submits the selected preset with the profile", async () => {
    const update = vi.spyOn(authApi, "updateMe").mockResolvedValue({ ...authUser, avatarId: 1 });
    try {
      withRouter(<AccountSettingsDialog user={authUser} open onOpenChange={() => undefined} />);
      fireEvent.click(await screen.findByRole("radio", { name: "耳机黑猫" }));
      expect(update).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "保存资料" }));
      await screen.findByText("个人资料已更新");
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ avatarId: 1 }));
    } finally {
      update.mockRestore();
    }
  });
  it("offers all presets and restores the initial", async () => {
    withRouter(<AccountSettingsDialog user={authUser} open onOpenChange={() => undefined} />);
    const initial = await screen.findByRole("radio", { name: "默认头像" });
    expect(initial).toBeChecked();
    expect(screen.getAllByRole("radio")).toHaveLength(21);
    const penguin = screen.getByRole("radio", { name: "围巾企鹅" });
    fireEvent.click(penguin);
    expect(penguin).toBeChecked();
    fireEvent.click(initial);
    expect(penguin).not.toBeChecked();
  });
  it("uses a multiline bio textarea and keeps input when switching tabs", async () => {
    withRouter(<AccountSettingsDialog user={authUser} open onOpenChange={() => undefined} />);
    const bio = await screen.findByLabelText("个人简介");
    expect(bio.tagName).toBe("TEXTAREA");
    expect(screen.getByText("编辑个人资料")).toBeInTheDocument();

    fireEvent.change(bio, { target: { value: "新的简介草稿" } });
    fireEvent.mouseDown(screen.getByRole("tab", { name: "账号安全" }), {
      button: 0,
      ctrlKey: false,
    });
    await screen.findByLabelText("当前密码");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "个人资料" }), {
      button: 0,
      ctrlKey: false,
    });
    await waitFor(() => expect(screen.getByLabelText("个人简介")).toHaveValue("新的简介草稿"));
  });
});
