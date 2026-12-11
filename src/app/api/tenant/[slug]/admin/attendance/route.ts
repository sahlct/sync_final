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
      requiredPermission: ["admin.daily_attendance.view", "coach.daily_attendance.view"],
    });

    const { searchParams } = new URL(req.url);
    const courseId = searchParams.get("course_id") ?? "";
    const batchId = searchParams.get("batch_id") ?? "";
    const dateStr =
      searchParams.get("date") || getTodayDateStringInTz(ctx.tenant!.timezone);
    const { startUtc, endUtc } = getTenantDayBounds(dateStr, ctx.tenant!.timezone);

    const classes = await prisma.classSchedule.findMany({
      where: {
        tenant_id: ctx.tenant!.id,
        status: 1,
        schedule_date: { gte: startUtc, lte: endUtc },
        ...(courseId ? { course_id: courseId } : {}),
        ...(batchId ? { batch_id: batchId } : {}),
        ...(ctx.activePortal === "COACH" && ctx.profileIds.coachId
          ? { coach_id: ctx.profileIds.coachId }
          : {}),
      },
      orderBy: { start_time: "asc" },
      include: {
        course: { select: { id: true, course_name: true } },
        batch: {
          select: {
            id: true,
            batch_name: true,
            enrollments: {
              where: { status: 1, enrollment_status: "ACTIVE" },
              include: {
                student: {
                  select: { id: true, std_name: true, email: true, std_photo: true },
                },
              },
            },
          },
        },
        coach: { select: { id: true, coach_name: true } },
        attendances: {
          where: { status: 1 },
        },
      },
    });

    return ok({ date: dateStr, classes });
  } catch (err) {
    return handleApiError(err);
  }
}

const markAttendanceSchema = z.object({
  class_schedule_id: z.string().min(1),
  records: z
    .array(
      z.object({
        student_id: z.string().min(1),
        attendance_status: z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED"]),
        remarks: z.string().optional().nullable(),
      })
    )
    .min(1),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH"],
      requiredPermission: [
        "admin.daily_attendance.create",
        "coach.daily_attendance.create",
      ],
    });

    const body = await req.json();
    const parsed = markAttendanceSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const { class_schedule_id, records } = parsed.data;
    const schedule = await prisma.classSchedule.findFirst({
      where: { id: class_schedule_id, tenant_id: ctx.tenant!.id },
    });
    if (!schedule) return fail("Class schedule not found", 404);

    await prisma.$transaction(
      records.map((rec) =>
        prisma.attendance.upsert({
          where: {
            class_schedule_id_student_id: {
              class_schedule_id,
              student_id: rec.student_id,
            },
          },
          update: {
            attendance_status: rec.attendance_status,
            remarks: rec.remarks || null,
            marked_by: ctx.user.id,
            marked_at: new Date(),
            updated_by: ctx.user.id,
          },
          create: {
            tenant_id: ctx.tenant!.id,
            class_schedule_id,
            batch_id: schedule.batch_id,
            student_id: rec.student_id,
            attendance_status: rec.attendance_status,
            remarks: rec.remarks || null,
            marked_by: ctx.user.id,
            marked_at: new Date(),
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          },
        })
      )
    );

    return ok({ count: records.length }, "Attendance saved successfully");
  } catch (err) {
    return handleApiError(err);
  }
}
