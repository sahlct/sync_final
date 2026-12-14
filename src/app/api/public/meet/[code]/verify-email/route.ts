import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import {
  clearVisionLoopGuestCookie,
  setVisionLoopGuestCookie,
  signVisionLoopGuestToken,
} from "@/lib/auth";
import {
  isMeetingLinkInactive,
  verifyMeetingParticipantByEmail,
} from "@/lib/visionloop";

const verifyEmailSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = await req.json();
    const parsed = verifyEmailSchema.safeParse(body);
    if (!parsed.success) {
      return fail(
        parsed.error.issues[0]?.message ?? "Please enter a valid email",
        422
      );
    }

    const meeting = await prisma.visionLoopMeeting.findFirst({
      where: {
        OR: [{ short_code: code }, { room_code: code }],
      },
      include: {
        tenant: { select: { status: true } },
      },
    });

    if (!meeting || meeting.tenant.status !== 1) {
      return fail("VisionLoop meeting not found", 404);
    }

    const linkState = isMeetingLinkInactive(meeting);
    if (linkState.inactive) {
      return fail(linkState.reason ?? "This meeting link has expired", 410);
    }

    const result = await verifyMeetingParticipantByEmail(
      meeting,
      parsed.data.email
    );

    if (result.verified) {
      const token = await signVisionLoopGuestToken({
        meetingId: meeting.id,
        tenantId: meeting.tenant_id,
        roomCode: meeting.room_code,
        shortCode: meeting.short_code,
        email: result.email,
        displayName: result.displayName,
        roleLabel: result.roleLabel,
      });

      const res = ok(
        {
          status: "VERIFIED",
          participant: {
            displayName: result.displayName,
            roleLabel: result.roleLabel,
            email: result.email,
          },
        },
        "Email verified — entering VisionLoop meeting"
      );
      setVisionLoopGuestCookie(res, token);
      return res;
    }

    if (result.requestStatus === "PENDING") {
      return ok(
        {
          status: "REQUEST_PENDING",
          request: {
            id: result.request?.id,
            requester_name: result.request?.requester_name,
            requester_email: result.request?.requester_email,
            request_status: result.request?.request_status,
            created_at: result.request?.created_at,
          },
        },
        "Your join request is awaiting admin approval"
      );
    }

    if (result.requestStatus === "REJECTED") {
      return ok(
        {
          status: "REQUEST_REJECTED",
          reason:
            result.request?.rejection_reason ??
            "Your join request was declined by the academy admin.",
        },
        "Join request was declined"
      );
    }

    return ok(
      {
        status: "NOT_VERIFIED",
        canRequestJoin: true,
      },
      "Email is not registered for this meeting's verified roster"
    );
  } catch {
    return fail("Unable to verify email", 500);
  }
}

export async function DELETE() {
  const res = NextResponse.json({
    success: true,
    message: "Left VisionLoop session",
  });
  clearVisionLoopGuestCookie(res);
  return res;
}
