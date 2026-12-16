import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import {
  setAuthCookies,
  signAccessToken,
  signRefreshToken,
} from "./auth";
import { getDynamicSidebarForContext, resolveAuthContext } from "./rbac";
import type { PortalType } from "@prisma/client";

export async function issueSessionResponse(params: {
  user: {
    id: string;
    email: string;
    full_name: string;
    is_superadmin: boolean;
  };
  tenant: {
    id: string;
    slug: string;
    name: string;
    logo: string | null;
    timezone: string;
    currency: string;
    country?: string | null;
  } | null;
  role: {
    id: string;
    name: string;
    slug: string;
    portal_type: PortalType;
  };
  message?: string;
}) {
  const { user, tenant, role, message = "Authenticated successfully" } = params;

  await prisma.user.update({
    where: { id: user.id },
    data: { last_login_at: new Date() },
  });

  const accessToken = await signAccessToken({
    userId: user.id,
    email: user.email,
    fullName: user.full_name,
    isSuperadmin: user.is_superadmin,
    tenantId: tenant?.id ?? null,
    tenantSlug: tenant?.slug ?? null,
    activePortal: role.portal_type,
    activeRoleId: role.id,
    activeRoleName: role.name,
  });

  const refreshToken = await signRefreshToken({
    userId: user.id,
    tenantId: tenant?.id ?? null,
    activePortal: role.portal_type,
    activeRoleId: role.id,
  });

  const fakeReq = new Request("http://localhost", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const ctx = await resolveAuthContext(fakeReq);
  const sidebar = ctx ? await getDynamicSidebarForContext(ctx) : [];

  const firstSidebarRoute =
    sidebar.find((n) => n.route_path)?.route_path ??
    sidebar.flatMap((n) => n.children ?? []).find((c) => c.route_path)?.route_path ??
    null;
  const defaultDashboard =
    role.portal_type === "SUPERADMIN"
      ? "/superadmin/dashboard"
      : `/${tenant?.slug}/${role.portal_type.toLowerCase()}/dashboard`;
  const hasDashboardPerm =
    role.portal_type === "SUPERADMIN" ||
    (ctx?.permissions.includes(`${role.portal_type.toLowerCase()}.dashboard.view`) ?? true);
  const redirectTo =
    !hasDashboardPerm && firstSidebarRoute ? firstSidebarRoute : defaultDashboard;

  const response = NextResponse.json({
    success: true,
    message,
    data: {
      requiresRoleSelection: false,
      accessToken,
      refreshToken,
      redirectTo,
      user: ctx?.user ?? {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        is_superadmin: user.is_superadmin,
      },
      tenant: ctx?.tenant ?? tenant,
      activePortal: role.portal_type,
      activeRole: role,
      permissions: ctx?.permissions ?? [],
      profileIds: ctx?.profileIds ?? {
        studentId: null,
        coachId: null,
        parentId: null,
      },
      sidebar,
    },
  });

  setAuthCookies(response, accessToken, refreshToken);
  return response;
}
