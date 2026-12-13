import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  parseRequestWithFile,
  uploadPendingFileToCloudinary,
} from "@/lib/request-upload";

const venueSchema = z.object({
  venue_name: z.string().min(2, "Venue name is required"),
  venue_type: z.string().min(1, "Venue type is required"),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().optional().nullable(),
  capacity: z.coerce.number().int().optional().nullable(),
  contact_no: z.string().optional().nullable(),
  facilities: z.array(z.string()).default([]),
  image: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  status: z.coerce.number().int().min(0).max(1).default(1),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH"],
      requiredPermission: ["admin.venues.view", "coach.batches.view"],
    });
    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search, status } = parseTableQuery(searchParams);
    const venueType = searchParams.get("venue_type") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      ...(status !== undefined ? { status } : {}),
      ...(venueType ? { venue_type: venueType } : {}),
      ...(search
        ? {
            OR: [
              { venue_name: { contains: search, mode: "insensitive" as const } },
              { venue_type: { contains: search, mode: "insensitive" as const } },
              { city: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.venue.count({ where }),
      prisma.venue.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          _count: { select: { batches: true } },
        },
      }),
    ]);

    return ok(items, "Venues fetched", buildPaginationMeta(page, limit, total));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.venues.create",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = venueSchema.safeParse(body);
    if (!parsed.success) {
      return fail("Validation error", 422, parsed.error.flatten());
    }

    const d = parsed.data;
    const uploadedImage = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "venues",
        })
      : undefined;

    const venue = await prisma.venue.create({
      data: {
        tenant_id: ctx.tenant!.id,
        venue_name: d.venue_name.trim(),
        venue_type: d.venue_type.trim(),
        address: d.address || null,
        city: d.city || null,
        state: d.state || null,
        country: d.country || null,
        capacity: d.capacity ?? null,
        contact_no: d.contact_no || null,
        facilities: d.facilities,
        image: uploadedImage ?? (d.image || null),
        notes: d.notes || null,
        status: d.status,
        created_by: ctx.user.id,
        updated_by: ctx.user.id,
      },
    });

    return ok(venue, "Venue created", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
