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
import {
  createUniqueShortMeetCode,
  isMeetingLinkInactive,
  summarizeVisionLoopHistory,
} from "@/lib/visionloop";

const meetingSchema = z.object({
  batch_id: z.string().optional().nullable(),
  title: z.string().min(2, "Meeting title is required"),
  description: z.string().optional().nullable(),
  scheduled_start: z.string().optional().nullable(),
  scheduled_end: z.string().optional().nullable(),
  link_expires_at: z.string().optional().nullable(),
  is_link_expired: z.boolean().optional(),
  allow_parents: z.boolean().default(false),
  meeting_status: z
    .enum(["SCHEDULED", "LIVE", "ENDED", "CANCELLED"])
    .optional(),
});

function parseOptionalDate(val?: string | null): Date | null | "INVALID" {
  if (!val || !val.trim()) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? "INVALID" : d;
}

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
    const scope = searchParams.get("scope") ?? "all";
    const now = new Date();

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
          { batch_id: null },
        ],
      };
    } else if (ctx.activePortal === "STUDENT" && ctx.profileIds.studentId) {
      const enr = await prisma.batchEnrollment.findMany({
        where: { student_id: ctx.profileIds.studentId, status: 1 },
        select: { batch_id: true },
      });
      portalFilter = {
        OR: [
          { batch_id: { in: enr.map((e) => e.batch_id) } },
          { batch_id: null },
        ],
      };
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
        OR: [
          { batch_id: { in: enr.map((e) => e.batch_id) } },
          { batch_id: null },
        ],
      };
    }

    const searchClause = search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" as const } },
            { room_code: { contains: search, mode: "insensitive" as const } },
            { short_code: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : undefined;

    const scopeFilter =
      scope === "active"
        ? {
            meeting_status: { in: ["SCHEDULED", "LIVE"] },
            is_link_expired: false,
            OR: [{ link_expires_at: null }, { link_expires_at: { gt: now } }],
          }
        : scope === "history"
          ? {
              OR: [
                { meeting_status: { in: ["ENDED", "CANCELLED"] } },
                { is_link_expired: true },
                { link_expires_at: { lte: now } },
              ],
            }
          : undefined;

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      AND: [
        portalFilter,
        ...(batchId ? [{ batch_id: batchId }] : []),
        ...(statusFilter ? [{ meeting_status: statusFilter }] : []),
        ...(scopeFilter ? [scopeFilter] : []),
        ...(searchClause ? [searchClause] : []),
      ],
    };

    const [total, items] = await Promise.all([
      prisma.visionLoopMeeting.count({ where }),
      prisma.visionLoopMeeting.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          batch: {
            select: {
              id: true,
              batch_name: true,
              course: { select: { id: true, course_name: true } },
            },
          },
          host_user: { select: { id: true, full_name: true, email: true } },
          join_requests: {
            where: { status: 1 },
            select: { id: true, request_status: true },
          },
          participant_logs: {
            select: {
              peer_key: true,
              user_id: true,
              email: true,
              phone: true,
              display_name: true,
              role_label: true,
              participant_type: true,
              joined_at: true,
              last_active_at: true,
              left_at: true,
            },
          },
        },
      }),
    ]);

    const enriched = items.map((m) => {
      const summary = summarizeVisionLoopHistory(
        m,
        m.participant_logs,
        m.join_requests
      );
      const pendingJoinRequests = m.join_requests.filter(
        (jr) => jr.request_status === "PENDING"
      );
      const { participant_logs: _logs, ...meetingFields } = m;
      void _logs;
      return {
        ...meetingFields,
        join_requests: pendingJoinRequests,
        effective_link_expired: isMeetingLinkInactive(m).inactive,
        duration_seconds: summary.duration_seconds,
        joined_users_count: summary.joined_users_count,
        internal_users_count: summary.internal_users_count,
        outside_users_count: summary.outside_users_count,
        requested_count: summary.requested_count,
        accepted_count: summary.accepted_count,
        started_at: summary.started_at,
        ended_at: summary.ended_at,
      };
    });

    return ok(
      enriched,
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
    const batchIdClean = d.batch_id?.trim() || null;

    if (batchIdClean) {
      const batch = await prisma.batch.findFirst({
        where: { id: batchIdClean, tenant_id: ctx.tenant!.id },
        select: { id: true },
      });
      if (!batch) return fail("Batch not found", 404);
    }

    const scheduledStart = parseOptionalDate(d.scheduled_start);
    const scheduledEnd = parseOptionalDate(d.scheduled_end);
    const linkExpiresAt = parseOptionalDate(d.link_expires_at);

    if (
      scheduledStart === "INVALID" ||
      scheduledEnd === "INVALID" ||
      linkExpiresAt === "INVALID"
    ) {
      return fail("Invalid date/time format provided", 422);
    }

    const roomCode = `sync360-${ctx.tenant!.slug}-${crypto
      .randomUUID()
      .slice(0, 8)}`;
    const shortCode = await createUniqueShortMeetCode();

    const meeting = await prisma.visionLoopMeeting.create({
      data: {
        tenant_id: ctx.tenant!.id,
        batch_id: batchIdClean,
        host_user_id: ctx.user.id,
        title: d.title.trim(),
        description: d.description?.trim() || null,
        room_code: roomCode,
        short_code: shortCode,
        scheduled_start: scheduledStart,
        scheduled_end: scheduledEnd,
        link_expires_at: linkExpiresAt,
        is_link_expired: d.is_link_expired ?? false,
        allow_parents: d.allow_parents,
        meeting_status: d.meeting_status ?? (scheduledStart ? "SCHEDULED" : "LIVE"),
        provider: "WEBRTC_JITSI",
        status: 1,
        created_by: ctx.user.id,
        updated_by: ctx.user.id,
      },
      include: {
        batch: {
          select: {
            id: true,
            batch_name: true,
            course: { select: { id: true, course_name: true } },
          },
        },
        host_user: { select: { id: true, full_name: true, email: true } },
        join_requests: {
          where: { request_status: "PENDING", status: 1 },
          select: { id: true },
        },
      },
    });

    return ok(meeting, "VisionLoop meeting created with short link", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
