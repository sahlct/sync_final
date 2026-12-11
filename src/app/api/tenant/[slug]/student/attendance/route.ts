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
      requiredPermission: "student.daily_attendance.view",
    });

    if (!ctx.profileIds.studentId) {
      return fail("Student profile not found", 404);
    }

    const records = await prisma.attendance.findMany({
      where: {
        student_id: ctx.profileIds.studentId,
        tenant_id: ctx.tenant!.id,
        status: 1,
      },
      orderBy: { marked_at: "desc" },
      include: {
        batch: {
          select: {
            id: true,
            batch_name: true,
            course: { select: { id: true, course_name: true } },
          },
        },
        class_schedule: {
          select: {
            id: true,
            title: true,
            schedule_date: true,
            start_time: true,
            end_time: true,
          },
        },
      },
    });

    const total = records.length;
    const present = records.filter(
      (r) => r.attendance_status === "PRESENT" || r.attendance_status === "LATE"
    ).length;
    const absent = records.filter((r) => r.attendance_status === "ABSENT").length;

    return ok({
      summary: {
        total,
        present,
        absent,
        percentage: total > 0 ? Number(((present / total) * 100).toFixed(1)) : 0,
      },
      records,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
