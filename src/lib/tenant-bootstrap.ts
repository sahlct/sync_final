import type { PortalType, Prisma, PrismaClient } from "@prisma/client";
import {
  DEFAULT_SIDEBAR_CONFIG,
  getAllPermissionDefinitions,
} from "./rbac-defaults";

type DbClient = PrismaClient | Prisma.TransactionClient;

export async function ensurePermissionCatalog(
  db: DbClient,
  actorId?: string | null
) {
  const defs = getAllPermissionDefinitions();
  const existing = await db.permission.findMany({
    select: { code: true },
  });
  const existingCodes = new Set(existing.map((p) => p.code));

  const missing = defs.filter((def) => !existingCodes.has(def.code));
  if (missing.length > 0) {
    await db.permission.createMany({
      data: missing.map((def) => ({
        ...def,
        status: 1,
        created_by: actorId ?? null,
        updated_by: actorId ?? null,
      })),
      skipDuplicates: true,
    });
  }

  return db.permission.findMany({ where: { status: 1 } });
}

export async function ensureSuperadminSidebar(
  db: DbClient,
  actorId?: string | null
) {
  const count = await db.sidebarMenuItem.count({
    where: { tenant_id: null, portal_type: "SUPERADMIN" },
  });
  if (count > 0) return;

  await db.sidebarMenuItem.createMany({
    data: DEFAULT_SIDEBAR_CONFIG.SUPERADMIN.map((item) => ({
      tenant_id: null,
      portal_type: "SUPERADMIN" as PortalType,
      title: item.title,
      route_path: item.route_path ?? null,
      icon: item.icon,
      permission_code: item.permission_code ?? null,
      sort_order: item.sort_order,
      status: 1,
      created_by: actorId ?? null,
      updated_by: actorId ?? null,
    })),
  });
}

export async function provisionTenantDefaults(
  db: DbClient,
  tenantId: string,
  actorId?: string | null
) {
  const allPermissions = await ensurePermissionCatalog(db, actorId);

  const portalRoles: Array<{
    portal: PortalType;
    name: string;
    slug: string;
    description: string;
  }> = [
    {
      portal: "ADMIN",
      name: "Company Admin",
      slug: "company-admin",
      description: "Full administrative access across all company modules",
    },
    {
      portal: "COACH",
      name: "Coach",
      slug: "coach",
      description: "Coach portal access for classes, attendance, and payouts",
    },
    {
      portal: "STUDENT",
      name: "Student",
      slug: "student",
      description: "Athlete / Student portal access",
    },
    {
      portal: "PARENT",
      name: "Parent",
      slug: "parent",
      description: "Parent portal access for monitoring connected children",
    },
  ];

  const existingRoles = await db.role.findMany({
    where: {
      tenant_id: tenantId,
      slug: { in: portalRoles.map((r) => r.slug) },
    },
  });
  const roleBySlug = new Map(existingRoles.map((r) => [r.slug, r]));

  const createdRoles: Record<string, string> = {};
  const rolePermissionsToCreate: Array<{
    role_id: string;
    permission_id: string;
    status: number;
    created_by: string | null;
    updated_by: string | null;
  }> = [];

  for (const roleDef of portalRoles) {
    let role = roleBySlug.get(roleDef.slug);
    if (!role) {
      role = await db.role.create({
        data: {
          tenant_id: tenantId,
          name: roleDef.name,
          slug: roleDef.slug,
          portal_type: roleDef.portal,
          is_system: true,
          description: roleDef.description,
          status: 1,
          created_by: actorId ?? null,
          updated_by: actorId ?? null,
        },
      });
    }

    createdRoles[roleDef.portal] = role.id;

    for (const perm of allPermissions) {
      if (perm.portal_scope === roleDef.portal) {
        rolePermissionsToCreate.push({
          role_id: role.id,
          permission_id: perm.id,
          status: 1,
          created_by: actorId ?? null,
          updated_by: actorId ?? null,
        });
      }
    }
  }

  if (rolePermissionsToCreate.length > 0) {
    await db.rolePermission.createMany({
      data: rolePermissionsToCreate,
      skipDuplicates: true,
    });
  }

  // Provision dynamic sidebar items cleanly in minimal queries
  const existingSidebarPortals = await db.sidebarMenuItem.findMany({
    where: { tenant_id: tenantId },
    distinct: ["portal_type"],
    select: { portal_type: true },
  });
  const populatedPortals = new Set(
    existingSidebarPortals.map((s) => s.portal_type)
  );

  const leafParentsToCreate: Array<Prisma.SidebarMenuItemCreateManyInput> = [];
  const childNodesToCreate: Array<Prisma.SidebarMenuItemCreateManyInput> = [];

  const portals: PortalType[] = ["ADMIN", "COACH", "STUDENT", "PARENT"];
  for (const portal of portals) {
    if (populatedPortals.has(portal)) continue;

    const nodes = DEFAULT_SIDEBAR_CONFIG[portal];
    for (const node of nodes) {
      if (node.children?.length) {
        const parentItem = await db.sidebarMenuItem.create({
          data: {
            tenant_id: tenantId,
            portal_type: portal,
            parent_id: null,
            title: node.title,
            route_path: node.route_path ?? null,
            icon: node.icon,
            permission_code: node.permission_code ?? null,
            sort_order: node.sort_order,
            status: 1,
            created_by: actorId ?? null,
            updated_by: actorId ?? null,
          },
        });

        for (const child of node.children) {
          childNodesToCreate.push({
            tenant_id: tenantId,
            portal_type: portal,
            parent_id: parentItem.id,
            title: child.title,
            route_path: child.route_path ?? null,
            icon: child.icon,
            permission_code: child.permission_code ?? null,
            sort_order: child.sort_order,
            status: 1,
            created_by: actorId ?? null,
            updated_by: actorId ?? null,
          });
        }
      } else {
        leafParentsToCreate.push({
          tenant_id: tenantId,
          portal_type: portal,
          parent_id: null,
          title: node.title,
          route_path: node.route_path ?? null,
          icon: node.icon,
          permission_code: node.permission_code ?? null,
          sort_order: node.sort_order,
          status: 1,
          created_by: actorId ?? null,
          updated_by: actorId ?? null,
        });
      }
    }
  }

  if (leafParentsToCreate.length > 0) {
    await db.sidebarMenuItem.createMany({ data: leafParentsToCreate });
  }
  if (childNodesToCreate.length > 0) {
    await db.sidebarMenuItem.createMany({ data: childNodesToCreate });
  }

  return createdRoles;
}
