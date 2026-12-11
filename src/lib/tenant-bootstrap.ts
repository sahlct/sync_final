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
    select: { id: true, code: true },
  });
  const existingMap = new Map(existing.map((p) => [p.code, p.id]));

  for (const def of defs) {
    if (!existingMap.has(def.code)) {
      const created = await db.permission.create({
        data: {
          ...def,
          status: 1,
          created_by: actorId ?? null,
          updated_by: actorId ?? null,
        },
      });
      existingMap.set(created.code, created.id);
    }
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

  for (const item of DEFAULT_SIDEBAR_CONFIG.SUPERADMIN) {
    await db.sidebarMenuItem.create({
      data: {
        tenant_id: null,
        portal_type: "SUPERADMIN",
        title: item.title,
        route_path: item.route_path ?? null,
        icon: item.icon,
        permission_code: item.permission_code ?? null,
        sort_order: item.sort_order,
        status: 1,
        created_by: actorId ?? null,
        updated_by: actorId ?? null,
      },
    });
  }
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

  const createdRoles: Record<string, string> = {};

  for (const roleDef of portalRoles) {
    let role = await db.role.findUnique({
      where: {
        tenant_id_slug: {
          tenant_id: tenantId,
          slug: roleDef.slug,
        },
      },
    });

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

    const matchingPerms = allPermissions.filter(
      (p) => p.portal_scope === roleDef.portal
    );
    for (const perm of matchingPerms) {
      await db.rolePermission.upsert({
        where: {
          role_id_permission_id: {
            role_id: role.id,
            permission_id: perm.id,
          },
        },
        update: { status: 1 },
        create: {
          role_id: role.id,
          permission_id: perm.id,
          status: 1,
          created_by: actorId ?? null,
          updated_by: actorId ?? null,
        },
      });
    }
  }

  // Provision dynamic sidebar items for each tenant portal
  const portals: PortalType[] = ["ADMIN", "COACH", "STUDENT", "PARENT"];
  for (const portal of portals) {
    const existingSidebar = await db.sidebarMenuItem.count({
      where: { tenant_id: tenantId, portal_type: portal },
    });
    if (existingSidebar > 0) continue;

    const nodes = DEFAULT_SIDEBAR_CONFIG[portal];
    for (const node of nodes) {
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

      if (node.children?.length) {
        for (const child of node.children) {
          await db.sidebarMenuItem.create({
            data: {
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
            },
          });
        }
      }
    }
  }

  return createdRoles;
}
