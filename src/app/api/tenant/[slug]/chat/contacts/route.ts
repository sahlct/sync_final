import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH", "STUDENT", "PARENT"],
    });

    const users = await prisma.user.findMany({
      where: {
        tenant_id: ctx.tenant!.id,
        status: 1,
        id: { not: ctx.user.id },
      },
      orderBy: { full_name: "asc" },
      select: {
        id: true,
        full_name: true,
        email: true,
        avatar: true,
        user_roles: {
          where: { status: 1 },
          include: {
            role: { select: { name: true, portal_type: true } },
          },
        },
      },
    });

    return ok(users);
  } catch (err) {
    return handleApiError(err);
  }
}
