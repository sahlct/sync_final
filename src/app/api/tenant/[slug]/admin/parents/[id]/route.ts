import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  parseRequestWithFile,
  uploadPendingFileToCloudinary,
} from "@/lib/request-upload";
import { syncPortalRoleForUserTx } from "@/lib/tenant-user-helper";

const updateParentSchema = z.object({
  name: z.string().min(2).optional(),
  photo: z.string().optional().nullable(),
  dob: z.string().optional().nullable(),
  gender: z.string().optional().nullable(),
  email: z.string().email().optional(),
  contact_no: z.string().optional(),
  password: z.string().min(6).optional().or(z.literal("")),
  address: z.string().optional().nullable(),
  children_ids: z.array(z.string()).optional(),
  relationship: z.string().optional(),
  role_id: z.string().optional().nullable(),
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
      requiredPermission: "admin.parents.view",
    });

    const parent = await prisma.parent.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
      include: {
        children_links: {
          include: {
            student: {
              include: {
                enrollments: {
                  include: {
                    batch: {
                      include: {
                        course: { select: { id: true, course_name: true } },
                        venue: { select: { id: true, venue_name: true } },
                      },
                    },
                  },
                },
                attendances: {
                  take: 15,
                  orderBy: { marked_at: "desc" },
                  include: {
                    class_schedule: { select: { title: true, schedule_date: true } },
                  },
                },
                fee_transactions: {
                  take: 15,
                  orderBy: { payment_date: "desc" },
                  include: {
                    batch: { select: { batch_name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!parent) return fail("Parent not found", 404);
    return ok(parent);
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
      requiredPermission: "admin.parents.edit",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = updateParentSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const existing = await prisma.parent.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Parent not found", 404);

    const d = parsed.data;
    const pwdHash =
      d.password && d.password.length >= 6
        ? await hashPassword(d.password)
        : undefined;
    const uploadedPhoto = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "parents",
        })
      : undefined;
    const resolvedPhoto =
      uploadedPhoto !== undefined
        ? uploadedPhoto
        : d.photo !== undefined
          ? d.photo || null
          : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.user_id },
        data: {
          ...(d.name ? { full_name: d.name.trim() } : {}),
          ...(d.contact_no ? { phone: d.contact_no } : {}),
          ...(resolvedPhoto !== undefined ? { avatar: resolvedPhoto } : {}),
          ...(d.email ? { email: d.email.trim().toLowerCase() } : {}),
          ...(pwdHash ? { password_hash: pwdHash } : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
          updated_by: ctx.user.id,
        },
      });

      if (d.role_id) {
        await syncPortalRoleForUserTx({
          tx,
          tenantId: ctx.tenant!.id,
          userId: existing.user_id,
          portalType: "PARENT",
          roleId: d.role_id,
          actorId: ctx.user.id,
        });
      }

      const parent = await tx.parent.update({
        where: { id },
        data: {
          ...(d.name ? { name: d.name.trim() } : {}),
          ...(resolvedPhoto !== undefined ? { photo: resolvedPhoto } : {}),
          ...(d.dob !== undefined ? { dob: d.dob ? new Date(d.dob) : null } : {}),
          ...(d.gender !== undefined ? { gender: d.gender } : {}),
          ...(d.email ? { email: d.email.trim().toLowerCase() } : {}),
          ...(d.contact_no ? { contact_no: d.contact_no } : {}),
          ...(d.address !== undefined ? { address: d.address } : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
          updated_by: ctx.user.id,
        },
      });

      if (d.children_ids !== undefined) {
        await tx.parentStudent.deleteMany({
          where: { parent_id: id, tenant_id: ctx.tenant!.id },
        });
        for (const sid of d.children_ids) {
          await tx.parentStudent.create({
            data: {
              tenant_id: ctx.tenant!.id,
              parent_id: id,
              student_id: sid,
              relationship: d.relationship ?? "Parent",
              status: 1,
              created_by: ctx.user.id,
              updated_by: ctx.user.id,
            },
          });
        }
      }

      return parent;
    });

    return ok(updated, "Parent updated successfully");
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
      requiredPermission: "admin.parents.delete",
    });
    const existing = await prisma.parent.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Parent not found", 404);

    await prisma.parent.delete({ where: { id } });
    return ok({ id }, "Parent deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
