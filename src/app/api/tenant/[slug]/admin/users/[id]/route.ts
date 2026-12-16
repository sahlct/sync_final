import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const updateAdminUserSchema = z.object({
  full_name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  phone: z.string().optional().nullable(),
  password: z.string().min(6).optional().or(z.literal("")),
  role_ids: z.array(z.string()).min(1, "Select at least one Admin role").optional(),
  status: z.coerce.number().int().min(0).max(1).optional(),
});

async function hasAnotherActiveRoleManager(
  tenantId: string,
  excludeUserId: string
): Promise<boolean> {
  const other = await prisma.userRole.findFirst({
    where: {
      tenant_id: tenantId,
      user_id: { not: excludeUserId },
      status: 1,
      user: { status: 1 },
      role: {
        status: 1,
        portal_type: "ADMIN",
        role_permissions: {
          some: {
            status: 1,
            permission: { code: "admin.roles.edit", status: 1 },
          },
        },
      },
    },
    select: { id: true },
  });
  return Boolean(other);
}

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
    const parsed = updateAdminUserSchema.safeParse(body);
    if (!parsed.success) {
      return fail("Validation error", 422, parsed.error.flatten());
    }

    const tenantId = ctx.tenant!.id;
    const existing = await prisma.user.findFirst({
      where: {
        id,
        tenant_id: tenantId,
        user_roles: {
          some: {
            status: 1,
            role: { portal_type: "ADMIN", status: 1 },
          },
        },
      },
    });
    if (!existing) return fail("Admin user not found", 404);

    const d = parsed.data;
    if (id === ctx.user.id && d.status === 0) {
      return fail("You cannot deactivate your own active account", 400);
    }

    const nextEmail = d.email ? d.email.trim().toLowerCase() : existing.email;
    if (nextEmail !== existing.email) {
      const collision = await prisma.user.findUnique({
        where: {
          tenant_id_email: { tenant_id: tenantId, email: nextEmail },
        },
        select: { id: true },
      });
      if (collision && collision.id !== id) {
        return fail("Another user with this email already exists in this academy", 409);
      }
    }

    let validatedRoleIds: string[] | null = null;
    if (d.role_ids) {
      const uniqueRoleIds = Array.from(new Set(d.role_ids));
      const foundRoles = await prisma.role.findMany({
        where: {
          id: { in: uniqueRoleIds },
          tenant_id: tenantId,
          portal_type: "ADMIN",
          status: 1,
        },
        include: {
          role_permissions: {
            where: { status: 1 },
            select: { permission: { select: { code: true } } },
          },
        },
      });
      if (foundRoles.length !== uniqueRoleIds.length) {
        return fail(
          "Only active Admin portal roles can be assigned to Admin users",
          400
        );
      }

      const willHaveRoleManagePerm =
        (d.status ?? existing.status) === 1 &&
        foundRoles.some((r) =>
          r.role_permissions.some((rp) => rp.permission.code === "admin.roles.edit")
        );
      if (!willHaveRoleManagePerm) {
        const anotherExists = await hasAnotherActiveRoleManager(tenantId, id);
        if (!anotherExists) {
          return fail(
            "At least one active Admin user with role management permission must remain in this academy.",
            400
          );
        }
      }

      validatedRoleIds = foundRoles.map((r) => r.id);
    } else if (d.status === 0) {
      const anotherExists = await hasAnotherActiveRoleManager(tenantId, id);
      if (!anotherExists) {
        return fail(
          "Cannot deactivate the last active Admin user with role management permission.",
          400
        );
      }
    }

    const passwordHash =
      d.password && d.password.length >= 6
        ? await hashPassword(d.password)
        : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: {
          ...(d.full_name ? { full_name: d.full_name.trim() } : {}),
          ...(d.email ? { email: nextEmail } : {}),
          ...(d.phone !== undefined ? { phone: d.phone?.trim() || null } : {}),
          ...(passwordHash ? { password_hash: passwordHash } : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
          updated_by: ctx.user.id,
        },
      });

      if (validatedRoleIds) {
        await tx.userRole.deleteMany({
          where: {
            user_id: id,
            tenant_id: tenantId,
            role: { portal_type: "ADMIN" },
          },
        });
        await tx.userRole.createMany({
          data: validatedRoleIds.map((rid) => ({
            user_id: id,
            role_id: rid,
            tenant_id: tenantId,
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          })),
        });
      }

      return user;
    });

    return ok(
      { id: updated.id, full_name: updated.full_name, email: updated.email },
      "Admin user updated"
    );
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

    if (id === ctx.user.id) {
      return fail("You cannot delete your own active account", 400);
    }

    const tenantId = ctx.tenant!.id;
    const existing = await prisma.user.findFirst({
      where: {
        id,
        tenant_id: tenantId,
        user_roles: {
          some: { role: { portal_type: "ADMIN" } },
        },
      },
      include: {
        coach: { select: { id: true } },
        student: { select: { id: true } },
        parent: { select: { id: true } },
      },
    });
    if (!existing) return fail("Admin user not found", 404);

    const anotherExists = await hasAnotherActiveRoleManager(tenantId, id);
    if (!anotherExists) {
      return fail(
        "Cannot delete the last active Admin user with role management permission.",
        400
      );
    }

    if (existing.coach || existing.student || existing.parent) {
      await prisma.userRole.deleteMany({
        where: {
          user_id: id,
          tenant_id: tenantId,
          role: { portal_type: "ADMIN" },
        },
      });
      return ok(
        { id },
        "Admin portal access removed (linked coach/student/parent profile preserved)"
      );
    }

    await prisma.user.delete({ where: { id } });
    return ok({ id }, "Admin user deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
