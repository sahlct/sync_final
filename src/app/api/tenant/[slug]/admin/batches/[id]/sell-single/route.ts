import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  AUTO_GENERATED_SCHEDULE_NOTE,
  generateScheduleSessionsFromPatterns,
  parsePatternTimes,
} from "@/lib/schedule-generator";

const sellSingleSchema = z.object({
  student_id: z.string().min(1, "Student is required"),
  batch_name: z.string().optional(),
  coach_ids: z.array(z.string()).default([]),
  venue_id: z.string().optional().nullable(),
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
  class_count: z.coerce.number().int().min(1).default(10),
  duration: z.coerce.number().int().min(15).default(60),
  class_pattern: z.array(z.string()).default(["weekly"]),
  pattern_times: z.array(z.any()).default([]),
  overall_price: z.coerce.number().min(0),
  offer_price: z.coerce.number().min(0).optional().nullable(),
  fee_plan: z.string().default("single"),
  allowed_payment_methods: z.array(z.string()).default(["cash"]),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.batches.create",
    });
    const body = await req.json();
    const parsed = sellSingleSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const tenantId = ctx.tenant!.id;
    const template = await prisma.batch.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!template) return fail("Template batch not found", 404);
    if (template.batch_type !== "SINGLE") {
      return fail("Only SINGLE type batches can be sold as custom 1-on-1 plans", 400);
    }

    const student = await prisma.student.findFirst({
      where: { id: parsed.data.student_id, tenant_id: tenantId },
    });
    if (!student) return fail("Student not found", 404);

    const d = parsed.data;
    const netAmount = d.offer_price ?? d.overall_price;
    const offerDiscount = Math.max(0, d.overall_price - netAmount);

    const created = await prisma.$transaction(async (tx) => {
      const customBatch = await tx.batch.create({
        data: {
          tenant_id: tenantId,
          course_id: template.course_id,
          venue_id: d.venue_id !== undefined ? d.venue_id : template.venue_id,
          parent_template_batch_id: template.id,
          batch_name:
            d.batch_name?.trim() || `${template.batch_name} — ${student.std_name}`,
          batch_type: "SINGLE",
          skill_level: template.skill_level,
          age_group: template.age_group,
          visibility: "PRIVATE",
          strength: 1,
          description: template.description,
          batch_image: template.batch_image,
          start_date: d.start_date ? new Date(d.start_date) : template.start_date,
          end_date: d.end_date ? new Date(d.end_date) : template.end_date,
          class_count: d.class_count,
          duration: d.duration,
          class_pattern: d.class_pattern,
          pattern_times:
            d.pattern_times.length > 0
              ? d.pattern_times
              : (template.pattern_times as object) ?? [],
          overall_price: d.overall_price,
          offer_price: d.offer_price ?? null,
          fee_plans: template.fee_plans ?? {},
          allowed_payment_methods: d.allowed_payment_methods,
          payment_gateways: template.payment_gateways ?? {},
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      for (let i = 0; i < d.coach_ids.length; i++) {
        await tx.batchCoach.create({
          data: {
            tenant_id: tenantId,
            batch_id: customBatch.id,
            coach_id: d.coach_ids[i],
            is_primary: i === 0,
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          },
        });
      }

      const enrollment = await tx.batchEnrollment.create({
        data: {
          tenant_id: tenantId,
          batch_id: customBatch.id,
          student_id: student.id,
          fee_plan: d.fee_plan,
          total_amount: d.overall_price,
          offer_amount: offerDiscount,
          net_amount: netAmount,
          paid_amount: 0,
          enrollment_status: "ACTIVE",
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      if (customBatch.start_date && customBatch.end_date) {
        const pts = d.pattern_times.length
          ? parsePatternTimes(d.pattern_times)
          : parsePatternTimes(template.pattern_times);
        const generated = generateScheduleSessionsFromPatterns({
          startDate: customBatch.start_date,
          endDate: customBatch.end_date,
          maxClasses: customBatch.class_count,
          classPatterns: customBatch.class_pattern,
          patternTimes: pts,
          defaultDuration: customBatch.duration,
        });
        for (let idx = 0; idx < generated.length; idx++) {
          const slot = generated[idx];
          await tx.classSchedule.create({
            data: {
              tenant_id: tenantId,
              batch_id: customBatch.id,
              course_id: customBatch.course_id,
              coach_id: d.coach_ids[0] ?? null,
              venue_id: customBatch.venue_id,
              title: `1-on-1 Session ${idx + 1}`,
              schedule_date: slot.schedule_date,
              start_time: slot.start_time,
              end_time: slot.end_time,
              duration: slot.duration,
              session_status: "PENDING",
              notes: AUTO_GENERATED_SCHEDULE_NOTE,
              status: 1,
              created_by: ctx.user.id,
              updated_by: ctx.user.id,
            },
          });
        }
      }

      return { customBatch, enrollment };
    });

    return ok(created, "Custom single 1-on-1 batch sold and scheduled", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
