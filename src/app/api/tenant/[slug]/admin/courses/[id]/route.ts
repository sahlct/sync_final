import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  parseRequestWithFile,
  uploadPendingFileToCloudinary,
} from "@/lib/request-upload";

const updateCourseSchema = z.object({
  course_name: z.string().min(2).optional(),
  category: z.string().min(1).optional(),
  image: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  price: z.coerce.number().min(0).optional(),
  status: z.coerce.number().int().min(0).max(1).optional(),
});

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

    const course = await prisma.course.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
      include: {
        syllabi: {
          orderBy: [{ order_index: "asc" }, { created_at: "asc" }],
        },
        batches: {
          where: { status: 1 },
          include: {
            venue: { select: { id: true, venue_name: true } },
            _count: { select: { enrollments: true } },
          },
        },
      },
    });

    if (!course) return fail("Course not found", 404);
    return ok(course);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.courses.edit",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = updateCourseSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const existing = await prisma.course.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Course not found", 404);

    const uploadedImage = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "courses",
        })
      : undefined;

    const updated = await prisma.course.update({
      where: { id },
      data: {
        ...parsed.data,
        ...(uploadedImage !== undefined
          ? { image: uploadedImage }
          : parsed.data.image !== undefined
            ? { image: parsed.data.image || null }
            : {}),
        updated_by: ctx.user.id,
      },
    });
    return ok(updated, "Course updated successfully");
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
      requiredPermission: "admin.courses.delete",
    });
    const existing = await prisma.course.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Course not found", 404);

    await prisma.course.delete({ where: { id } });
    return ok({ id }, "Course deleted successfully");
  } catch (err) {
    return handleApiError(err);
  }
}
