import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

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

    const meeting = await prisma.visionLoopMeeting.findFirst({
      where: {
        tenant_id: ctx.tenant!.id,
        OR: [{ id }, { room_code: id }],
      },
      include: {
        batch: {
          include: {
            course: { select: { id: true, course_name: true } },
            batch_coaches: {
              include: { coach: { select: { id: true, coach_name: true, user_id: true } } },
            },
            enrollments: {
              where: { status: 1 },
              include: {
                student: { select: { id: true, std_name: true, user_id: true } },
              },
            },
          },
        },
        host_user: { select: { id: true, full_name: true, email: true } },
      },
    });

    if (!meeting) return fail("Meeting not found", 404);

    // Enforce participant authorization
    if (ctx.activePortal === "PARENT") {
      if (!meeting.allow_parents) {
        return fail("Parents are not allowed to join this meeting", 403);
      }
      if (ctx.profileIds.parentId) {
        const links = await prisma.parentStudent.findMany({
          where: { parent_id: ctx.profileIds.parentId, status: 1 },
          select: { student_id: true },
        });
        const childIds = new Set(links.map((l) => l.student_id));
        const hasChildInBatch = meeting.batch.enrollments.some((e) =>
          childIds.has(e.student_id)
        );
        if (!hasChildInBatch) {
          return fail("Your connected children are not enrolled in this meeting's batch", 403);
        }
      }
    } else if (ctx.activePortal === "STUDENT" && ctx.profileIds.studentId) {
      const enrolled = meeting.batch.enrollments.some(
        (e) => e.student_id === ctx.profileIds.studentId
      );
      if (!enrolled) {
        return fail("You are not enrolled in this meeting's batch", 403);
      }
    } else if (ctx.activePortal === "COACH" && ctx.profileIds.coachId) {
      const coachesBatch = meeting.batch.batch_coaches.some(
        (bc) => bc.coach_id === ctx.profileIds.coachId
      );
      if (!coachesBatch && meeting.host_user_id !== ctx.user.id) {
        return fail("You are not assigned to this batch", 403);
      }
    }

    return ok(meeting);
  } catch (err) {
    return handleApiError(err);
  }
}

const patchMeetingSchema = z.object({
  title: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  scheduled_start: z.string().optional(),
  scheduled_end: z.string().optional().nullable(),
  allow_parents: z.boolean().optional(),
  meeting_status: z.enum(["SCHEDULED", "LIVE", "ENDED", "CANCELLED"]).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH"],
    });
    const body = await req.json();
    const parsed = patchMeetingSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const existing = await prisma.visionLoopMeeting.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Meeting not found", 404);

    const d = parsed.data;
    const updated = await prisma.visionLoopMeeting.update({
      where: { id },
      data: {
        ...(d.title ? { title: d.title.trim() } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.scheduled_start
          ? { scheduled_start: new Date(d.scheduled_start) }
          : {}),
        ...(d.scheduled_end !== undefined
          ? { scheduled_end: d.scheduled_end ? new Date(d.scheduled_end) : null }
          : {}),
        ...(d.allow_parents !== undefined ? { allow_parents: d.allow_parents } : {}),
        ...(d.meeting_status ? { meeting_status: d.meeting_status } : {}),
        updated_by: ctx.user.id,
      },
    });
    return ok(updated, "Meeting updated");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.visionloop.delete",
    });
    const existing = await prisma.visionLoopMeeting.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Meeting not found", 404);

    await prisma.visionLoopMeeting.delete({ where: { id } });
    return ok({ id }, "Meeting deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
