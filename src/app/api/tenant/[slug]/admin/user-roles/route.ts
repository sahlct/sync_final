import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const assignUserRolesSchema = z.object({
  user_id: z.string().min(1),
  role_ids: z.array(z.string()).min(1, "Select at least one role"),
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
      requiredPermission: "admin.roles.view",
    });

    const users = await prisma.user.findMany({
      where: { tenant_id: ctx.tenant!.id, status: 1 },
      select: {
        id: true,
        full_name: true,
        email: true,
        user_roles: {
          where: { status: 1 },
          include: {
            role: { select: { id: true, name: true, portal_type: true } },
          },
        },
      },
      orderBy: { full_name: "asc" },
    });

    return ok(users);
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
      requiredPermission: "admin.roles.edit",
    });
    const body = await req.json();
    const parsed = assignUserRolesSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const { user_id, role_ids } = parsed.data;
    const user = await prisma.user.findFirst({
      where: { id: user_id, tenant_id: ctx.tenant!.id },
    });
    if (!user) return fail("User not found in tenant", 404);

    await prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({
        where: { user_id, tenant_id: ctx.tenant!.id },
      });
      for (const rid of role_ids) {
        await tx.userRole.create({
          data: {
            user_id,
            role_id: rid,
            tenant_id: ctx.tenant!.id,
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          },
        });
      }
    });

    return ok({ user_id, role_ids }, "User roles updated");
  } catch (err) {
    return handleApiError(err);
  }
}
