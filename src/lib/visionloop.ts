import crypto from "crypto";
import type { VisionLoopJoinRequest } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const SHORT_CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

function randomChars(length: number): string {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += SHORT_CODE_ALPHABET[bytes[i] % SHORT_CODE_ALPHABET.length];
  }
  return out;
}

/**
 * Generates a readable Google-Meet-style short link code (`xxx-xxxx`).
 */
export async function createUniqueShortMeetCode(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = `${randomChars(3)}-${randomChars(4)}`;
    const existing = await prisma.visionLoopMeeting.findUnique({
      where: { short_code: code },
      select: { id: true },
    });
    if (!existing) return code;
  }
  return `${randomChars(3)}-${randomChars(6)}`;
}

export function isMeetingLinkInactive(meeting: {
  status: number;
  is_link_expired: boolean;
  link_expires_at: Date | string | null;
  meeting_status: string;
}): { inactive: boolean; reason: string | null } {
  if (meeting.status !== 1) {
    return { inactive: true, reason: "This VisionLoop session is inactive." };
  }
  if (meeting.is_link_expired) {
    return {
      inactive: true,
      reason: "This meeting link was expired by the academy admin.",
    };
  }
  if (meeting.link_expires_at) {
    const expDate =
      typeof meeting.link_expires_at === "string"
        ? new Date(meeting.link_expires_at)
        : meeting.link_expires_at;
    if (!Number.isNaN(expDate.getTime()) && Date.now() > expDate.getTime()) {
      return { inactive: true, reason: "This meeting link has expired." };
    }
  }
  if (meeting.meeting_status === "ENDED") {
    return { inactive: true, reason: "This meeting has already ended." };
  }
  if (meeting.meeting_status === "CANCELLED") {
    return { inactive: true, reason: "This meeting has been cancelled." };
  }
  return { inactive: false, reason: null };
}

export type EmailVerificationResult =
  | {
      verified: true;
      displayName: string;
      roleLabel: string;
      email: string;
    }
  | {
      verified: false;
      requestStatus: "PENDING" | "REJECTED" | null;
      request: VisionLoopJoinRequest | null;
    };

/**
 * Verifies whether an email belongs to an authorized participant for a meeting
 * (enrolled batch student, assigned coach, admin/host, allowed parent, or admin-approved guest).
 */
export async function verifyMeetingParticipantByEmail(
  meeting: {
    id: string;
    tenant_id: string;
    batch_id: string | null;
    host_user_id: string;
    allow_parents: boolean;
  },
  rawEmail: string
): Promise<EmailVerificationResult> {
  const email = rawEmail.trim().toLowerCase();

  // 1. Check host or active ADMIN user in this tenant
  const adminOrHost = await prisma.user.findFirst({
    where: {
      tenant_id: meeting.tenant_id,
      email,
      status: 1,
      OR: [
        { id: meeting.host_user_id },
        {
          user_roles: {
            some: {
              status: 1,
              role: { status: 1, portal_type: "ADMIN" },
            },
          },
        },
      ],
    },
    select: { id: true, full_name: true },
  });
  if (adminOrHost) {
    return {
      verified: true,
      displayName: adminOrHost.full_name,
      roleLabel: adminOrHost.id === meeting.host_user_id ? "Host" : "Admin",
      email,
    };
  }

  // 2. Check enrolled student in meeting batch (or any active tenant student if no batch restriction)
  const student = await prisma.student.findFirst({
    where: {
      tenant_id: meeting.tenant_id,
      email,
      status: 1,
      ...(meeting.batch_id
        ? {
            enrollments: {
              some: { batch_id: meeting.batch_id, status: 1 },
            },
          }
        : {}),
    },
    select: { std_name: true },
  });
  if (student) {
    return {
      verified: true,
      displayName: student.std_name,
      roleLabel: "Student",
      email,
    };
  }

  // 3. Check assigned batch coach (or any active tenant coach if no batch restriction)
  const coach = await prisma.coach.findFirst({
    where: {
      tenant_id: meeting.tenant_id,
      email,
      status: 1,
      ...(meeting.batch_id
        ? {
            batch_coaches: {
              some: { batch_id: meeting.batch_id, status: 1 },
            },
          }
        : {}),
    },
    select: { coach_name: true },
  });
  if (coach) {
    return {
      verified: true,
      displayName: coach.coach_name,
      roleLabel: "Coach",
      email,
    };
  }

  // 4. Check parent linked to enrolled student if allow_parents is enabled
  if (meeting.allow_parents) {
    const parent = await prisma.parent.findFirst({
      where: {
        tenant_id: meeting.tenant_id,
        email,
        status: 1,
        ...(meeting.batch_id
          ? {
              children_links: {
                some: {
                  status: 1,
                  student: {
                    status: 1,
                    enrollments: {
                      some: { batch_id: meeting.batch_id, status: 1 },
                    },
                  },
                },
              },
            }
          : {}),
      },
      select: { name: true },
    });
    if (parent) {
      return {
        verified: true,
        displayName: parent.name,
        roleLabel: "Parent",
        email,
      };
    }
  }

  // 5. Check prior guest join request approval
  const joinReq = await prisma.visionLoopJoinRequest.findUnique({
    where: {
      meeting_id_requester_email: {
        meeting_id: meeting.id,
        requester_email: email,
      },
    },
  });

  if (joinReq && joinReq.status === 1) {
    if (joinReq.request_status === "APPROVED") {
      return {
        verified: true,
        displayName: joinReq.requester_name,
        roleLabel: "Approved Guest",
        email,
      };
    }
    if (
      joinReq.request_status === "PENDING" ||
      joinReq.request_status === "REJECTED"
    ) {
      return {
        verified: false,
        requestStatus: joinReq.request_status,
        request: joinReq,
      };
    }
  }

  return { verified: false, requestStatus: null, request: null };
}
