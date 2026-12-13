import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  parseRequestWithFile,
  uploadPendingFileToCloudinary,
} from "@/lib/request-upload";

const updateVenueSchema = z.object({
  venue_name: z.string().min(2).optional(),
  venue_type: z.string().min(1).optional(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().optional().nullable(),
  capacity: z.coerce.number().int().optional().nullable(),
  contact_no: z.string().optional().nullable(),
  facilities: z.array(z.string()).optional(),
  image: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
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
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.venues.view",
    });
    const venue = await prisma.venue.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
      include: { batches: { select: { id: true, batch_name: true, status: true } } },
    });
    if (!venue) return fail("Venue not found", 404);
    return ok(venue);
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
      requiredPermission: "admin.venues.edit",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = updateVenueSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const existing = await prisma.venue.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Venue not found", 404);

    const uploadedImage = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "venues",
        })
      : undefined;

    const updated = await prisma.venue.update({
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
    return ok(updated, "Venue updated");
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
      requiredPermission: "admin.venues.delete",
    });
    const existing = await prisma.venue.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Venue not found", 404);
    await prisma.venue.delete({ where: { id } });
    return ok({ id }, "Venue deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
