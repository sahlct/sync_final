import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH", "STUDENT", "PARENT"],
    });

    const notification = await prisma.notification.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
      include: {
        sender: { select: { id: true, full_name: true, email: true } },
        course: { select: { id: true, course_name: true } },
        batch: { select: { id: true, batch_name: true } },
        recipients: {
          include: {
            user: { select: { id: true, full_name: true, email: true } },
          },
        },
      },
    });
    if (!notification) return fail("Notification not found", 404);

    if (ctx.activePortal !== "ADMIN") {
      const rec = notification.recipients.find((r) => r.user_id === ctx.user.id);
      if (!rec) return fail("Access denied to this notification", 403);
      if (!rec.is_read) {
        await prisma.notificationRecipient.update({
          where: { id: rec.id },
          data: { is_read: true, read_at: new Date(), updated_by: ctx.user.id },
        });
      }
    }

    return ok(notification);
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
      requiredPermission: "admin.notifications.delete",
    });

    const existing = await prisma.notification.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Notification not found", 404);

    await prisma.notification.delete({ where: { id } });
    return ok({ id }, "Notification deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
