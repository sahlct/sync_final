import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const updateRoleSchema = z.object({
  name: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  permission_ids: z.array(z.string()).optional(),
  status: z.coerce.number().int().min(0).max(1).optional(),
});

export async function PUT(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.roles.edit",
    });
    const body = await req.json();
    const parsed = updateRoleSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const existing = await prisma.role.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Role not found", 404);

    const d = parsed.data;
    const updated = await prisma.$transaction(async (tx) => {
      const role = await tx.role.update({
        where: { id },
        data: {
          ...(d.name ? { name: d.name.trim() } : {}),
          ...(d.description !== undefined ? { description: d.description } : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
          updated_by: ctx.user.id,
        },
      });

      if (d.permission_ids !== undefined) {
        await tx.rolePermission.deleteMany({ where: { role_id: id } });
        for (const pid of d.permission_ids) {
          await tx.rolePermission.create({
            data: {
              role_id: id,
              permission_id: pid,
              status: 1,
              created_by: ctx.user.id,
              updated_by: ctx.user.id,
            },
          });
        }
      }

      return role;
    });

    return ok(updated, "Role permissions updated");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.roles.delete",
    });
    const existing = await prisma.role.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Role not found", 404);
    if (existing.is_system) {
      return fail("Core system roles cannot be deleted; edit permissions instead.", 400);
    }

    await prisma.role.delete({ where: { id } });
    return ok({ id }, "Role deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
