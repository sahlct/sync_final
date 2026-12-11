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
      allowedPortals: ["STUDENT"],
      requiredPermission: "student.dashboard.view",
    });

    if (!ctx.profileIds.studentId) {
      return fail("Student profile not linked to this account", 404);
    }

    const studentId = ctx.profileIds.studentId;
    const tenantId = ctx.tenant!.id;

    const enrollments = await prisma.batchEnrollment.findMany({
      where: { student_id: studentId, tenant_id: tenantId, status: 1 },
      include: {
        batch: {
          include: {
            course: { select: { id: true, course_name: true, category: true } },
            venue: { select: { id: true, venue_name: true } },
            batch_coaches: {
              include: { coach: { select: { id: true, coach_name: true } } },
            },
          },
        },
      },
    });

    const batchIds = enrollments.map((e) => e.batch_id);

    const [upcomingClasses, attendances, leaves] = await Promise.all([
      batchIds.length
        ? prisma.classSchedule.findMany({
            where: {
              tenant_id: tenantId,
              batch_id: { in: batchIds },
              status: 1,
            },
            orderBy: [{ schedule_date: "asc" }, { start_time: "asc" }],
            take: 15,
            include: {
              batch: { select: { id: true, batch_name: true } },
              course: { select: { id: true, course_name: true } },
              syllabus: { select: { id: true, title: true } },
              coach: { select: { id: true, coach_name: true } },
              venue: { select: { id: true, venue_name: true } },
            },
          })
        : Promise.resolve([]),
      prisma.attendance.findMany({
        where: { student_id: studentId, tenant_id: tenantId, status: 1 },
      }),
      prisma.studentLeave.findMany({
        where: { student_id: studentId, tenant_id: tenantId, status: 1 },
        orderBy: { created_at: "desc" },
        take: 5,
      }),
    ]);

    const totalNet = enrollments.reduce((a, e) => a + Number(e.net_amount), 0);
    const totalPaid = enrollments.reduce((a, e) => a + Number(e.paid_amount), 0);
    const presentCount = attendances.filter(
      (a) => a.attendance_status === "PRESENT" || a.attendance_status === "LATE"
    ).length;
    const attendanceRate = attendances.length
      ? Number(((presentCount / attendances.length) * 100).toFixed(1))
      : 0;

    return ok({
      studentId,
      stats: {
        enrolledBatches: enrollments.length,
        attendanceRate,
        presentCount,
        totalAttendanceClasses: attendances.length,
        totalFee: totalNet,
        paidFee: totalPaid,
        pendingFee: Math.max(0, totalNet - totalPaid),
        pendingLeaves: leaves.filter((l) => l.leave_status === "PENDING").length,
      },
      enrollments,
      upcomingClasses,
      recentLeaves: leaves,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
