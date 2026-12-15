import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { getVisionLoopGuestFromRequest } from "@/lib/auth";
import { resolveAuthContext } from "@/lib/rbac";
import {
  isMeetingLinkInactive,
  verifyMeetingParticipantByEmail,
} from "@/lib/visionloop";

function buildIceServers() {
  const servers: Array<{
    urls: string | string[];
    username?: string;
    credential?: string;
  }> = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
  ];

  const turnUrls = process.env.TURN_URLS || process.env.NEXT_PUBLIC_TURN_URLS;
  if (turnUrls) {
    const urls = turnUrls
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      servers.push({
        urls,
        ...(process.env.TURN_USERNAME
          ? { username: process.env.TURN_USERNAME }
          : {}),
        ...(process.env.TURN_CREDENTIAL
          ? { credential: process.env.TURN_CREDENTIAL }
          : {}),
      });
    }
  }

  return servers;
}

async function authorizeSignalCaller(req: Request, meetingId: string, allowEnded = false) {
  const meeting = await prisma.visionLoopMeeting.findUnique({
    where: { id: meetingId },
    include: {
      batch: {
        include: {
          batch_coaches: { select: { coach_id: true } },
          enrollments: { where: { status: 1 }, select: { student_id: true } },
        },
      },
    },
  });

  if (!meeting) {
    return { ok: false as const, response: fail("Meeting not found", 404) };
  }

  const linkState = isMeetingLinkInactive(meeting);

  const ctx = await resolveAuthContext(req);
  if (ctx) {
    if (ctx.tenant?.id !== meeting.tenant_id && !ctx.user.is_superadmin) {
      return { ok: false as const, response: fail("Cross-tenant access denied", 403) };
    }

    if (!allowEnded && linkState.inactive) {
      return {
        ok: false as const,
        response: fail(linkState.reason ?? "This meeting link has expired", 410),
      };
    }

    if (ctx.activePortal === "PARENT") {
      if (!meeting.allow_parents) {
        return { ok: false as const, response: fail("Parents are not allowed", 403) };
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
          return {
            ok: false as const,
            response: fail("Child is not enrolled in this batch", 403),
          };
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
        return {
          ok: false as const,
          response: fail("Not enrolled in this meeting batch", 403),
        };
      }
    } else if (
      ctx.activePortal === "COACH" &&
      meeting.batch &&
      ctx.profileIds.coachId
    ) {
      const assigned = meeting.batch.batch_coaches.some(
        (bc) => bc.coach_id === ctx.profileIds.coachId
      );
      if (!assigned && meeting.host_user_id !== ctx.user.id) {
        return {
          ok: false as const,
          response: fail("Not assigned to this meeting batch", 403),
        };
      }
    }

    return {
      ok: true as const,
      meeting,
      displayName: ctx.user.full_name,
      roleLabel: ctx.activePortal === "ADMIN" ? "Admin" : ctx.activeRole.name,
      userId: ctx.user.id,
      email: ctx.user.email,
      phone: ctx.user.phone ?? null,
      participantType: "INTERNAL" as const,
    };
  }

  const guest = await getVisionLoopGuestFromRequest(req);
  if (!guest || guest.meetingId !== meeting.id) {
    return {
      ok: false as const,
      response: fail("Authentication required to join VisionLoop signaling", 401),
    };
  }

  if (!allowEnded && linkState.inactive) {
    return {
      ok: false as const,
      response: fail(linkState.reason ?? "This meeting link has expired", 410),
    };
  }

  const recheck = await verifyMeetingParticipantByEmail(meeting, guest.email);
  if (!recheck.verified) {
    return {
      ok: false as const,
      response: fail("Your meeting access is no longer active", 403),
    };
  }

  return {
    ok: true as const,
    meeting,
    displayName: recheck.displayName,
    roleLabel: recheck.roleLabel,
    userId: recheck.userId,
    email: recheck.email,
    phone: recheck.phone,
    participantType: recheck.participantType,
  };
}

const signalBodySchema = z.object({
  meetingId: z.string().min(1),
  peerKey: z.string().min(4).max(80),
  leaving: z.boolean().optional(),
  audioOn: z.boolean().optional().default(true),
  videoOn: z.boolean().optional().default(true),
  screenOn: z.boolean().optional().default(false),
  chatMessage: z.string().max(1000).optional(),
  afterMessageAt: z.string().optional(),
  needIceServers: z.boolean().optional().default(true),
  outgoingSignals: z
    .array(
      z.object({
        toPeer: z.string().min(1),
        kind: z.enum(["OFFER", "ANSWER", "ICE"]),
        payload: z.unknown(),
      })
    )
    .optional()
    .default([]),
  ackSignalIds: z.array(z.string()).optional().default([]),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = signalBodySchema.safeParse(body);
    if (!parsed.success) {
      return fail("Invalid signaling payload", 422, parsed.error.flatten());
    }

    const {
      meetingId,
      peerKey,
      leaving,
      audioOn,
      videoOn,
      screenOn,
      chatMessage,
      afterMessageAt,
      needIceServers,
      outgoingSignals,
      ackSignalIds,
    } = parsed.data;

    const auth = await authorizeSignalCaller(req, meetingId, Boolean(leaving));
    if (!auth.ok) return auth.response;

    const now = new Date();

    if (leaving) {
      await Promise.all([
        prisma.visionLoopParticipantLog.updateMany({
          where: { meeting_id: meetingId, peer_key: peerKey },
          data: { left_at: now, last_active_at: now },
        }),
        prisma.visionLoopPeer.deleteMany({
          where: { meeting_id: meetingId, peer_key: peerKey },
        }),
        prisma.visionLoopSignal.deleteMany({
          where: {
            meeting_id: meetingId,
            OR: [{ from_peer: peerKey }, { to_peer: peerKey }],
          },
        }),
      ]);
      return ok({ left: true });
    }

    const activeCutoff = new Date(now.getTime() - 18_000);
    const stalePeerCutoff = new Date(now.getTime() - 30_000);
    const staleSignalCutoff = new Date(now.getTime() - 120_000);

    await Promise.all([
      prisma.visionLoopPeer.upsert({
        where: {
          meeting_id_peer_key: {
            meeting_id: meetingId,
            peer_key: peerKey,
          },
        },
        update: {
          display_name: auth.displayName,
          role_label: auth.roleLabel,
          audio_on: audioOn,
          video_on: videoOn,
          screen_on: screenOn,
          last_seen_at: now,
        },
        create: {
          meeting_id: meetingId,
          peer_key: peerKey,
          display_name: auth.displayName,
          role_label: auth.roleLabel,
          audio_on: audioOn,
          video_on: videoOn,
          screen_on: screenOn,
          last_seen_at: now,
        },
      }),
      prisma.visionLoopParticipantLog.upsert({
        where: { peer_key: peerKey },
        update: {
          last_active_at: now,
          left_at: null,
          display_name: auth.displayName,
          role_label: auth.roleLabel,
        },
        create: {
          meeting_id: meetingId,
          tenant_id: auth.meeting.tenant_id,
          peer_key: peerKey,
          user_id: auth.userId,
          email: auth.email,
          phone: auth.phone,
          display_name: auth.displayName,
          role_label: auth.roleLabel,
          participant_type: auth.participantType,
          joined_at: now,
          last_active_at: now,
        },
      }),
      !auth.meeting.actual_started_at
        ? prisma.visionLoopMeeting.update({
            where: { id: meetingId },
            data: { actual_started_at: now },
          })
        : Promise.resolve(null),
    ]);

    if (chatMessage && chatMessage.trim()) {
      await prisma.visionLoopMessage.create({
        data: {
          meeting_id: meetingId,
          sender_peer: peerKey,
          sender_name: auth.displayName,
          sender_role: auth.roleLabel,
          message: chatMessage.trim(),
        },
      });
    }

    if (ackSignalIds.length > 0) {
      await prisma.visionLoopSignal.deleteMany({
        where: {
          id: { in: ackSignalIds },
          meeting_id: meetingId,
          to_peer: peerKey,
        },
      });
    }

    if (outgoingSignals.length > 0) {
      await prisma.visionLoopSignal.createMany({
        data: outgoingSignals.map((s) => ({
          meeting_id: meetingId,
          from_peer: peerKey,
          to_peer: s.toPeer,
          kind: s.kind,
          payload: s.payload as Prisma.InputJsonValue,
        })),
      });
    }

    await Promise.all([
      prisma.visionLoopPeer.deleteMany({
        where: {
          meeting_id: meetingId,
          last_seen_at: { lt: stalePeerCutoff },
        },
      }),
      prisma.visionLoopSignal.deleteMany({
        where: {
          meeting_id: meetingId,
          created_at: { lt: staleSignalCutoff },
        },
      }),
    ]);

    const afterDate = afterMessageAt ? new Date(afterMessageAt) : null;
    const useDeltaMessages = Boolean(afterDate && !Number.isNaN(afterDate.getTime()));

    const [peers, signals, messages] = await Promise.all([
      prisma.visionLoopPeer.findMany({
        where: {
          meeting_id: meetingId,
          peer_key: { not: peerKey },
          last_seen_at: { gte: activeCutoff },
        },
        orderBy: { created_at: "asc" },
        select: {
          peer_key: true,
          display_name: true,
          role_label: true,
          audio_on: true,
          video_on: true,
          screen_on: true,
        },
      }),
      prisma.visionLoopSignal.findMany({
        where: {
          meeting_id: meetingId,
          to_peer: peerKey,
        },
        orderBy: { created_at: "asc" },
        select: {
          id: true,
          from_peer: true,
          kind: true,
          payload: true,
        },
      }),
      prisma.visionLoopMessage.findMany({
        where: {
          meeting_id: meetingId,
          ...(useDeltaMessages ? { created_at: { gt: afterDate! } } : {}),
        },
        orderBy: { created_at: "asc" },
        take: 100,
        select: {
          id: true,
          sender_peer: true,
          sender_name: true,
          sender_role: true,
          message: true,
          created_at: true,
        },
      }),
    ]);

    return ok({
      peers,
      signals,
      messages,
      messagesMode: useDeltaMessages ? "delta" : "full",
      ...(needIceServers ? { iceServers: buildIceServers() } : {}),
    });
  } catch {
    return fail("Signaling exchange error", 500);
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const meetingId = searchParams.get("meetingId") ?? "";
    const peerKey = searchParams.get("peerKey") ?? "";
    if (!meetingId || !peerKey) {
      return fail("meetingId and peerKey are required", 400);
    }
    const auth = await authorizeSignalCaller(req, meetingId, true);
    if (!auth.ok) return auth.response;

    const now = new Date();
    await Promise.all([
      prisma.visionLoopParticipantLog.updateMany({
        where: { meeting_id: meetingId, peer_key: peerKey },
        data: { left_at: now, last_active_at: now },
      }),
      prisma.visionLoopPeer.deleteMany({
        where: { meeting_id: meetingId, peer_key: peerKey },
      }),
      prisma.visionLoopSignal.deleteMany({
        where: {
          meeting_id: meetingId,
          OR: [{ from_peer: peerKey }, { to_peer: peerKey }],
        },
      }),
    ]);

    return ok({ left: true });
  } catch {
    return fail("Unable to clean up peer", 500);
  }
}
