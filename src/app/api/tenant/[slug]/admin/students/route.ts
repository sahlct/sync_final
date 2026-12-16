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

const studentSchema = z.object({
  std_name: z.string().min(2, "Student name is required"),
  std_photo: z.string().optional().nullable(),
  dob: z.string().optional().nullable(),
  gender: z.string().optional().nullable(),
  email: z.string().email("Valid email is required"),
  contact_no: z.string().min(4, "Contact number is required"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().optional().nullable(),
  emergency_contact: z.string().optional().nullable(),
  medical_notes: z.string().optional().nullable(),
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
      allowedPortals: ["ADMIN", "COACH"],
      requiredPermission: ["admin.students.view", "coach.batches.view"],
    });
    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search, status, sortBy, sortDir } =
      parseTableQuery(searchParams);
    const batchId = searchParams.get("batch_id") ?? "";
    const courseId = searchParams.get("course_id") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      ...(status !== undefined ? { status } : {}),
      ...(batchId
        ? { enrollments: { some: { batch_id: batchId, status: 1 } } }
        : {}),
      ...(courseId
        ? { enrollments: { some: { batch: { course_id: courseId }, status: 1 } } }
        : {}),
      ...(search
        ? {
            OR: [
              { std_name: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { contact_no: { contains: search, mode: "insensitive" as const } },
              { city: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const orderBy =
      sortBy === "std_name"
        ? { std_name: sortDir }
        : { created_at: sortDir };

    const [total, items] = await Promise.all([
      prisma.student.count({ where }),
      prisma.student.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          enrollments: {
            where: { status: 1 },
            include: {
              batch: {
                select: {
                  id: true,
                  batch_name: true,
                  course: { select: { id: true, course_name: true } },
                },
              },
            },
          },
          _count: { select: { parent_links: true } },
          user: {
            select: {
              user_roles: {
                where: { status: 1, role: { portal_type: "STUDENT", status: 1 } },
                include: {
                  role: { select: { id: true, name: true, slug: true } },
                },
              },
            },
          },
        },
      }),
    ]);

    return ok(items, "Students fetched", buildPaginationMeta(page, limit, total));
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
      requiredPermission: "admin.students.create",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = studentSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const email = d.email.trim().toLowerCase();

    const existing = await prisma.student.findUnique({
      where: { tenant_id_email: { tenant_id: ctx.tenant!.id, email } },
    });
    if (existing) {
      return fail("A student with this email already exists in this academy", 409);
    }

    const uploadedPhoto = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "students",
        })
      : undefined;
    const resolvedPhoto = uploadedPhoto ?? (d.std_photo || null);

    const created = await prisma.$transaction(async (tx) => {
      const user = await ensureTenantUserWithPortalRole({
        tx,
        tenantId: ctx.tenant!.id,
        email,
        fullName: d.std_name,
        phone: d.contact_no,
        avatar: resolvedPhoto,
        password: d.password,
        portalType: "STUDENT",
        roleId: d.role_id || undefined,
        actorId: ctx.user.id,
      });

      return tx.student.create({
        data: {
          tenant_id: ctx.tenant!.id,
          user_id: user.id,
          std_name: d.std_name.trim(),
          std_photo: resolvedPhoto,
          dob: d.dob ? new Date(d.dob) : null,
          gender: d.gender || null,
          email,
          contact_no: d.contact_no.trim(),
          address: d.address || null,
          city: d.city || null,
          state: d.state || null,
          country: d.country || null,
          emergency_contact: d.emergency_contact || null,
          medical_notes: d.medical_notes || null,
          status: d.status,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });
    });

    return ok(created, "Student created successfully", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
