import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import { getTodayDateStringInTz, getTenantDayBounds } from "@/lib/timezone";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.dashboard.view",
    });

    const tenantId = ctx.tenant!.id;
    const todayStr = getTodayDateStringInTz(ctx.tenant!.timezone);
    const { startUtc, endUtc } = getTenantDayBounds(todayStr, ctx.tenant!.timezone);

    const [
      coursesCount,
      batchesCount,
      studentsCount,
      coachesCount,
      parentsCount,
      venuesCount,
      pendingRegsCount,
      pendingLeavesCount,
      todayClasses,
      recentPayments,
      feeSum,
      refundSum,
    ] = await Promise.all([
      prisma.course.count({ where: { tenant_id: tenantId, status: 1 } }),
      prisma.batch.count({ where: { tenant_id: tenantId, status: 1 } }),
      prisma.student.count({ where: { tenant_id: tenantId, status: 1 } }),
      prisma.coach.count({ where: { tenant_id: tenantId, status: 1 } }),
      prisma.parent.count({ where: { tenant_id: tenantId, status: 1 } }),
      prisma.venue.count({ where: { tenant_id: tenantId, status: 1 } }),
      prisma.registrationRequest.count({
        where: { tenant_id: tenantId, approval_status: "PENDING", status: 1 },
      }),
      prisma.studentLeave.count({
        where: { tenant_id: tenantId, leave_status: "PENDING", status: 1 },
      }),
      prisma.classSchedule.findMany({
        where: {
          tenant_id: tenantId,
          schedule_date: { gte: startUtc, lte: endUtc },
          status: 1,
        },
        include: {
          batch: { select: { batch_name: true } },
          course: { select: { course_name: true } },
          coach: { select: { coach_name: true } },
          venue: { select: { venue_name: true } },
        },
        orderBy: { start_time: "asc" },
        take: 8,
      }),
      prisma.feeTransaction.findMany({
        where: { tenant_id: tenantId, status: 1 },
        include: {
          student: { select: { std_name: true } },
          batch: { select: { batch_name: true } },
        },
        orderBy: { payment_date: "desc" },
        take: 6,
      }),
      prisma.feeTransaction.aggregate({
        where: { tenant_id: tenantId, transaction_type: "PAYMENT", status: 1 },
        _sum: { amount: true },
      }),
      prisma.feeTransaction.aggregate({
        where: { tenant_id: tenantId, transaction_type: "REFUND", status: 1 },
        _sum: { amount: true },
      }),
    ]);

    const totalCollected = Number(feeSum._sum.amount ?? 0);
    const totalRefunded = Number(refundSum._sum.amount ?? 0);

    return ok({
      stats: {
        coursesCount,
        batchesCount,
        studentsCount,
        coachesCount,
        parentsCount,
        venuesCount,
        pendingRegsCount,
        pendingLeavesCount,
        netRevenue: totalCollected - totalRefunded,
        totalCollected,
      },
      todayClasses,
      recentPayments,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
