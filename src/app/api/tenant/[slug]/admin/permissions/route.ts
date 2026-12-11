import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.roles.view",
    });

    const permissions = await prisma.permission.findMany({
      where: {
        status: 1,
        portal_scope: { in: ["ADMIN", "COACH", "STUDENT", "PARENT"] },
      },
      orderBy: [{ portal_scope: "asc" }, { module_name: "asc" }, { action: "asc" }],
    });

    return ok(permissions);
  } catch (err) {
    return handleApiError(err);
  }
}
