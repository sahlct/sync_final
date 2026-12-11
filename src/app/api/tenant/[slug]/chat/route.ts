import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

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
    const categorizedParam = searchParams.get("categorized");
    const category = searchParams.get("category") ?? "";
    const search = (searchParams.get("search") ?? "").trim();

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...(categorizedParam === "true"
        ? { is_categorized: true }
        : categorizedParam === "false"
        ? { is_categorized: false }
        : {}),
      ...(category ? { category } : {}),
      ...(ctx.activePortal !== "ADMIN"
        ? {
            participants: {
              some: { user_id: ctx.user.id, status: 1 },
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" as const } },
              {
                participants: {
                  some: {
                    user: {
                      full_name: { contains: search, mode: "insensitive" as const },
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const threads = await prisma.chatThread.findMany({
      where,
      orderBy: { last_message_at: "desc" },
      include: {
        course: { select: { id: true, course_name: true } },
        batch: { select: { id: true, batch_name: true } },
        participants: {
          include: {
            user: { select: { id: true, full_name: true, email: true, avatar: true } },
          },
        },
        messages: {
          orderBy: { sent_at: "desc" },
          take: 1,
          include: { sender: { select: { id: true, full_name: true } } },
        },
      },
    });

    return ok(threads);
  } catch (err) {
    return handleApiError(err);
  }
}

const createThreadSchema = z.object({
  title: z.string().optional().nullable(),
  is_categorized: z.boolean().default(false),
  category: z.string().optional().nullable(),
  course_id: z.string().optional().nullable(),
  batch_id: z.string().optional().nullable(),
  participant_user_ids: z.array(z.string()).min(1, "Select at least one participant"),
  initial_message: z.string().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH", "STUDENT", "PARENT"],
    });

    const body = await req.json();
    const parsed = createThreadSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const uniqueParticipants = Array.from(
      new Set([ctx.user.id, ...d.participant_user_ids])
    );

    const thread = await prisma.$transaction(async (tx) => {
      const created = await tx.chatThread.create({
        data: {
          tenant_id: ctx.tenant!.id,
          title: d.title?.trim() || null,
          is_categorized: d.is_categorized,
          category: d.is_categorized ? d.category || "GENERAL" : null,
          course_id: d.course_id || null,
          batch_id: d.batch_id || null,
          last_message_at: new Date(),
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      for (const uid of uniqueParticipants) {
        await tx.chatParticipant.create({
          data: {
            tenant_id: ctx.tenant!.id,
            thread_id: created.id,
            user_id: uid,
            last_read_at: uid === ctx.user.id ? new Date() : null,
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          },
        });
      }

      if (d.initial_message?.trim()) {
        await tx.chatMessage.create({
          data: {
            tenant_id: ctx.tenant!.id,
            thread_id: created.id,
            sender_id: ctx.user.id,
            message: d.initial_message.trim(),
            sent_at: new Date(),
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          },
        });
      }

      return created;
    });

    return ok(thread, "Chat thread created", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
