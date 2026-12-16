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

const parentSchema = z.object({
  name: z.string().min(2, "Parent name is required"),
  photo: z.string().optional().nullable(),
  dob: z.string().optional().nullable(),
  gender: z.string().optional().nullable(),
  email: z.string().email("Valid email is required"),
  contact_no: z.string().min(4, "Contact number is required"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  address: z.string().optional().nullable(),
  children_ids: z.array(z.string()).default([]),
  relationship: z.string().default("Parent"),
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
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.parents.view",
    });
    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search, status } = parseTableQuery(searchParams);

    const where = {
      tenant_id: ctx.tenant!.id,
      ...(status !== undefined ? { status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { contact_no: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.parent.count({ where }),
      prisma.parent.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          children_links: {
            where: { status: 1 },
            include: {
              student: {
                select: { id: true, std_name: true, email: true, std_photo: true },
              },
            },
          },
          user: {
            select: {
              user_roles: {
                where: { status: 1, role: { portal_type: "PARENT", status: 1 } },
                include: {
                  role: { select: { id: true, name: true, slug: true } },
                },
              },
            },
          },
        },
      }),
    ]);

    return ok(items, "Parents fetched", buildPaginationMeta(page, limit, total));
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
      requiredPermission: "admin.parents.create",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = parentSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const email = d.email.trim().toLowerCase();

    const existing = await prisma.parent.findUnique({
      where: { tenant_id_email: { tenant_id: ctx.tenant!.id, email } },
    });
    if (existing) {
      return fail("A parent with this email already exists in this academy", 409);
    }

    const uploadedPhoto = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "parents",
        })
      : undefined;
    const resolvedPhoto = uploadedPhoto ?? (d.photo || null);

    const created = await prisma.$transaction(async (tx) => {
      const user = await ensureTenantUserWithPortalRole({
        tx,
        tenantId: ctx.tenant!.id,
        email,
        fullName: d.name,
        phone: d.contact_no,
        avatar: resolvedPhoto,
        password: d.password,
        portalType: "PARENT",
        roleId: d.role_id || undefined,
        actorId: ctx.user.id,
      });

      const parent = await tx.parent.create({
        data: {
          tenant_id: ctx.tenant!.id,
          user_id: user.id,
          name: d.name.trim(),
          photo: resolvedPhoto,
          dob: d.dob ? new Date(d.dob) : null,
          gender: d.gender || null,
          email,
          contact_no: d.contact_no.trim(),
          address: d.address || null,
          status: d.status,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      for (const studentId of d.children_ids) {
        await tx.parentStudent.create({
          data: {
            tenant_id: ctx.tenant!.id,
            parent_id: parent.id,
            student_id: studentId,
            relationship: d.relationship,
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          },
        });
      }

      return parent;
    });

    return ok(created, "Parent created successfully", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
