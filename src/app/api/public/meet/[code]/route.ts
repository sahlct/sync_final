import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { getVisionLoopGuestFromRequest } from "@/lib/auth";
import {
  isMeetingLinkInactive,
  verifyMeetingParticipantByEmail,
} from "@/lib/visionloop";

export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const meeting = await prisma.visionLoopMeeting.findFirst({
      where: {
        OR: [{ short_code: code }, { room_code: code }],
      },
      include: {
        tenant: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo: true,
            timezone: true,
            status: true,
          },
        },
        batch: {
          select: {
            id: true,
            batch_name: true,
            course: { select: { id: true, course_name: true } },
          },
        },
        host_user: { select: { full_name: true } },
      },
    });

    if (!meeting || meeting.tenant.status !== 1) {
      return fail("VisionLoop meeting link not found", 404);
    }

    const linkState = isMeetingLinkInactive(meeting);

    let authorizedParticipant: {
      displayName: string;
      roleLabel: string;
      email: string;
    } | null = null;

    if (!linkState.inactive) {
      const guest = await getVisionLoopGuestFromRequest(req);
      if (guest && guest.meetingId === meeting.id) {
        const recheck = await verifyMeetingParticipantByEmail(
          meeting,
          guest.email
        );
        if (recheck.verified) {
          authorizedParticipant = {
            displayName: recheck.displayName,
            roleLabel: recheck.roleLabel,
            email: recheck.email,
          };
        }
      }
    }

    return ok({
      meeting: {
        id: meeting.id,
        title: meeting.title,
        description: meeting.description,
        short_code: meeting.short_code,
        room_code: meeting.room_code,
        scheduled_start: meeting.scheduled_start,
        scheduled_end: meeting.scheduled_end,
        link_expires_at: meeting.link_expires_at,
        allow_parents: meeting.allow_parents,
        meeting_status: meeting.meeting_status,
        tenant: {
          name: meeting.tenant.name,
          slug: meeting.tenant.slug,
          logo: meeting.tenant.logo,
          timezone: meeting.tenant.timezone,
        },
        batch: meeting.batch,
        host_user: meeting.host_user,
      },
      linkExpired: linkState.inactive,
      expiredReason: linkState.reason,
      authorizedParticipant,
    });
  } catch {
    return fail("Unable to load VisionLoop meeting", 500);
  }
}
