import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  parseRequestWithFile,
  uploadPendingFileToCloudinary,
} from "@/lib/request-upload";

const updateProfileSchema = z.object({
  full_name: z.string().min(2, "Name is required").optional(),
  phone: z.string().optional().nullable(),
  avatar: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().optional().nullable(),
  current_password: z.string().optional(),
  new_password: z.string().min(6).optional(),
});

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const user = await prisma.user.findUnique({
      where: { id: ctx.user.id },
      select: {
        id: true,
        email: true,
        full_name: true,
        phone: true,
        avatar: true,
        is_superadmin: true,
        last_login_at: true,
        student: true,
        coach: true,
        parent: true,
      },
    });

    return ok(user);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return fail("Invalid profile payload", 422, parsed.error.flatten());
    }

    const data = parsed.data;
    const currentUser = await prisma.user.findUnique({
      where: { id: ctx.user.id },
    });
    if (!currentUser) return fail("User not found", 404);

    let nextPasswordHash: string | undefined;
    if (data.new_password) {
      if (!data.current_password) {
        return fail("Current password is required to set a new password", 400);
      }
      const matches = await verifyPassword(
        data.current_password,
        currentUser.password_hash
      );
      if (!matches) {
        return fail("Current password is incorrect", 400);
      }
      nextPasswordHash = await hashPassword(data.new_password);
    }

    const uploadedAvatar = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant?.slug,
          folder: folderHint || "profiles",
        })
      : undefined;
    const resolvedAvatar =
      uploadedAvatar !== undefined
        ? uploadedAvatar
        : data.avatar !== undefined
          ? data.avatar || null
          : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: ctx.user.id },
        data: {
          ...(data.full_name ? { full_name: data.full_name } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(resolvedAvatar !== undefined ? { avatar: resolvedAvatar } : {}),
          ...(nextPasswordHash ? { password_hash: nextPasswordHash } : {}),
          updated_by: ctx.user.id,
        },
        select: {
          id: true,
          email: true,
          full_name: true,
          phone: true,
          avatar: true,
          is_superadmin: true,
        },
      });

      if (ctx.profileIds.studentId) {
        await tx.student.update({
          where: { id: ctx.profileIds.studentId },
          data: {
            ...(data.full_name ? { std_name: data.full_name } : {}),
            ...(data.phone ? { contact_no: data.phone } : {}),
            ...(resolvedAvatar !== undefined ? { std_photo: resolvedAvatar } : {}),
            ...(data.address !== undefined ? { address: data.address } : {}),
            ...(data.city !== undefined ? { city: data.city } : {}),
            ...(data.state !== undefined ? { state: data.state } : {}),
            ...(data.country !== undefined ? { country: data.country } : {}),
            updated_by: ctx.user.id,
          },
        });
      }

      if (ctx.profileIds.coachId) {
        await tx.coach.update({
          where: { id: ctx.profileIds.coachId },
          data: {
            ...(data.full_name ? { coach_name: data.full_name } : {}),
            ...(data.phone ? { contact_no: data.phone } : {}),
            ...(resolvedAvatar !== undefined ? { coach_photo: resolvedAvatar } : {}),
            ...(data.address !== undefined ? { address: data.address } : {}),
            ...(data.city !== undefined ? { city: data.city } : {}),
            updated_by: ctx.user.id,
          },
        });
      }

      if (ctx.profileIds.parentId) {
        await tx.parent.update({
          where: { id: ctx.profileIds.parentId },
          data: {
            ...(data.full_name ? { name: data.full_name } : {}),
            ...(data.phone ? { contact_no: data.phone } : {}),
            ...(resolvedAvatar !== undefined ? { photo: resolvedAvatar } : {}),
            ...(data.address !== undefined ? { address: data.address } : {}),
            updated_by: ctx.user.id,
          },
        });
      }

      return u;
    });

    return ok(updated, "Profile updated successfully");
  } catch (err) {
    return handleApiError(err);
  }
}
