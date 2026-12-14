import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import { isMeetingLinkInactive } from "@/lib/visionloop";

const reviewSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  rejection_reason: z.string().optional().nullable(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string; requestId: string }> }
) {
  try {
    const { slug, requestId } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH"],
    });

    const body = await req.json();
    const parsed = reviewSchema.safeParse(body);
    if (!parsed.success) {
      return fail("Validation error", 422, parsed.error.flatten());
    }

    const existing = await prisma.visionLoopJoinRequest.findFirst({
      where: { id: requestId, tenant_id: ctx.tenant!.id, status: 1 },
      include: {
        meeting: {
          select: {
            status: true,
            is_link_expired: true,
            link_expires_at: true,
            meeting_status: true,
          },
        },
      },
    });
    if (!existing) {
      return fail("Join request not found", 404);
    }

    if (isMeetingLinkInactive(existing.meeting).inactive) {
      return fail(
        "Cannot accept or decline join requests after the meeting has ended or expired",
        400
      );
    }

    const nextStatus =
      parsed.data.action === "APPROVE" ? "APPROVED" : "REJECTED";

    const updated = await prisma.visionLoopJoinRequest.update({
      where: { id: requestId },
      data: {
        request_status: nextStatus,
        reviewed_by: ctx.user.id,
        reviewed_at: new Date(),
        rejection_reason:
          nextStatus === "REJECTED"
            ? parsed.data.rejection_reason?.trim() || "Declined by admin"
            : null,
        updated_by: ctx.user.id,
      },
    });

    return ok(
      updated,
      nextStatus === "APPROVED"
        ? "Join request approved — guest can now enter the meeting"
        : "Join request declined"
    );
  } catch (err) {
    return handleApiError(err);
  }
}
