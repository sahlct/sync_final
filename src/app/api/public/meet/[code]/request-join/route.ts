import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import {
  setVisionLoopGuestCookie,
  signVisionLoopGuestToken,
} from "@/lib/auth";
import {
  isMeetingLinkInactive,
  verifyMeetingParticipantByEmail,
} from "@/lib/visionloop";

const joinRequestSchema = z.object({
  email: z.string().email("Valid email address is required"),
  full_name: z.string().min(2, "Full name is required"),
  phone: z.string().optional().nullable(),
  note: z.string().max(500).optional().nullable(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const { searchParams } = new URL(req.url);
    const email = searchParams.get("email")?.trim().toLowerCase() ?? "";
    if (!email) {
      return fail("Email query parameter is required", 400);
    }

    const meeting = await prisma.visionLoopMeeting.findFirst({
      where: {
        OR: [{ short_code: code }, { room_code: code }],
      },
      include: { tenant: { select: { status: true } } },
    });

    if (!meeting || meeting.tenant.status !== 1) {
      return fail("VisionLoop meeting not found", 404);
    }

    const linkState = isMeetingLinkInactive(meeting);
    if (linkState.inactive) {
      return ok({
        status: "EXPIRED",
        reason: linkState.reason,
      });
    }

    const check = await verifyMeetingParticipantByEmail(meeting, email);
    if (check.verified) {
      const token = await signVisionLoopGuestToken({
        meetingId: meeting.id,
        tenantId: meeting.tenant_id,
        roomCode: meeting.room_code,
        shortCode: meeting.short_code,
        email: check.email,
        displayName: check.displayName,
        roleLabel: check.roleLabel,
      });
      const res = ok(
        {
          status: "VERIFIED",
          participant: {
            displayName: check.displayName,
            roleLabel: check.roleLabel,
            email: check.email,
          },
        },
        "Access granted — entering VisionLoop meeting"
      );
      setVisionLoopGuestCookie(res, token);
      return res;
    }

    if (check.requestStatus === "PENDING") {
      return ok({ status: "REQUEST_PENDING" });
    }
    if (check.requestStatus === "REJECTED") {
      return ok({
        status: "REQUEST_REJECTED",
        reason:
          check.request?.rejection_reason ??
          "Your join request was declined by the academy admin.",
      });
    }

    return ok({ status: "NOT_FOUND" });
  } catch {
    return fail("Unable to check join request status", 500);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = await req.json();
    const parsed = joinRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(
        parsed.error.issues[0]?.message ?? "Validation error",
        422,
        parsed.error.flatten()
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const fullName = parsed.data.full_name.trim();

    const meeting = await prisma.visionLoopMeeting.findFirst({
      where: {
        OR: [{ short_code: code }, { room_code: code }],
      },
      include: { tenant: { select: { status: true } } },
    });

    if (!meeting || meeting.tenant.status !== 1) {
      return fail("VisionLoop meeting not found", 404);
    }

    const linkState = isMeetingLinkInactive(meeting);
    if (linkState.inactive) {
      return fail(linkState.reason ?? "This meeting link has expired", 410);
    }

    // Check if email already has direct access or prior approval
    const check = await verifyMeetingParticipantByEmail(meeting, email);
    if (check.verified) {
      const token = await signVisionLoopGuestToken({
        meetingId: meeting.id,
        tenantId: meeting.tenant_id,
        roomCode: meeting.room_code,
        shortCode: meeting.short_code,
        email: check.email,
        displayName: check.displayName,
        roleLabel: check.roleLabel,
      });
      const res = ok(
        {
          status: "VERIFIED",
          participant: {
            displayName: check.displayName,
            roleLabel: check.roleLabel,
            email: check.email,
          },
        },
        "Email verified — entering VisionLoop meeting"
      );
      setVisionLoopGuestCookie(res, token);
      return res;
    }

    if (check.requestStatus === "REJECTED") {
      return fail(
        check.request?.rejection_reason ??
          "Your previous join request was declined by the admin.",
        403
      );
    }

    const requestRow = await prisma.visionLoopJoinRequest.upsert({
      where: {
        meeting_id_requester_email: {
          meeting_id: meeting.id,
          requester_email: email,
        },
      },
      update: {
        requester_name: fullName,
        requester_phone: parsed.data.phone?.trim() || null,
        request_note: parsed.data.note?.trim() || null,
        request_status: "PENDING",
        status: 1,
      },
      create: {
        tenant_id: meeting.tenant_id,
        meeting_id: meeting.id,
        requester_name: fullName,
        requester_email: email,
        requester_phone: parsed.data.phone?.trim() || null,
        request_note: parsed.data.note?.trim() || null,
        request_status: "PENDING",
        status: 1,
      },
    });

    return ok(
      {
        status: "REQUEST_PENDING",
        request: requestRow,
      },
      "Join request sent to the academy admin for approval",
      undefined,
      201
    );
  } catch {
    return fail("Unable to submit join request", 500);
  }
}
