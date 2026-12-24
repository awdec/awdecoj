import { describe, expect, it } from "vitest";

import { ADMIN_DESTINATIONS, canAccessAdmin, visibleAdminDestinations } from "./navigation";

describe("admin navigation permissions", () => {
  it("hides every admin destination from regular users", () => {
    const roles = { isAdmin: false, canManageProblems: false };
    expect(canAccessAdmin(roles)).toBe(false);
    expect(visibleAdminDestinations(roles)).toEqual([]);
  });

  it("lets problem setters manage problems and queues but not invitations", () => {
    const roles = { isAdmin: false, canManageProblems: true };
    expect(canAccessAdmin(roles)).toBe(true);
    expect(visibleAdminDestinations(roles).map((item) => item.label)).toEqual([
      "出题后台",
      "重判中心",
      "队列监控",
    ]);
  });

  it("gives administrators all four unique destinations", () => {
    const roles = { isAdmin: true, canManageProblems: true };
    const visible = visibleAdminDestinations(roles);
    expect(canAccessAdmin(roles)).toBe(true);
    expect(visible.map((item) => item.label)).toEqual([
      "出题后台",
      "重判中心",
      "队列监控",
      "邀请码",
    ]);
    expect(visible).toHaveLength(ADMIN_DESTINATIONS.length);
    expect(new Set(visible.map((item) => item.to)).size).toBe(4);
  });
});
