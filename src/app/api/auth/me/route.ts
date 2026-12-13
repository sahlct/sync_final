import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/api-response";
import {
  getDynamicSidebarForContext,
  handleApiError,
  requireAuth,
} from "@/lib/rbac";

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const sidebar = await getDynamicSidebarForContext(ctx);

    const allUserRoles = await prisma.userRole.findMany({
      where: { user_id: ctx.user.id, status: 1, role: { status: 1 } },
      include: {
        role: {
          select: { id: true, name: true, slug: true, portal_type: true },
        },
      },
    });

    return ok({
      user: ctx.user,
      tenant: ctx.tenant,
      activePortal: ctx.activePortal,
      activeRole: ctx.activeRole,
      permissions: ctx.permissions,
      profileIds: ctx.profileIds,
      availableRoles: allUserRoles.map((ur) => ur.role),
      sidebar,
      cloudinaryCloudName:
        process.env.CLOUDINARY_CLOUD_NAME ||
        process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||
        "",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
