import { prisma } from "@/lib/prisma";
import { buildPaginationMeta, ok, parseTableQuery } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH"],
      requiredPermission: ["admin.attendance_report.view", "coach.daily_attendance.view"],
    });

    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search } = parseTableQuery(searchParams);
    const courseId = searchParams.get("course_id") ?? "";
    const batchId = searchParams.get("batch_id") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...(batchId ? { batch_id: batchId } : {}),
      ...(courseId ? { batch: { course_id: courseId } } : {}),
      ...(search
        ? {
            student: {
              std_name: { contains: search, mode: "insensitive" as const },
            },
          }
        : {}),
    };

    const [total, enrollments] = await Promise.all([
      prisma.batchEnrollment.count({ where }),
      prisma.batchEnrollment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { student: { std_name: "asc" } },
        include: {
          student: { select: { id: true, std_name: true, email: true } },
          batch: {
            select: {
              id: true,
              batch_name: true,
              course: { select: { id: true, course_name: true } },
            },
          },
        },
      }),
    ]);

    const rows = await Promise.all(
      enrollments.map(async (e) => {
        const records = await prisma.attendance.findMany({
          where: {
            tenant_id: ctx.tenant!.id,
            batch_id: e.batch_id,
            student_id: e.student_id,
            status: 1,
          },
          select: { attendance_status: true },
        });
        const totalClass = records.length;
        const present = records.filter(
          (r) => r.attendance_status === "PRESENT" || r.attendance_status === "LATE"
        ).length;
        const absent = records.filter(
          (r) => r.attendance_status === "ABSENT"
        ).length;
        const pct = totalClass > 0 ? Number(((present / totalClass) * 100).toFixed(1)) : 0;

        return {
          id: e.id,
          student_id: e.student_id,
          std_name: e.student.std_name,
          email: e.student.email,
          course_name: e.batch.course.course_name,
          batch_name: e.batch.batch_name,
          total_class: totalClass,
          present,
          absent,
          present_percentage: pct,
        };
      })
    );

    return ok(
      rows,
      "Attendance report fetched",
      buildPaginationMeta(page, limit, total)
    );
  } catch (err) {
    return handleApiError(err);
  }
}
