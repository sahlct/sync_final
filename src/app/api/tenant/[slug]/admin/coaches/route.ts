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
import { ensureTenantUserWithPortalRole } from "@/lib/tenant-user-helper";

const coachSchema = z.object({
  coach_name: z.string().min(2, "Coach name is required"),
  coach_photo: z.string().optional().nullable(),
  dob: z.string().optional().nullable(),
  gender: z.string().optional().nullable(),
  email: z.string().email("Valid email is required"),
  contact_no: z.string().min(4, "Contact number is required"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  category: z.array(z.string()).default([]),
  certifications: z.array(z.string()).default([]),
  languages: z.array(z.string()).default([]),
  specialisations: z.array(z.string()).default([]),
  salary_mode: z.enum(["HOUR", "DAY", "MONTHLY", "PER_CLASS"]).default("PER_CLASS"),
  salary_amount: z.coerce.number().min(0).default(0),
  role_id: z.string().optional().nullable(),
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
      allowedPortals: ["ADMIN", "COACH", "STUDENT"],
    });
    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search, status } = parseTableQuery(searchParams);
    const category = searchParams.get("category") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      ...(status !== undefined ? { status } : {}),
      ...(category ? { category: { has: category } } : {}),
      ...(search
        ? {
            OR: [
              { coach_name: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { contact_no: { contains: search, mode: "insensitive" as const } },
              { city: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.coach.count({ where }),
      prisma.coach.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          _count: { select: { batch_coaches: true, class_schedules: true } },
          user: {
            select: {
              user_roles: {
                where: { status: 1, role: { portal_type: "COACH", status: 1 } },
                include: {
                  role: { select: { id: true, name: true, slug: true } },
                },
              },
            },
          },
        },
      }),
    ]);

    return ok(items, "Coaches fetched", buildPaginationMeta(page, limit, total));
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
      requiredPermission: "admin.coaches.create",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = coachSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const email = d.email.trim().toLowerCase();

    const existing = await prisma.coach.findUnique({
      where: { tenant_id_email: { tenant_id: ctx.tenant!.id, email } },
    });
    if (existing) {
      return fail("A coach with this email already exists in this academy", 409);
    }

    const uploadedPhoto = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "coaches",
        })
      : undefined;
    const resolvedPhoto = uploadedPhoto ?? (d.coach_photo || null);

    const created = await prisma.$transaction(async (tx) => {
      const user = await ensureTenantUserWithPortalRole({
        tx,
        tenantId: ctx.tenant!.id,
        email,
        fullName: d.coach_name,
        phone: d.contact_no,
        avatar: resolvedPhoto,
        password: d.password,
        portalType: "COACH",
        roleId: d.role_id || undefined,
        actorId: ctx.user.id,
      });

      return tx.coach.create({
        data: {
          tenant_id: ctx.tenant!.id,
          user_id: user.id,
          coach_name: d.coach_name.trim(),
          coach_photo: resolvedPhoto,
          dob: d.dob ? new Date(d.dob) : null,
          gender: d.gender || null,
          email,
          contact_no: d.contact_no.trim(),
          address: d.address || null,
          city: d.city || null,
          category: d.category,
          certifications: d.certifications,
          languages: d.languages,
          specialisations: d.specialisations,
          salary_mode: d.salary_mode,
          salary_amount: d.salary_amount,
          status: d.status,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });
    });

    return ok(created, "Coach created successfully", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
