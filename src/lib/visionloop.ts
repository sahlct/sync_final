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
      participantType: "INTERNAL" | "GUEST";
      userId: string | null;
      phone: string | null;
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
    select: { id: true, full_name: true, phone: true },
  });
  if (adminOrHost) {
    return {
      verified: true,
      displayName: adminOrHost.full_name,
      roleLabel: adminOrHost.id === meeting.host_user_id ? "Host" : "Admin",
      email,
      participantType: "INTERNAL",
      userId: adminOrHost.id,
      phone: adminOrHost.phone ?? null,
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
    select: { std_name: true, user_id: true, contact_no: true },
  });
  if (student) {
    return {
      verified: true,
      displayName: student.std_name,
      roleLabel: "Student",
      email,
      participantType: "INTERNAL",
      userId: student.user_id,
      phone: student.contact_no ?? null,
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
    select: { coach_name: true, user_id: true, contact_no: true },
  });
  if (coach) {
    return {
      verified: true,
      displayName: coach.coach_name,
      roleLabel: "Coach",
      email,
      participantType: "INTERNAL",
      userId: coach.user_id,
      phone: coach.contact_no ?? null,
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
      select: { name: true, user_id: true, contact_no: true },
    });
    if (parent) {
      return {
        verified: true,
        displayName: parent.name,
        roleLabel: "Parent",
        email,
        participantType: "INTERNAL",
        userId: parent.user_id,
        phone: parent.contact_no ?? null,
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
        roleLabel: "Guest",
        email,
        participantType: "GUEST",
        userId: null,
        phone: joinReq.requester_phone ?? null,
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

export interface VisionLoopParticipantLogInput {
  peer_key: string;
  user_id: string | null;
  email: string | null;
  phone: string | null;
  display_name: string;
  role_label: string;
  participant_type: string;
  joined_at: Date;
  last_active_at: Date;
  left_at: Date | null;
}

export interface AggregatedParticipantSummary {
  key: string;
  user_id: string | null;
  email: string | null;
  phone: string | null;
  display_name: string;
  role_label: string;
  participant_type: "INTERNAL" | "GUEST";
  joined_at: Date;
  left_at: Date;
  duration_seconds: number;
  sessions_count: number;
}

export function summarizeVisionLoopHistory(
  meeting: {
    actual_started_at: Date | null;
    actual_ended_at: Date | null;
    scheduled_start: Date | null;
    scheduled_end: Date | null;
    link_expires_at: Date | null;
    is_link_expired: boolean;
    meeting_status: string;
    updated_at: Date;
  },
  logs: VisionLoopParticipantLogInput[],
  joinRequests: Array<{ request_status: string }>
) {
  const effectiveMeetingEnd =
    meeting.actual_ended_at ??
    (meeting.meeting_status === "ENDED" ||
    meeting.meeting_status === "CANCELLED"
      ? meeting.updated_at
      : meeting.link_expires_at && meeting.link_expires_at.getTime() <= Date.now()
        ? meeting.link_expires_at
        : meeting.is_link_expired
          ? meeting.updated_at
          : null);

  const grouped = new Map<string, AggregatedParticipantSummary>();

  for (const log of logs) {
    const rawEnd = log.left_at ?? log.last_active_at;
    const clampedEnd =
      effectiveMeetingEnd && rawEnd.getTime() > effectiveMeetingEnd.getTime() + 60_000
        ? effectiveMeetingEnd
        : rawEnd;
    const sessionSec = Math.max(
      0,
      Math.round((clampedEnd.getTime() - log.joined_at.getTime()) / 1000)
    );

    const normalizedEmail = log.email?.trim().toLowerCase() || null;
    const personKey = log.user_id
      ? `u:${log.user_id}`
      : normalizedEmail
        ? `e:${normalizedEmail}`
        : `p:${log.display_name.trim().toLowerCase()}:${log.role_label.trim().toLowerCase()}`;

    const participantType: "INTERNAL" | "GUEST" =
      log.participant_type === "GUEST" ? "GUEST" : "INTERNAL";

    const existing = grouped.get(personKey);
    if (!existing) {
      grouped.set(personKey, {
        key: personKey,
        user_id: log.user_id,
        email: normalizedEmail,
        phone: log.phone,
        display_name: log.display_name,
        role_label: log.role_label,
        participant_type: participantType,
        joined_at: log.joined_at,
        left_at: clampedEnd,
        duration_seconds: sessionSec,
        sessions_count: 1,
      });
    } else {
      if (log.joined_at.getTime() < existing.joined_at.getTime()) {
        existing.joined_at = log.joined_at;
      }
      if (clampedEnd.getTime() > existing.left_at.getTime()) {
        existing.left_at = clampedEnd;
      }
      existing.duration_seconds += sessionSec;
      existing.sessions_count += 1;
      if (!existing.phone && log.phone) existing.phone = log.phone;
      if (!existing.email && normalizedEmail) existing.email = normalizedEmail;
      if (participantType === "INTERNAL") {
        existing.participant_type = "INTERNAL";
      }
    }
  }

  const participants = Array.from(grouped.values()).sort(
    (a, b) => a.joined_at.getTime() - b.joined_at.getTime()
  );

  const earliestJoin =
    participants.length > 0 ? participants[0].joined_at : null;
  const latestLeave = participants.reduce<Date | null>(
    (acc, p) => (!acc || p.left_at.getTime() > acc.getTime() ? p.left_at : acc),
    null
  );

  const startedAt = meeting.actual_started_at ?? earliestJoin ?? meeting.scheduled_start;
  const endedAt =
    meeting.actual_ended_at ?? latestLeave ?? effectiveMeetingEnd ?? meeting.scheduled_end;

  let durationSeconds = 0;
  if (meeting.actual_started_at || participants.length > 0) {
    const boundStart = meeting.actual_started_at ?? earliestJoin;
    const boundEnd =
      meeting.actual_ended_at && latestLeave && meeting.actual_ended_at.getTime() < latestLeave.getTime()
        ? meeting.actual_ended_at
        : latestLeave ?? meeting.actual_ended_at ?? effectiveMeetingEnd;
    if (boundStart && boundEnd) {
      durationSeconds = Math.max(
        0,
        Math.round((boundEnd.getTime() - boundStart.getTime()) / 1000)
      );
    }
  }

  const outsideUsersCount = participants.filter(
    (p) => p.participant_type === "GUEST"
  ).length;
  const internalUsersCount = participants.length - outsideUsersCount;

  return {
    started_at: startedAt,
    ended_at: endedAt,
    duration_seconds: durationSeconds,
    joined_users_count: participants.length,
    internal_users_count: internalUsersCount,
    outside_users_count: outsideUsersCount,
    requested_count: joinRequests.length,
    accepted_count: joinRequests.filter((r) => r.request_status === "APPROVED").length,
    rejected_count: joinRequests.filter((r) => r.request_status === "REJECTED").length,
    pending_count: joinRequests.filter((r) => r.request_status === "PENDING").length,
    participants,
  };
}
