import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  parseRequestWithFile,
  uploadPendingFileToCloudinary,
} from "@/lib/request-upload";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string; threadId: string }> }
) {
  try {
    const { slug, threadId } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH", "STUDENT", "PARENT"],
    });

    const thread = await prisma.chatThread.findFirst({
      where: { id: threadId, tenant_id: ctx.tenant!.id },
      include: {
        participants: {
          include: {
            user: { select: { id: true, full_name: true, avatar: true, email: true } },
          },
        },
      },
    });
    if (!thread) return fail("Chat thread not found", 404);

    const isParticipant = thread.participants.some((p) => p.user_id === ctx.user.id);
    if (!isParticipant && ctx.activePortal !== "ADMIN") {
      return fail("Not a participant of this chat", 403);
    }

    const messages = await prisma.chatMessage.findMany({
      where: { thread_id: threadId, tenant_id: ctx.tenant!.id, status: 1 },
      orderBy: { sent_at: "asc" },
      include: {
        sender: { select: { id: true, full_name: true, avatar: true } },
      },
    });

    if (isParticipant) {
      await prisma.chatParticipant.updateMany({
        where: { thread_id: threadId, user_id: ctx.user.id },
        data: { last_read_at: new Date() },
      });
    }

    return ok({ thread, messages });
  } catch (err) {
    return handleApiError(err);
  }
}

const sendMessageSchema = z.object({
  message: z.string().optional().default(""),
  attachment_url: z.string().optional().nullable(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string; threadId: string }> }
) {
  try {
    const { slug, threadId } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH", "STUDENT", "PARENT"],
    });

    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = sendMessageSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const textMessage = parsed.data.message.trim();
    if (!textMessage && !pendingFile && !parsed.data.attachment_url) {
      return fail("Message or attachment cannot be empty", 422);
    }

    const thread = await prisma.chatThread.findFirst({
      where: { id: threadId, tenant_id: ctx.tenant!.id },
      include: { participants: true },
    });
    if (!thread) return fail("Chat thread not found", 404);

    const isParticipant = thread.participants.some((p) => p.user_id === ctx.user.id);
    if (!isParticipant && ctx.activePortal !== "ADMIN") {
      return fail("Not authorized to send messages in this thread", 403);
    }

    const uploadedAttachment = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "chat",
        })
      : undefined;

    const msg = await prisma.$transaction(async (tx) => {
      if (!isParticipant) {
        await tx.chatParticipant.create({
          data: {
            tenant_id: ctx.tenant!.id,
            thread_id: threadId,
            user_id: ctx.user.id,
            last_read_at: new Date(),
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          },
        });
      }

      const m = await tx.chatMessage.create({
        data: {
          tenant_id: ctx.tenant!.id,
          thread_id: threadId,
          sender_id: ctx.user.id,
          message: textMessage || (uploadedAttachment ? "Shared an attachment" : ""),
          attachment_url: uploadedAttachment ?? (parsed.data.attachment_url || null),
          sent_at: new Date(),
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
        include: {
          sender: { select: { id: true, full_name: true, avatar: true } },
        },
      });

      await tx.chatThread.update({
        where: { id: threadId },
        data: { last_message_at: new Date(), updated_by: ctx.user.id },
      });

      return m;
    });

    return ok(msg, "Message sent", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
