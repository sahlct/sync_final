import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const updateScheduleSchema = z.object({
  syllabus_id: z.string().optional().nullable(),
  coach_id: z.string().optional().nullable(),
  venue_id: z.string().optional().nullable(),
  title: z.string().min(2).optional(),
  schedule_date: z.string().optional(),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  duration: z.coerce.number().int().min(5).optional(),
  session_status: z.enum(["PENDING", "COMPLETED", "CANCELLED"]).optional(),
  notes: z.string().optional().nullable(),
});

export async function PUT(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH"],
      requiredPermission: ["admin.schedules.edit", "coach.schedules.edit"],
    });
    const body = await req.json();
    const parsed = updateScheduleSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const existing = await prisma.classSchedule.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Schedule not found", 404);

    const d = parsed.data;
    const updated = await prisma.classSchedule.update({
      where: { id },
      data: {
        ...(d.syllabus_id !== undefined ? { syllabus_id: d.syllabus_id || null } : {}),
        ...(d.coach_id !== undefined ? { coach_id: d.coach_id || null } : {}),
        ...(d.venue_id !== undefined ? { venue_id: d.venue_id || null } : {}),
        ...(d.title ? { title: d.title.trim() } : {}),
        ...(d.schedule_date ? { schedule_date: new Date(d.schedule_date) } : {}),
        ...(d.start_time ? { start_time: d.start_time } : {}),
        ...(d.end_time ? { end_time: d.end_time } : {}),
        ...(d.duration !== undefined ? { duration: d.duration } : {}),
        ...(d.session_status
          ? {
              session_status: d.session_status,
              completed_at:
                d.session_status === "COMPLETED" ? new Date() : null,
            }
          : {}),
        ...(d.notes !== undefined ? { notes: d.notes } : {}),
        updated_by: ctx.user.id,
      },
    });

    return ok(updated, "Class schedule updated");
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
      requiredPermission: "admin.schedules.delete",
    });
    const existing = await prisma.classSchedule.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Schedule not found", 404);

    await prisma.classSchedule.delete({ where: { id } });
    return ok({ id }, "Schedule deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
