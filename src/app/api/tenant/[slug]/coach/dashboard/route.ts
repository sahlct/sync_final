import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["COACH"],
      requiredPermission: "coach.dashboard.view",
    });

    if (!ctx.profileIds.coachId) {
      return fail("Coach profile not linked to this account", 404);
    }

    const coachId = ctx.profileIds.coachId;
    const tenantId = ctx.tenant!.id;

    const [batches, upcomingClasses, payments, pendingLeaves] = await Promise.all([
      prisma.batchCoach.findMany({
        where: { coach_id: coachId, tenant_id: tenantId, status: 1 },
        include: {
          batch: {
            include: {
              course: { select: { id: true, course_name: true, category: true } },
              venue: { select: { id: true, venue_name: true } },
              _count: { select: { enrollments: true } },
            },
          },
        },
      }),
      prisma.classSchedule.findMany({
        where: { coach_id: coachId, tenant_id: tenantId, status: 1 },
        orderBy: [{ schedule_date: "asc" }, { start_time: "asc" }],
        take: 10,
        include: {
          batch: { select: { id: true, batch_name: true } },
          course: { select: { id: true, course_name: true } },
          syllabus: { select: { id: true, title: true } },
          venue: { select: { id: true, venue_name: true } },
        },
      }),
      prisma.coachPayment.findMany({
        where: { coach_id: coachId, tenant_id: tenantId, status: 1 },
        select: { amount: true, paid_amount: true },
      }),
      prisma.studentLeave.count({
        where: {
          tenant_id: tenantId,
          leave_status: "PENDING",
          status: 1,
          batch: { batch_coaches: { some: { coach_id: coachId } } },
        },
      }),
    ]);

    const totalEarned = payments.reduce((a, p) => a + Number(p.amount), 0);
    const totalPaid = payments.reduce((a, p) => a + Number(p.paid_amount), 0);

    return ok({
      coachId,
      stats: {
        assignedBatches: batches.length,
        upcomingClassesCount: upcomingClasses.filter(
          (c) => c.session_status === "PENDING"
        ).length,
        pendingLeaves,
        totalEarned,
        totalPaid,
        totalPending: Math.max(0, totalEarned - totalPaid),
      },
      batches: batches.map((b) => b.batch),
      upcomingClasses,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
