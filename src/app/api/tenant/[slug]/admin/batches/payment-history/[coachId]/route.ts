import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import { getTenantDayBounds } from "@/lib/timezone";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string; coachId: string }> }
) {
  try {
    const { slug, coachId } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH"],
      requiredPermission: [
        "admin.coach_payment_history.view",
        "coach.coach_payment_history.view",
      ],
    });

    if (
      ctx.activePortal === "COACH" &&
      ctx.profileIds.coachId &&
      ctx.profileIds.coachId !== coachId
    ) {
      return fail("You can only view your own payment history", 403);
    }

    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("start_date");
    const endDate = searchParams.get("end_date");
    const tz = ctx.tenant!.timezone;

    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (startDate) {
      dateFilter.gte = getTenantDayBounds(startDate, tz).startUtc;
    }
    if (endDate) {
      dateFilter.lte = getTenantDayBounds(endDate, tz).endUtc;
    }

    const coach = await prisma.coach.findFirst({
      where: { id: coachId, tenant_id: ctx.tenant!.id },
      select: {
        id: true,
        coach_name: true,
        email: true,
        contact_no: true,
        salary_mode: true,
        salary_amount: true,
      },
    });
    if (!coach) return fail("Coach not found", 404);

    const classes = await prisma.classSchedule.findMany({
      where: {
        tenant_id: ctx.tenant!.id,
        coach_id: coachId,
        status: 1,
        ...(startDate || endDate ? { schedule_date: dateFilter } : {}),
      },
      orderBy: { schedule_date: "desc" },
      include: {
        batch: { select: { id: true, batch_name: true } },
        course: { select: { id: true, course_name: true } },
        coach_payments: {
          where: { coach_id: coachId, status: 1 },
        },
      },
    });

    const payments = await prisma.coachPayment.findMany({
      where: {
        tenant_id: ctx.tenant!.id,
        coach_id: coachId,
        status: 1,
        ...(startDate || endDate ? { created_at: dateFilter } : {}),
      },
      orderBy: { created_at: "desc" },
    });

    const totalAmount = payments.reduce((a, p) => a + Number(p.amount), 0);
    const totalPaid = payments.reduce((a, p) => a + Number(p.paid_amount), 0);
    const totalPending = Math.max(0, totalAmount - totalPaid);

    return ok({
      coach,
      summary: {
        total_classes: classes.length,
        completed_classes: classes.filter((c) => c.session_status === "COMPLETED").length,
        total_amount: totalAmount,
        total_paid: totalPaid,
        total_pending: totalPending,
      },
      classes,
      payments,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
