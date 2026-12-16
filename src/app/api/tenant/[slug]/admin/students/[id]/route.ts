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

const updateStudentSchema = z.object({
  std_name: z.string().min(2).optional(),
  std_photo: z.string().optional().nullable(),
  dob: z.string().optional().nullable(),
  gender: z.string().optional().nullable(),
  email: z.string().email().optional(),
  contact_no: z.string().optional(),
  password: z.string().min(6).optional().or(z.literal("")),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().optional().nullable(),
  emergency_contact: z.string().optional().nullable(),
  medical_notes: z.string().optional().nullable(),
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
      allowedPortals: ["ADMIN", "COACH"],
      requiredPermission: ["admin.students.view", "coach.batches.view"],
    });

    const student = await prisma.student.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
      include: {
        enrollments: {
          include: {
            batch: {
              include: {
                course: { select: { id: true, course_name: true, category: true } },
                venue: { select: { id: true, venue_name: true } },
              },
            },
            fee_transactions: {
              orderBy: { payment_date: "desc" },
            },
          },
        },
        fee_transactions: {
          orderBy: { payment_date: "desc" },
          include: {
            batch: { select: { id: true, batch_name: true } },
          },
        },
        attendances: {
          orderBy: { marked_at: "desc" },
          take: 30,
          include: {
            class_schedule: {
              select: { id: true, title: true, schedule_date: true },
            },
            batch: { select: { id: true, batch_name: true } },
          },
        },
        leaves: {
          orderBy: { created_at: "desc" },
          include: {
            course: { select: { course_name: true } },
            batch: { select: { batch_name: true } },
          },
        },
        parent_links: {
          include: {
            parent: { select: { id: true, name: true, email: true, contact_no: true } },
          },
        },
      },
    });

    if (!student) return fail("Student not found", 404);
    return ok(student);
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
      requiredPermission: "admin.students.edit",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = updateStudentSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const existing = await prisma.student.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Student not found", 404);

    const d = parsed.data;
    const pwdHash =
      d.password && d.password.length >= 6
        ? await hashPassword(d.password)
        : undefined;
    const uploadedPhoto = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "students",
        })
      : undefined;
    const resolvedPhoto =
      uploadedPhoto !== undefined
        ? uploadedPhoto
        : d.std_photo !== undefined
          ? d.std_photo || null
          : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.user_id },
        data: {
          ...(d.std_name ? { full_name: d.std_name.trim() } : {}),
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
          portalType: "STUDENT",
          roleId: d.role_id,
          actorId: ctx.user.id,
        });
      }

      return tx.student.update({
        where: { id },
        data: {
          ...(d.std_name ? { std_name: d.std_name.trim() } : {}),
          ...(resolvedPhoto !== undefined ? { std_photo: resolvedPhoto } : {}),
          ...(d.dob !== undefined ? { dob: d.dob ? new Date(d.dob) : null } : {}),
          ...(d.gender !== undefined ? { gender: d.gender } : {}),
          ...(d.email ? { email: d.email.trim().toLowerCase() } : {}),
          ...(d.contact_no ? { contact_no: d.contact_no } : {}),
          ...(d.address !== undefined ? { address: d.address } : {}),
          ...(d.city !== undefined ? { city: d.city } : {}),
          ...(d.state !== undefined ? { state: d.state } : {}),
          ...(d.country !== undefined ? { country: d.country } : {}),
          ...(d.emergency_contact !== undefined
            ? { emergency_contact: d.emergency_contact }
            : {}),
          ...(d.medical_notes !== undefined ? { medical_notes: d.medical_notes } : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
          updated_by: ctx.user.id,
        },
      });
    });

    return ok(updated, "Student updated successfully");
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
      requiredPermission: "admin.students.delete",
    });
    const existing = await prisma.student.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Student not found", 404);

    await prisma.student.delete({ where: { id } });
    return ok({ id }, "Student deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
