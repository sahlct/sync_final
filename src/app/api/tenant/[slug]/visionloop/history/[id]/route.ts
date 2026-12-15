import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  isMeetingLinkInactive,
  summarizeVisionLoopHistory,
} from "@/lib/visionloop";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH", "STUDENT", "PARENT"],
    });

    const isHostOrAdmin =
      ctx.activePortal === "ADMIN" || ctx.activePortal === "COACH";

    const meeting = await prisma.visionLoopMeeting.findFirst({
      where: {
        tenant_id: ctx.tenant!.id,
        status: 1,
        OR: [{ id }, { room_code: id }, { short_code: id }],
      },
      include: {
        batch: {
          include: {
            course: { select: { id: true, course_name: true } },
            batch_coaches: {
              include: {
                coach: { select: { id: true, coach_name: true, user_id: true } },
              },
            },
            enrollments: {
              where: { status: 1 },
              include: {
                student: { select: { id: true, std_name: true, user_id: true } },
              },
            },
          },
        },
        host_user: { select: { id: true, full_name: true, email: true, phone: true } },
        participant_logs: {
          orderBy: { joined_at: "asc" },
        },
        join_requests: {
          where: { status: 1 },
          orderBy: { created_at: "desc" },
        },
        _count: {
          select: { chat_messages: true },
        },
      },
    });

    if (!meeting) return fail("Meeting not found", 404);

    if (ctx.activePortal === "PARENT") {
      if (!meeting.allow_parents) {
        return fail("Parents are not allowed to view this meeting history", 403);
      }
      if (meeting.batch && ctx.profileIds.parentId) {
        const links = await prisma.parentStudent.findMany({
          where: { parent_id: ctx.profileIds.parentId, status: 1 },
          select: { student_id: true },
        });
        const childIds = new Set(links.map((l) => l.student_id));
        const hasChild = meeting.batch.enrollments.some((e) =>
          childIds.has(e.student_id)
        );
        if (!hasChild) {
          return fail("Your connected children were not in this batch", 403);
        }
      }
    } else if (
      ctx.activePortal === "STUDENT" &&
      meeting.batch &&
      ctx.profileIds.studentId
    ) {
      const enrolled = meeting.batch.enrollments.some(
        (e) => e.student_id === ctx.profileIds.studentId
      );
      if (!enrolled) {
        return fail("You are not enrolled in this batch", 403);
      }
    } else if (
      ctx.activePortal === "COACH" &&
      meeting.batch &&
      ctx.profileIds.coachId
    ) {
      const coachesBatch = meeting.batch.batch_coaches.some(
        (bc) => bc.coach_id === ctx.profileIds.coachId
      );
      if (!coachesBatch && meeting.host_user_id !== ctx.user.id) {
        return fail("You are not assigned to this batch", 403);
      }
    }

    const summary = summarizeVisionLoopHistory(
      meeting,
      meeting.participant_logs,
      meeting.join_requests
    );

    const { participant_logs: _logs, _count, ...meetingFields } = meeting;
    void _logs;

    return ok({
      meeting: {
        ...meetingFields,
        effective_link_expired: isMeetingLinkInactive(meeting).inactive,
        chat_messages_count: _count.chat_messages,
      },
      summary: {
        started_at: summary.started_at,
        ended_at: summary.ended_at,
        duration_seconds: summary.duration_seconds,
        joined_users_count: summary.joined_users_count,
        internal_users_count: summary.internal_users_count,
        outside_users_count: summary.outside_users_count,
        requested_count: summary.requested_count,
        accepted_count: summary.accepted_count,
        rejected_count: summary.rejected_count,
        pending_count: summary.pending_count,
      },
      participants: summary.participants,
      join_requests: isHostOrAdmin ? meeting.join_requests : [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}
