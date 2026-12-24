export const ADMIN_DESTINATIONS = [
  {
    id: "problems",
    label: "出题后台",
    to: "/admin/problems",
    description: "创建、编辑、发布和归档题目，维护测试集与标程。",
  },
  {
    id: "rejudge",
    label: "重判中心",
    to: "/admin/rejudge",
    description: "对单次提交或整题重新判题，并跟踪批次进度。",
  },
  {
    id: "system",
    label: "队列监控",
    to: "/admin/system",
    description: "查看判题队列积压、Redis Streams 与系统健康状态。",
  },
  {
    id: "invitations",
    label: "邀请码",
    to: "/admin/invitations",
    description: "创建、查看与停用注册邀请码。",
  },
] as const;

export type AdminDestination = (typeof ADMIN_DESTINATIONS)[number];
export type AdminDestinationId = AdminDestination["id"];

export interface AdminRoles {
  isAdmin: boolean;
  canManageProblems: boolean;
}

export function canAccessAdmin(roles: AdminRoles): boolean {
  return roles.isAdmin || roles.canManageProblems;
}

export function visibleAdminDestinations(roles: AdminRoles): AdminDestination[] {
  if (!canAccessAdmin(roles)) return [];
  return ADMIN_DESTINATIONS.filter(
    (destination) => destination.id !== "invitations" || roles.isAdmin,
  );
}
