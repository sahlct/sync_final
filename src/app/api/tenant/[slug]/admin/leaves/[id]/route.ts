import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const updateLeaveSchema = z.object({
  leave_status: z.enum(["APPROVED", "REJECTED", "PENDING"]),
  admin_remarks: z.string().optional().nullable(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH"],
      requiredPermission: ["admin.student_leaves.approve", "coach.student_leaves.approve"],
    });

    const body = await req.json();
    const parsed = updateLeaveSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const existing = await prisma.studentLeave.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Leave request not found", 404);

    const updated = await prisma.studentLeave.update({
      where: { id },
      data: {
        leave_status: parsed.data.leave_status,
        admin_remarks: parsed.data.admin_remarks || null,
        reviewed_by: ctx.user.id,
        reviewed_at: new Date(),
        updated_by: ctx.user.id,
      },
    });

    return ok(updated, `Leave ${parsed.data.leave_status.toLowerCase()}`);
  } catch (err) {
    return handleApiError(err);
  }
}
