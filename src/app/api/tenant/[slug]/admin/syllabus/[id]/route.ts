import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const updateSyllabusSchema = z.object({
  course_id: z.string().optional(),
  title: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  order_index: z.coerce.number().int().min(1).optional(),
  duration_minutes: z.coerce.number().int().min(5).optional(),
  objectives: z.string().optional().nullable(),
  materials: z.string().optional().nullable(),
  status: z.coerce.number().int().min(0).max(1).optional(),
});

export async function PUT(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.syllabus.edit",
    });
    const body = await req.json();
    const parsed = updateSyllabusSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const existing = await prisma.syllabus.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Syllabus item not found", 404);

    const updated = await prisma.syllabus.update({
      where: { id },
      data: { ...parsed.data, updated_by: ctx.user.id },
    });
    return ok(updated, "Syllabus updated");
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
      requiredPermission: "admin.syllabus.delete",
    });
    const existing = await prisma.syllabus.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Syllabus item not found", 404);

    await prisma.syllabus.delete({ where: { id } });
    return ok({ id }, "Syllabus unit deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
