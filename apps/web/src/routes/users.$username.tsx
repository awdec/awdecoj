import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { AccountSettingsCard } from "@/features/auth/account-settings-card";
import { ActivityHeatmap } from "@/features/auth/activity-heatmap";
import { useAuth } from "@/features/auth/use-auth";
import { getUserProfile } from "@/lib/auth";
import { sanitizePlainText } from "@/lib/sanitize";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/users/$username")({
  component: UserProfilePage,
});

function UserProfilePage() {
  const { username } = Route.useParams();
  const { user: currentUser } = useAuth();
  const { data, isLoading, error } = useQuery({
    queryKey: ["user-profile", username],
    queryFn: () => getUserProfile(username),
  });

  if (isLoading) {
    return <div className="py-12 text-center text-muted-foreground">加载中…</div>;
  }
  if (error || !data) {
    return <div className="py-12 text-center text-destructive">用户不存在或加载失败</div>;
  }

  const { user, stats, languageStats, heatmap, recentSubmissions } = data;
  const safeDisplayName = sanitizePlainText(user.displayName) || user.username;
  const safeBio = sanitizePlainText(user.bio, { allowNewlines: true });
  const isOwnProfile = currentUser?.username.toLowerCase() === user.username.toLowerCase();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <div className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-2xl font-semibold text-primary">
          {safeDisplayName.slice(0, 1).toUpperCase()}
        </div>
        <div>
          <h1 className="text-2xl font-semibold">{safeDisplayName}</h1>
          <p className="text-muted-foreground">@{user.username}</p>
        </div>
      </div>

      {safeBio && (
        <p data-testid="user-bio" className="text-sm whitespace-pre-line text-muted-foreground">
          {safeBio}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">总提交</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{stats.totalSubmissions}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">通过提交</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{stats.acceptedSubmissions}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">已解题</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{stats.solvedProblems}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">尝试过</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{stats.attemptedProblems}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>语言分布</CardTitle>
        </CardHeader>
        <CardContent className="flex gap-2">
          {languageStats.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无提交记录</p>
          ) : (
            languageStats.map((stat) => (
              <Badge key={stat.language} variant="secondary">
                {stat.language === "cpp20" ? "C++20" : "Python 3"} · {stat.count}
              </Badge>
            ))
          )}
        </CardContent>
      </Card>

      <ActivityHeatmap points={heatmap} />

      <Card>
        <CardHeader>
          <CardTitle>近期提交</CardTitle>
        </CardHeader>
        <CardContent>
          {recentSubmissions.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无提交记录</p>
          ) : (
            <div className="space-y-2">
              {recentSubmissions.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between rounded-md border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{sub.problem.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {sub.problem.code} · {sub.language}
                    </p>
                  </div>
                  <Badge variant={sub.verdict === "AC" ? "default" : "secondary"}>
                    {sub.verdict ?? sub.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {isOwnProfile && currentUser ? (
        <AccountSettingsCard key={currentUser.id} user={currentUser} />
      ) : null}
    </div>
  );
}
