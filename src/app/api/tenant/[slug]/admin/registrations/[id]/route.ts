import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const reviewSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  assigned_batch_id: z.string().optional(),
  rejection_reason: z.string().optional().nullable(),
  custom_amount: z.coerce.number().min(0).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.registrations.approve",
    });

    const body = await req.json();
    const parsed = reviewSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const tenantId = ctx.tenant!.id;
    const reg = await prisma.registrationRequest.findFirst({
      where: { id, tenant_id: tenantId },
      include: { student: true },
    });
    if (!reg) return fail("Registration request not found", 404);

    if (parsed.data.action === "REJECT") {
      const rejected = await prisma.registrationRequest.update({
        where: { id },
        data: {
          approval_status: "REJECTED",
          rejection_reason: parsed.data.rejection_reason || null,
          reviewed_by: ctx.user.id,
          reviewed_at: new Date(),
          updated_by: ctx.user.id,
        },
      });
      return ok(rejected, "Registration request rejected");
    }

    const batchId = parsed.data.assigned_batch_id || reg.preferred_batch_id;
    if (!batchId) {
      return fail("Please select a batch to assign when approving", 400);
    }

    const batch = await prisma.batch.findFirst({
      where: { id: batchId, tenant_id: tenantId },
      include: { _count: { select: { enrollments: true } } },
    });
    if (!batch) return fail("Selected batch not found", 404);

    if (batch._count.enrollments >= batch.strength) {
      return fail(
        `Batch "${batch.batch_name}" is full (strength: ${batch.strength}). Select another batch or create a custom 1-on-1 single batch.`,
        400
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const existingEnrollment = await tx.batchEnrollment.findUnique({
        where: {
          batch_id_student_id: { batch_id: batch.id, student_id: reg.student_id },
        },
      });
      if (existingEnrollment) {
        throw new Error("Student is already enrolled in the selected batch");
      }

      const overall = Number(batch.overall_price || reg.quoted_amount || 0);
      const net = parsed.data.custom_amount ?? Number(batch.offer_price ?? overall);
      const offerAmt = Math.max(0, overall - net);

      const enrollment = await tx.batchEnrollment.create({
        data: {
          tenant_id: tenantId,
          batch_id: batch.id,
          student_id: reg.student_id,
          registration_id: reg.id,
          fee_plan: reg.selected_plan || "single",
          total_amount: overall,
          offer_amount: offerAmt,
          net_amount: net,
          paid_amount: 0,
          enrollment_status: "ACTIVE",
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      const updatedReg = await tx.registrationRequest.update({
        where: { id },
        data: {
          assigned_batch_id: batch.id,
          approval_status: "APPROVED",
          reviewed_by: ctx.user.id,
          reviewed_at: new Date(),
          updated_by: ctx.user.id,
        },
      });

      return { registration: updatedReg, enrollment };
    });

    return ok(result, "Registration approved and student enrolled in batch");
  } catch (err) {
    return handleApiError(err);
  }
}
