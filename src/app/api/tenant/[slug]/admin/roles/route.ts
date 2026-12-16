import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const roleSchema = z.object({
  name: z.string().min(2, "Role name is required"),
  portal_type: z.enum(["ADMIN", "COACH", "STUDENT", "PARENT"]),
  description: z.string().optional().nullable(),
  permission_ids: z.array(z.string()).default([]),
  status: z.coerce.number().int().min(0).max(1).default(1),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: [
        "admin.roles.view",
        "admin.coaches.view",
        "admin.coaches.create",
        "admin.coaches.edit",
        "admin.students.create",
        "admin.students.edit",
        "admin.parents.create",
        "admin.parents.edit",
      ],
    });
    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search, status } = parseTableQuery(searchParams);
    const portalType = searchParams.get("portal_type") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      ...(portalType ? { portal_type: portalType as "ADMIN" | "COACH" | "STUDENT" | "PARENT" } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { description: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.role.count({ where }),
      prisma.role.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ portal_type: "asc" }, { created_at: "asc" }],
        include: {
          role_permissions: {
            where: { status: 1 },
            select: { permission_id: true, permission: { select: { code: true } } },
          },
          _count: { select: { user_roles: true } },
        },
      }),
    ]);

    return ok(items, "Roles fetched", buildPaginationMeta(page, limit, total));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.roles.create",
    });
    const body = await req.json();
    const parsed = roleSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const trimmedName = d.name.trim();
    const duplicateName = await prisma.role.findFirst({
      where: {
        tenant_id: ctx.tenant!.id,
        portal_type: d.portal_type,
        name: { equals: trimmedName, mode: "insensitive" },
      },
    });
    if (duplicateName) {
      return fail(
        `A role named "${trimmedName}" already exists under the ${d.portal_type} portal`,
        409
      );
    }

    const baseSlug =
      `${d.portal_type.toLowerCase()}-${trimmedName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")}` || `${d.portal_type.toLowerCase()}-role`;
    let roleSlug = baseSlug;
    let suffix = 2;
    while (
      await prisma.role.findFirst({
        where: { tenant_id: ctx.tenant!.id, slug: roleSlug },
        select: { id: true },
      })
    ) {
      roleSlug = `${baseSlug}-${suffix++}`;
    }

    const created = await prisma.$transaction(async (tx) => {
      const role = await tx.role.create({
        data: {
          tenant_id: ctx.tenant!.id,
          name: trimmedName,
          slug: roleSlug,
          portal_type: d.portal_type,
          is_system: false,
          description: d.description || null,
          status: d.status,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      if (d.permission_ids.length > 0) {
        await tx.rolePermission.createMany({
          data: d.permission_ids.map((pid) => ({
            role_id: role.id,
            permission_id: pid,
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          })),
          skipDuplicates: true,
        });
      }

      return role;
    });

    return ok(created, "Role created successfully", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
