import { z } from "zod";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const meetingSchema = z.object({
  batch_id: z.string().min(1, "Batch is required"),
  title: z.string().min(2, "Meeting title is required"),
  description: z.string().optional().nullable(),
  scheduled_start: z.string().min(1, "Start date/time is required"),
  scheduled_end: z.string().optional().nullable(),
  allow_parents: z.boolean().default(false),
  meeting_status: z
    .enum(["SCHEDULED", "LIVE", "ENDED", "CANCELLED"])
    .default("SCHEDULED"),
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
    const batchId = searchParams.get("batch_id") ?? "";
    const statusFilter = searchParams.get("meeting_status") ?? "";

    let portalFilter: Record<string, unknown> = {};
    if (ctx.activePortal === "COACH" && ctx.profileIds.coachId) {
      const cb = await prisma.batchCoach.findMany({
        where: { coach_id: ctx.profileIds.coachId, status: 1 },
        select: { batch_id: true },
      });
      portalFilter = {
        OR: [
          { host_user_id: ctx.user.id },
          { batch_id: { in: cb.map((b) => b.batch_id) } },
        ],
      };
    } else if (ctx.activePortal === "STUDENT" && ctx.profileIds.studentId) {
      const enr = await prisma.batchEnrollment.findMany({
        where: { student_id: ctx.profileIds.studentId, status: 1 },
        select: { batch_id: true },
      });
      portalFilter = { batch_id: { in: enr.map((e) => e.batch_id) } };
    } else if (ctx.activePortal === "PARENT" && ctx.profileIds.parentId) {
      const children = await prisma.parentStudent.findMany({
        where: { parent_id: ctx.profileIds.parentId, status: 1 },
        select: { student_id: true },
      });
      const enr = await prisma.batchEnrollment.findMany({
        where: {
          student_id: { in: children.map((c) => c.student_id) },
          status: 1,
        },
        select: { batch_id: true },
      });
      // Parents can ONLY join meetings where allow_parents is explicitly enabled
      portalFilter = {
        allow_parents: true,
        batch_id: { in: enr.map((e) => e.batch_id) },
      };
    }

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...portalFilter,
      ...(batchId ? { batch_id: batchId } : {}),
      ...(statusFilter ? { meeting_status: statusFilter } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" as const } },
              { room_code: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.visionLoopMeeting.count({ where }),
      prisma.visionLoopMeeting.findMany({
        where,
        skip,
        take: limit,
        orderBy: { scheduled_start: "desc" },
        include: {
          batch: {
            select: {
              id: true,
              batch_name: true,
              course: { select: { id: true, course_name: true } },
            },
          },
          host_user: { select: { id: true, full_name: true, email: true } },
        },
      }),
    ]);

    return ok(
      items,
      "VisionLoop meetings fetched",
      buildPaginationMeta(page, limit, total)
    );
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
      allowedPortals: ["ADMIN", "COACH"],
      requiredPermission: ["admin.visionloop.create", "coach.visionloop.create"],
    });

    const body = await req.json();
    const parsed = meetingSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const batch = await prisma.batch.findFirst({
      where: { id: d.batch_id, tenant_id: ctx.tenant!.id },
    });
    if (!batch) return fail("Batch not found", 404);

    const roomCode = `sync360-${ctx.tenant!.slug}-${crypto
      .randomUUID()
      .slice(0, 8)}`;

    const meeting = await prisma.visionLoopMeeting.create({
      data: {
        tenant_id: ctx.tenant!.id,
        batch_id: batch.id,
        host_user_id: ctx.user.id,
        title: d.title.trim(),
        description: d.description || null,
        room_code: roomCode,
        scheduled_start: new Date(d.scheduled_start),
        scheduled_end: d.scheduled_end ? new Date(d.scheduled_end) : null,
        allow_parents: d.allow_parents,
        meeting_status: d.meeting_status,
        provider: "WEBRTC_JITSI",
        status: 1,
        created_by: ctx.user.id,
        updated_by: ctx.user.id,
      },
      include: {
        batch: { select: { id: true, batch_name: true } },
        host_user: { select: { id: true, full_name: true } },
      },
    });

    return ok(meeting, "VisionLoop meeting created", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
