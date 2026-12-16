import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import { getTenantDayBounds, getTodayDateStringInTz } from "@/lib/timezone";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH"],
      requiredPermission: ["admin.timetable_report.view", "coach.schedules.view"],
    });

    const { searchParams } = new URL(req.url);
    const dateStr =
      searchParams.get("date") || getTodayDateStringInTz(ctx.tenant!.timezone);
    const statusFilter = searchParams.get("session_status") ?? "";
    const batchId = searchParams.get("batch_id") ?? "";
    const { startUtc, endUtc } = getTenantDayBounds(dateStr, ctx.tenant!.timezone);

    const schedules = await prisma.classSchedule.findMany({
      where: {
        tenant_id: ctx.tenant!.id,
        schedule_date: { gte: startUtc, lte: endUtc },
        status: 1,
        ...(statusFilter ? { session_status: statusFilter } : {}),
        ...(batchId ? { batch_id: batchId } : {}),
        ...(ctx.activePortal === "COACH" && ctx.profileIds.coachId
          ? { coach_id: ctx.profileIds.coachId }
          : {}),
      },
      orderBy: [{ start_time: "asc" }],
      include: {
        batch: { select: { id: true, batch_name: true, batch_type: true } },
        course: { select: { id: true, course_name: true, category: true } },
        syllabus: { select: { id: true, title: true } },
        coach: { select: { id: true, coach_name: true } },
        venue: { select: { id: true, venue_name: true } },
        _count: { select: { attendances: true } },
      },
    });

    return ok({ date: dateStr, timezone: ctx.tenant!.timezone, schedules });
  } catch (err) {
    return handleApiError(err);
  }
}

const toggleStatusSchema = z.object({
  schedule_id: z.string().min(1),
  session_status: z.enum(["PENDING", "COMPLETED", "CANCELLED"]),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH"],
      requiredPermission: ["admin.timetable_report.edit", "coach.schedules.edit"],
    });

    const body = await req.json();
    const parsed = toggleStatusSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const { schedule_id, session_status } = parsed.data;
    const tenantId = ctx.tenant!.id;

    const schedule = await prisma.classSchedule.findFirst({
      where: { id: schedule_id, tenant_id: tenantId },
      include: {
        coach: true,
      },
    });
    if (!schedule) return fail("Class schedule not found", 404);

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.classSchedule.update({
        where: { id: schedule_id },
        data: {
          session_status,
          completed_at: session_status === "COMPLETED" ? new Date() : null,
          updated_by: ctx.user.id,
        },
      });

      if (session_status !== "COMPLETED") {
        await tx.coachPayment.deleteMany({
          where: {
            class_schedule_id: schedule.id,
            tenant_id: tenantId,
            payment_status: "PENDING",
            paid_amount: { lte: 0 },
          },
        });
      } else if (schedule.coach) {
        const existingPay = await tx.coachPayment.findFirst({
          where: { class_schedule_id: schedule.id, tenant_id: tenantId },
        });
        if (!existingPay) {
          const batchCoach = await tx.batchCoach.findFirst({
            where: { batch_id: schedule.batch_id, coach_id: schedule.coach.id },
          });
          const baseRate = Number(
            batchCoach?.custom_rate ?? schedule.coach.salary_amount ?? 0
          );
          let computedAmount = baseRate;
          if (schedule.coach.salary_mode === "HOUR") {
            computedAmount = Number(((baseRate * schedule.duration) / 60).toFixed(2));
          } else if (schedule.coach.salary_mode === "MONTHLY") {
            computedAmount = Number((baseRate / 24).toFixed(2));
          }

          await tx.coachPayment.create({
            data: {
              tenant_id: tenantId,
              coach_id: schedule.coach.id,
              batch_id: schedule.batch_id,
              class_schedule_id: schedule.id,
              classes_count: 1,
              amount: computedAmount,
              paid_amount: 0,
              payment_status: "PENDING",
              notes: `Auto-accrued from completed class: ${schedule.title}`,
              status: 1,
              created_by: ctx.user.id,
              updated_by: ctx.user.id,
            },
          });
        }
      }

      return next;
    });

    const readable =
      session_status.charAt(0) + session_status.slice(1).toLowerCase();
    return ok(updated, `Class marked as ${readable}`);
  } catch (err) {
    return handleApiError(err);
  }
}
