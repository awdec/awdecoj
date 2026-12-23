import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AvatarPicker } from "./avatar";
import { useAuth } from "@/features/auth/use-auth";
import { revokeOtherSessions, updateMe, type AuthUser } from "@/lib/auth";

// Vite 热更新可能早于 API 重启，旧版会话没有头像字段。
type ProfileEditorUser = Omit<AuthUser, "avatarId"> & { avatarId?: number };

const textareaClassName =
  "flex min-h-24 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50";

export function AccountSettingsDialog({
  user,
  open,
  onOpenChange,
}: {
  user: ProfileEditorUser;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>账号设置</DialogTitle>
          <DialogDescription>
            管理你的公开个人资料、登录密码与设备会话。详细个人用时默认仅本人可见。
          </DialogDescription>
        </DialogHeader>
        <SettingsBody user={user} />
      </DialogContent>
    </Dialog>
  );
}

// 状态放在 Tabs 外层，切换「个人资料 / 账号安全」时不丢失未保存输入；
// Dialog 关闭时 Radix 卸载内容，下次打开自动恢复最新用户资料。
function SettingsBody({ user }: { user: ProfileEditorUser }) {
  const { refresh } = useAuth();
  const queryClient = useQueryClient();

  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(user.email ?? "");
  const [bio, setBio] = useState(user.bio);
  const supportsAvatar = Number.isInteger(user.avatarId);
  const [avatarId, setAvatarId] = useState(user.avatarId ?? 0);
  const [profileNotice, setProfileNotice] = useState("");
  const [profileError, setProfileError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const [sessionNotice, setSessionNotice] = useState("");
  const [sessionError, setSessionError] = useState("");

  const profileMutation = useMutation({
    mutationFn: () =>
      updateMe({
        displayName,
        email: email.trim() === "" ? null : email.trim(),
        bio,
        ...(supportsAvatar && avatarId !== user.avatarId ? { avatarId } : {}),
      }),
    onSuccess: async () => {
      setProfileError("");
      setProfileNotice("个人资料已更新");
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ["user-profile", user.username] });
    },
    onError: (err) => {
      setProfileNotice("");
      setProfileError(err instanceof Error ? err.message : "资料保存失败");
    },
  });

  const passwordMutation = useMutation({
    mutationFn: () => updateMe({ currentPassword, newPassword }),
    onSuccess: async () => {
      setPasswordError("");
      setPasswordNotice("密码已更新，其他设备会话已吊销");
      setCurrentPassword("");
      setNewPassword("");
      await refresh();
    },
    onError: (err) => {
      setPasswordNotice("");
      setPasswordError(err instanceof Error ? err.message : "密码修改失败");
    },
  });

  const revokeMutation = useMutation({
    mutationFn: revokeOtherSessions,
    onSuccess: () => {
      setSessionError("");
      setSessionNotice("已吊销除当前设备外的所有会话");
    },
    onError: (err) => {
      setSessionNotice("");
      setSessionError(err instanceof Error ? err.message : "操作失败");
    },
  });

  function handleProfileSubmit(event: React.FormEvent) {
    event.preventDefault();
    profileMutation.mutate();
  }

  function handlePasswordSubmit(event: React.FormEvent) {
    event.preventDefault();
    passwordMutation.mutate();
  }

  return (
    <Tabs defaultValue="profile">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="profile">个人资料</TabsTrigger>
        <TabsTrigger value="security">账号安全</TabsTrigger>
      </TabsList>

      <TabsContent value="profile" className="mt-4 space-y-4">
        <h3 className="text-sm font-semibold">编辑个人资料</h3>
        <form onSubmit={handleProfileSubmit} className="space-y-4">
          {supportsAvatar ? (
            <AvatarPicker
              value={avatarId}
              name={displayName.trim() || user.username}
              disabled={profileMutation.isPending}
              onChange={(id) => {
                setAvatarId(id);
                setProfileNotice("");
              }}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              当前服务尚不支持头像，请在服务更新后刷新页面。其他资料可正常保存。
            </p>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="profile-display-name">昵称</Label>
            <Input
              id="profile-display-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={64}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="profile-email">邮箱（选填）</Label>
            <Input
              id="profile-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="可留空"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="profile-bio">个人简介</Label>
            <textarea
              id="profile-bio"
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={512}
              placeholder="介绍一下你的训练方向（支持多行文本）"
              className={textareaClassName}
            />
          </div>
          {profileError ? <p className="text-sm text-destructive">{profileError}</p> : null}
          {profileNotice ? (
            <p role="status" className="text-sm text-success">
              {profileNotice}
            </p>
          ) : null}
          <Button type="submit" disabled={profileMutation.isPending}>
            {profileMutation.isPending ? "保存中…" : "保存资料"}
          </Button>
        </form>
      </TabsContent>

      <TabsContent value="security" className="mt-4 space-y-6">
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          <h3 className="text-sm font-semibold">修改登录密码</h3>
          <div className="space-y-1.5">
            <Label htmlFor="current-password">当前密码</Label>
            <Input
              id="current-password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-password">新密码</Label>
            <Input
              id="new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
            />
          </div>
          {passwordError ? <p className="text-sm text-destructive">{passwordError}</p> : null}
          {passwordNotice ? (
            <p role="status" className="text-sm text-success">
              {passwordNotice}
            </p>
          ) : null}
          <Button type="submit" disabled={passwordMutation.isPending}>
            {passwordMutation.isPending ? "提交中…" : "更新密码"}
          </Button>
        </form>

        <div className="space-y-3 rounded-lg border border-border/70 bg-muted/20 p-4">
          <h3 className="text-sm font-semibold">会话安全</h3>
          <p className="text-xs text-muted-foreground">
            如果曾在公共设备登录，可立即吊销除当前浏览器外的所有活跃会话。
          </p>
          {sessionError ? <p className="text-sm text-destructive">{sessionError}</p> : null}
          {sessionNotice ? (
            <p role="status" className="text-sm text-success">
              {sessionNotice}
            </p>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={() => revokeMutation.mutate()}
            disabled={revokeMutation.isPending}
          >
            {revokeMutation.isPending ? "处理中…" : "吊销其他设备会话"}
          </Button>
        </div>
      </TabsContent>
    </Tabs>
  );
}
