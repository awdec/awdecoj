import { apiRequest } from "./api";
import type { components } from "./api-contract.gen";

export type AuthUser = components["schemas"]["AuthUser"];
export type PublicUser = components["schemas"]["PublicUser"];
export type UserProfileResponse = components["schemas"]["UserProfileResponse"];
export type Invitation = components["schemas"]["Invitation"];
export type AdminUser = components["schemas"]["AdminUser"];

export interface LoginParams {
  username: string;
  password: string;
}

export interface RegisterParams {
  username: string;
  password: string;
  inviteCode: string;
  email?: string;
}

export async function login(params: LoginParams): Promise<AuthUser> {
  const res = await apiRequest<{ user: AuthUser }>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify(params),
  });
  return res.user;
}

export async function register(params: RegisterParams): Promise<AuthUser> {
  const res = await apiRequest<{ user: AuthUser }>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify(params),
  });
  return res.user;
}

export async function logout(): Promise<void> {
  await apiRequest("/api/v1/auth/logout", { method: "POST" });
}

export async function getMe(): Promise<AuthUser> {
  const res = await apiRequest<{ user: AuthUser }>("/api/v1/me");
  return res.user;
}

export type UpdateMeParams = components["schemas"]["UpdateMeRequest"];

export async function updateMe(params: UpdateMeParams): Promise<AuthUser> {
  const res = await apiRequest<{ user: AuthUser }>("/api/v1/me", {
    method: "PATCH",
    body: JSON.stringify(params),
  });
  return res.user;
}

export async function revokeOtherSessions(): Promise<void> {
  await apiRequest("/api/v1/me/sessions/revoke-others", { method: "POST" });
}

export async function getUserProfile(
  username: string,
  signal?: AbortSignal,
  judgeMode?: components["schemas"]["JudgeMode"],
): Promise<UserProfileResponse> {
  const search = judgeMode ? `?judgeMode=${encodeURIComponent(judgeMode)}` : "";
  return apiRequest(`/api/v1/users/${encodeURIComponent(username)}/profile${search}`, { signal });
}

export async function listInvitations(page = 1, pageSize = 20) {
  return apiRequest<components["schemas"]["InvitationListResponse"]>(
    `/api/v1/admin/invitations?page=${page}&pageSize=${pageSize}`,
  );
}

export async function createInvitation(params: {
  note?: string;
  maxUses: number;
  expiresAt?: string | null;
}) {
  return apiRequest<Invitation>("/api/v1/admin/invitations", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function updateInvitation(
  id: string,
  params: { note?: string; maxUses?: number; expiresAt?: string | null; disabled?: boolean },
) {
  return apiRequest<Invitation>(`/api/v1/admin/invitations/${id}`, {
    method: "PATCH",
    body: JSON.stringify(params),
  });
}

export async function listUsers(page = 1, pageSize = 20) {
  return apiRequest<components["schemas"]["AdminUserListResponse"]>(
    `/api/v1/admin/users?page=${page}&pageSize=${pageSize}`,
  );
}

export async function updateUser(id: string, params: { status?: string; roles?: string[] }) {
  return apiRequest<AdminUser>(`/api/v1/admin/users/${id}`, {
    method: "PATCH",
    body: JSON.stringify(params),
  });
}
