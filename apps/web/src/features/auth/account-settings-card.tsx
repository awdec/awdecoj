import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/features/auth/use-auth";
import { revokeOtherSessions, updateMe, type AuthUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AccountSettingsCard({ user }: { user: AuthUser }) {
  const { refresh } = useAuth();
  const queryClient = useQueryClient();

  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(user.email ?? "");
  const [bio, setBio] = useState(user.bio);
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
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>编辑个人资料</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleProfileSubmit} className="space-y-4">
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
              <Input
                id="profile-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={512}
                placeholder="介绍一下你的训练方向"
              />
            </div>
            {profileError ? <p className="text-sm text-destructive">{profileError}</p> : null}
            {profileNotice ? <p className="text-sm text-emerald-500">{profileNotice}</p> : null}
            <Button type="submit" disabled={profileMutation.isPending}>
              {profileMutation.isPending ? "保存中…" : "保存资料"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>修改登录密码</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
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
              {passwordNotice ? <p className="text-sm text-emerald-500">{passwordNotice}</p> : null}
              <Button type="submit" disabled={passwordMutation.isPending}>
                {passwordMutation.isPending ? "提交中…" : "更新密码"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>会话安全</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              如果曾在公共设备登录，可立即吊销除当前浏览器外的所有活跃会话。
            </p>
            {sessionError ? <p className="text-sm text-destructive">{sessionError}</p> : null}
            {sessionNotice ? <p className="text-sm text-emerald-500">{sessionNotice}</p> : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => revokeMutation.mutate()}
              disabled={revokeMutation.isPending}
            >
              {revokeMutation.isPending ? "处理中…" : "吊销其他设备会话"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
