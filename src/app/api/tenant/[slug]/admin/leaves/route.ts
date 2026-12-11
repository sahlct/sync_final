import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const leaveSchema = z.object({
  student_id: z.string().optional(),
  course_id: z.string().optional().nullable(),
  batch_id: z.string().optional().nullable(),
  from_date: z.string().min(1, "From date is required"),
  to_date: z.string().min(1, "To date is required"),
  reason: z.string().min(3, "Reason is required"),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH", "STUDENT", "PARENT"],
    });

    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search } = parseTableQuery(searchParams);
    const courseId = searchParams.get("course_id") ?? "";
    const batchId = searchParams.get("batch_id") ?? "";
    const leaveStatus = searchParams.get("leave_status") ?? "";

    let extraFilter: Record<string, unknown> = {};
    if (ctx.activePortal === "STUDENT" && ctx.profileIds.studentId) {
      extraFilter = { student_id: ctx.profileIds.studentId };
    } else if (ctx.activePortal === "PARENT" && ctx.profileIds.parentId) {
      const links = await prisma.parentStudent.findMany({
        where: { parent_id: ctx.profileIds.parentId, status: 1 },
        select: { student_id: true },
      });
      extraFilter = { student_id: { in: links.map((l) => l.student_id) } };
    } else if (ctx.activePortal === "COACH" && ctx.profileIds.coachId) {
      const coachBatches = await prisma.batchCoach.findMany({
        where: { coach_id: ctx.profileIds.coachId, status: 1 },
        select: { batch_id: true },
      });
      extraFilter = { batch_id: { in: coachBatches.map((b) => b.batch_id) } };
    }

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...extraFilter,
      ...(courseId ? { course_id: courseId } : {}),
      ...(batchId ? { batch_id: batchId } : {}),
      ...(leaveStatus ? { leave_status: leaveStatus } : {}),
      ...(search
        ? {
            OR: [
              { reason: { contains: search, mode: "insensitive" as const } },
              {
                student: {
                  std_name: { contains: search, mode: "insensitive" as const },
                },
              },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.studentLeave.count({ where }),
      prisma.studentLeave.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          student: { select: { id: true, std_name: true, email: true } },
          course: { select: { id: true, course_name: true } },
          batch: { select: { id: true, batch_name: true } },
        },
      }),
    ]);

    return ok(items, "Student leaves fetched", buildPaginationMeta(page, limit, total));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "STUDENT", "PARENT"],
    });
    const body = await req.json();
    const parsed = leaveSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const studentId =
      ctx.activePortal === "STUDENT" ? ctx.profileIds.studentId : d.student_id;

    if (!studentId) return fail("Student ID is required", 400);

    let resolvedCourseId = d.course_id || null;
    if (d.batch_id && !resolvedCourseId) {
      const b = await prisma.batch.findFirst({
        where: { id: d.batch_id, tenant_id: ctx.tenant!.id },
        select: { course_id: true },
      });
      resolvedCourseId = b?.course_id ?? null;
    }

    const leave = await prisma.studentLeave.create({
      data: {
        tenant_id: ctx.tenant!.id,
        student_id: studentId,
        course_id: resolvedCourseId,
        batch_id: d.batch_id || null,
        from_date: new Date(d.from_date),
        to_date: new Date(d.to_date),
        reason: d.reason.trim(),
        leave_status: "PENDING",
        status: 1,
        created_by: ctx.user.id,
        updated_by: ctx.user.id,
      },
    });

    return ok(leave, "Leave application submitted", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
