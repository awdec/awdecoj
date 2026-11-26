import { useCallback, useMemo } from "react";
import type { ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { AuthContext, type AuthContextValue } from "@/features/auth/use-auth";
import { getMe, login, logout, register } from "@/lib/auth";
import type { LoginParams, RegisterParams } from "@/lib/auth";

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { data: user, isLoading } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: getMe,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const handleLogin = useCallback(
    async (params: LoginParams) => {
      const user = await login(params);
      queryClient.setQueryData(["auth", "me"], user);
      return user;
    },
    [queryClient],
  );

  const handleRegister = useCallback(
    async (params: RegisterParams) => {
      const user = await register(params);
      queryClient.setQueryData(["auth", "me"], user);
      return user;
    },
    [queryClient],
  );

  const handleLogout = useCallback(async () => {
    await logout();
    queryClient.setQueryData(["auth", "me"], null);
    queryClient.clear();
  }, [queryClient]);

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: user ?? null,
      isLoading,
      isAdmin: user?.roles.includes("admin") ?? false,
      canManageProblems:
        (user?.roles.includes("admin") || user?.roles.includes("problem_setter")) ?? false,
      login: handleLogin,
      register: handleRegister,
      logout: handleLogout,
      refresh,
    }),
    [user, isLoading, handleLogin, handleRegister, handleLogout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
