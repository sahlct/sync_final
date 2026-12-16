import type { PortalType } from "@prisma/client";
import type { NextRequest } from "next/server";
import { prisma } from "./prisma";
import { getSessionFromRequest, type AuthSessionPayload } from "./auth";
import { fail } from "./api-response";

export class ApiAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

export interface SidebarNodeDTO {
  id: string;
  title: string;
  route_path: string | null;
  icon: string | null;
  permission_code: string | null;
  sort_order: number;
  children: SidebarNodeDTO[];
}

export interface AuthContext {
  session: AuthSessionPayload;
  user: {
    id: string;
    email: string;
    full_name: string;
    phone: string | null;
    avatar: string | null;
    is_superadmin: boolean;
  };
  tenant: {
    id: string;
    name: string;
    slug: string;
    logo: string | null;
    timezone: string;
    currency: string;
    country: string | null;
  } | null;
  activePortal: PortalType;
  activeRole: {
    id: string;
    name: string;
    slug: string;
    portal_type: PortalType;
  };
  permissions: string[];
  profileIds: {
    studentId: string | null;
    coachId: string | null;
    parentId: string | null;
  };
}

export async function resolveAuthContext(
  req?: NextRequest | Request
): Promise<AuthContext | null> {
  const session = await getSessionFromRequest(req);
  if (!session) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      email: true,
      full_name: true,
      phone: true,
      avatar: true,
      is_superadmin: true,
      tenant_id: true,
      status: true,
      student: { select: { id: true, status: true } },
      coach: { select: { id: true, status: true } },
      parent: { select: { id: true, status: true } },
    },
  });

  if (!user || user.status !== 1) return null;

  let tenant: AuthContext["tenant"] = null;
  if (session.tenantId) {
    const t = await prisma.tenant.findUnique({
      where: { id: session.tenantId },
      select: {
        id: true,
        name: true,
        slug: true,
        logo: true,
        timezone: true,
        currency: true,
        country: true,
        status: true,
      },
    });
    if (!t || t.status !== 1) return null;
    if (user.tenant_id !== t.id && !user.is_superadmin) return null;
    tenant = {
      id: t.id,
      name: t.name,
      slug: t.slug,
      logo: t.logo,
      timezone: t.timezone || "UTC",
      currency: t.currency || "USD",
      country: t.country ?? null,
    };
  }

  const userRole = await prisma.userRole.findFirst({
    where: {
      user_id: user.id,
      role_id: session.activeRoleId,
      status: 1,
      role: {
        status: 1,
        portal_type: session.activePortal,
      },
    },
    include: {
      role: {
        include: {
          role_permissions: {
            where: { status: 1, permission: { status: 1 } },
            include: { permission: { select: { code: true } } },
          },
        },
      },
    },
  });

  if (!userRole) return null;

  const permissions = userRole.role.role_permissions.map(
    (rp) => rp.permission.code
  );

  return {
    session,
    user: {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      phone: user.phone,
      avatar: user.avatar,
      is_superadmin: user.is_superadmin,
    },
    tenant,
    activePortal: session.activePortal,
    activeRole: {
      id: userRole.role.id,
      name: userRole.role.name,
      slug: userRole.role.slug,
      portal_type: userRole.role.portal_type,
    },
    permissions,
    profileIds: {
      studentId: user.student?.status === 1 ? user.student.id : null,
      coachId: user.coach?.status === 1 ? user.coach.id : null,
      parentId: user.parent?.status === 1 ? user.parent.id : null,
    },
  };
}

export interface RequireAuthOptions {
  tenantSlug?: string;
  allowedPortals?: PortalType[];
  requiredPermission?: string | string[];
  requireSuperadmin?: boolean;
}

export async function requireAuth(
  req: NextRequest | Request,
  options: RequireAuthOptions = {}
): Promise<AuthContext> {
  const ctx = await resolveAuthContext(req);
  if (!ctx) {
    throw new ApiAuthError("Authentication required", 401);
  }

  if (options.requireSuperadmin) {
    if (!ctx.user.is_superadmin || ctx.activePortal !== "SUPERADMIN") {
      throw new ApiAuthError("Superadmin access required", 403);
    }
  }

  if (options.tenantSlug) {
    if (!ctx.tenant || ctx.tenant.slug !== options.tenantSlug) {
      throw new ApiAuthError("Cross-tenant access denied", 403);
    }
  }

  if (options.allowedPortals?.length) {
    if (!options.allowedPortals.includes(ctx.activePortal)) {
      throw new ApiAuthError("Portal access denied for your active role", 403);
    }
  }

  if (options.requiredPermission) {
    const needed = Array.isArray(options.requiredPermission)
      ? options.requiredPermission
      : [options.requiredPermission];
    const hasAny = needed.some((code) => ctx.permissions.includes(code));
    if (!hasAny) {
      throw new ApiAuthError(
        `Missing required permission: ${needed.join(" or ")}`,
        403
      );
    }
  }

  return ctx;
}

export async function getDynamicSidebarForContext(
  ctx: AuthContext
): Promise<SidebarNodeDTO[]> {
  let items = await prisma.sidebarMenuItem.findMany({
    where: {
      tenant_id: ctx.tenant?.id ?? null,
      portal_type: ctx.activePortal,
      status: 1,
    },
    orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
  });

  // Auto-upgrade legacy flat "VisionLoop" / "Roles & Permissions" sidebar nodes for existing tenants
  if (ctx.tenant && ctx.activePortal !== "SUPERADMIN") {
    let upgradedSidebar = false;
    const flatVisionLoop = items.find(
      (i) =>
        !i.parent_id &&
        i.title === "VisionLoop" &&
        Boolean(i.route_path) &&
        !items.some((c) => c.parent_id === i.id)
    );
    if (flatVisionLoop) {
      const portalLower = ctx.activePortal.toLowerCase();
      const permCode =
        flatVisionLoop.permission_code ?? `${portalLower}.visionloop.view`;
      await prisma.$transaction(async (tx) => {
        await tx.sidebarMenuItem.update({
          where: { id: flatVisionLoop.id },
          data: { route_path: null },
        });
        await tx.sidebarMenuItem.createMany({
          data: [
            {
              tenant_id: ctx.tenant!.id,
              portal_type: ctx.activePortal,
              parent_id: flatVisionLoop.id,
              title: "Meetings",
              route_path: `/${portalLower}/visionloop`,
              icon: "Video",
              permission_code: permCode,
              sort_order: 1,
              status: 1,
            },
            {
              tenant_id: ctx.tenant!.id,
              portal_type: ctx.activePortal,
              parent_id: flatVisionLoop.id,
              title: "Meeting History",
              route_path: `/${portalLower}/visionloop/history`,
              icon: "History",
              permission_code: permCode,
              sort_order: 2,
              status: 1,
            },
          ],
        });
      });
      upgradedSidebar = true;
    }

    if (ctx.activePortal === "ADMIN") {
      const flatRolesNode = items.find(
        (i) =>
          !i.parent_id &&
          i.title === "Roles & Permissions" &&
          Boolean(i.route_path) &&
          !items.some((c) => c.parent_id === i.id)
      );
      if (flatRolesNode) {
        const rolesPermCode =
          flatRolesNode.permission_code ?? "admin.roles.view";
        await prisma.$transaction(async (tx) => {
          await tx.sidebarMenuItem.update({
            where: { id: flatRolesNode.id },
            data: { route_path: null },
          });
          await tx.sidebarMenuItem.createMany({
            data: [
              {
                tenant_id: ctx.tenant!.id,
                portal_type: "ADMIN",
                parent_id: flatRolesNode.id,
                title: "Roles & Permissions",
                route_path: "/admin/roles",
                icon: "ShieldCheck",
                permission_code: rolesPermCode,
                sort_order: 1,
                status: 1,
              },
              {
                tenant_id: ctx.tenant!.id,
                portal_type: "ADMIN",
                parent_id: flatRolesNode.id,
                title: "Create Users",
                route_path: "/admin/roles/users",
                icon: "Users",
                permission_code: rolesPermCode,
                sort_order: 2,
                status: 1,
              },
            ],
          });
        });
        upgradedSidebar = true;
      }
    }

    if (upgradedSidebar) {
      items = await prisma.sidebarMenuItem.findMany({
        where: {
          tenant_id: ctx.tenant.id,
          portal_type: ctx.activePortal,
          status: 1,
        },
        orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
      });
    }
  }

  const permSet = new Set(ctx.permissions);
  const canSee = (permCode: string | null) =>
    !permCode || permSet.has(permCode);

  const prefix =
    ctx.activePortal === "SUPERADMIN"
      ? ""
      : ctx.tenant
      ? `/${ctx.tenant.slug}`
      : "";

  const parents = items.filter((i) => !i.parent_id);
  const childrenByParent = new Map<string, typeof items>();

  for (const item of items) {
    if (item.parent_id) {
      const list = childrenByParent.get(item.parent_id) ?? [];
      list.push(item);
      childrenByParent.set(item.parent_id, list);
    }
  }

  const tree: SidebarNodeDTO[] = [];

  for (const p of parents) {
    const rawChildren = childrenByParent.get(p.id) ?? [];
    const visibleChildren = rawChildren
      .filter((c) => canSee(c.permission_code))
      .map((c) => ({
        id: c.id,
        title: c.title,
        route_path: c.route_path ? `${prefix}${c.route_path}` : null,
        icon: c.icon,
        permission_code: c.permission_code,
        sort_order: c.sort_order,
        children: [],
      }));

    if (rawChildren.length > 0 && visibleChildren.length === 0) {
      continue;
    }
    if (rawChildren.length === 0 && !canSee(p.permission_code)) {
      continue;
    }

    tree.push({
      id: p.id,
      title: p.title,
      route_path: p.route_path ? `${prefix}${p.route_path}` : null,
      icon: p.icon,
      permission_code: p.permission_code,
      sort_order: p.sort_order,
      children: visibleChildren,
    });
  }

  return tree;
}

export function handleApiError(err: unknown) {
  if (err instanceof ApiAuthError) {
    return fail(err.message, err.status);
  }
  console.error("API Error:", err);
  if (
    err &&
    typeof err === "object" &&
    "code" in err &&
    (err as { code?: string }).code === "P2002"
  ) {
    return fail("A record with this unique value already exists", 409);
  }
  const message =
    err instanceof Error ? err.message : "Internal server error";
  return fail(message, 500);
}
