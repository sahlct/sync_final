import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  generateScheduleSessionsFromPatterns,
  parsePatternTimes,
} from "@/lib/schedule-generator";

const createScheduleSchema = z.object({
  mode: z.enum(["SINGLE", "GENERATE_FROM_BATCH"]).default("SINGLE"),
  batch_id: z.string().min(1, "Batch is required"),
  course_id: z.string().optional(),
  syllabus_id: z.string().optional().nullable(),
  coach_id: z.string().optional().nullable(),
  venue_id: z.string().optional().nullable(),
  title: z.string().optional(),
  schedule_date: z.string().optional(),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  duration: z.coerce.number().int().min(5).default(60),
  session_status: z.enum(["PENDING", "COMPLETED", "CANCELLED"]).default("PENDING"),
  notes: z.string().optional().nullable(),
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
    const sessionStatus = searchParams.get("session_status") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...(courseId ? { course_id: courseId } : {}),
      ...(batchId ? { batch_id: batchId } : {}),
      ...(sessionStatus ? { session_status: sessionStatus } : {}),
      ...(ctx.activePortal === "COACH" && ctx.profileIds.coachId
        ? { coach_id: ctx.profileIds.coachId }
        : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" as const } },
              {
                batch: {
                  batch_name: { contains: search, mode: "insensitive" as const },
                },
              },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.classSchedule.count({ where }),
      prisma.classSchedule.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ schedule_date: "asc" }, { start_time: "asc" }],
        include: {
          course: { select: { id: true, course_name: true, category: true } },
          batch: { select: { id: true, batch_name: true, batch_type: true } },
          syllabus: { select: { id: true, title: true, order_index: true } },
          coach: { select: { id: true, coach_name: true } },
          venue: { select: { id: true, venue_name: true } },
        },
      }),
    ]);

    return ok(items, "Schedules fetched", buildPaginationMeta(page, limit, total));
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
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.schedules.create",
    });

    const body = await req.json();
    const parsed = createScheduleSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const tenantId = ctx.tenant!.id;

    const batch = await prisma.batch.findFirst({
      where: { id: d.batch_id, tenant_id: tenantId },
      include: {
        batch_coaches: { where: { status: 1 }, orderBy: { is_primary: "desc" } },
      },
    });
    if (!batch) return fail("Batch not found", 404);

    if (d.mode === "GENERATE_FROM_BATCH") {
      if (!batch.start_date || !batch.end_date) {
        return fail("Batch start_date and end_date are required to generate timetable", 400);
      }
      const pts = parsePatternTimes(batch.pattern_times);
      if (!pts.length) {
        return fail("Batch has no pattern_times configured", 400);
      }
      const syllabi = await prisma.syllabus.findMany({
        where: { course_id: batch.course_id, tenant_id: tenantId, status: 1 },
        orderBy: { order_index: "asc" },
      });

      const generated = generateScheduleSessionsFromPatterns({
        startDate: batch.start_date,
        endDate: batch.end_date,
        maxClasses: batch.class_count,
        classPatterns: batch.class_pattern,
        patternTimes: pts,
        defaultDuration: batch.duration,
      });

      const created = await prisma.$transaction(
        generated.map((slot, idx) => {
          const syll = syllabi.length ? syllabi[idx % syllabi.length] : null;
          return prisma.classSchedule.create({
            data: {
              tenant_id: tenantId,
              batch_id: batch.id,
              course_id: batch.course_id,
              syllabus_id: syll?.id ?? null,
              coach_id: d.coach_id || batch.batch_coaches[0]?.coach_id || null,
              venue_id: d.venue_id || batch.venue_id || null,
              title: syll ? `Class ${idx + 1}: ${syll.title}` : `Class ${idx + 1}`,
              schedule_date: slot.schedule_date,
              start_time: slot.start_time,
              end_time: slot.end_time,
              duration: slot.duration,
              session_status: "PENDING",
              status: 1,
              created_by: ctx.user.id,
              updated_by: ctx.user.id,
            },
          });
        })
      );

      return ok(
        { count: created.length },
        `Generated ${created.length} class schedules`,
        undefined,
        201
      );
    }

    if (!d.title || !d.schedule_date || !d.start_time || !d.end_time) {
      return fail(
        "Title, schedule date, start time, and end time are required",
        422
      );
    }

    const schedule = await prisma.classSchedule.create({
      data: {
        tenant_id: tenantId,
        batch_id: batch.id,
        course_id: d.course_id || batch.course_id,
        syllabus_id: d.syllabus_id || null,
        coach_id: d.coach_id || batch.batch_coaches[0]?.coach_id || null,
        venue_id: d.venue_id || batch.venue_id || null,
        title: d.title.trim(),
        schedule_date: new Date(d.schedule_date),
        start_time: d.start_time,
        end_time: d.end_time,
        duration: d.duration,
        session_status: d.session_status,
        notes: d.notes || null,
        status: 1,
        created_by: ctx.user.id,
        updated_by: ctx.user.id,
      },
    });

    return ok(schedule, "Class schedule created", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
