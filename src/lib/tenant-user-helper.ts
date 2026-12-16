import type { PortalType, Prisma } from "@prisma/client";
import { hashPassword } from "./auth";

export async function syncPortalRoleForUserTx(params: {
  tx: Prisma.TransactionClient;
  tenantId: string;
  userId: string;
  portalType: PortalType;
  roleId: string;
  actorId: string;
  replaceSamePortalRole?: boolean;
}) {
  const {
    tx,
    tenantId,
    userId,
    portalType,
    roleId,
    actorId,
    replaceSamePortalRole = true,
  } = params;

  const role = await tx.role.findFirst({
    where: {
      id: roleId,
      tenant_id: tenantId,
      portal_type: portalType,
      status: 1,
    },
  });

  if (!role) {
    throw new Error(`Selected ${portalType} role is invalid or inactive`);
  }

  if (replaceSamePortalRole) {
    await tx.userRole.deleteMany({
      where: {
        user_id: userId,
        tenant_id: tenantId,
        role_id: { not: role.id },
        role: { portal_type: portalType },
      },
    });
  }

  await tx.userRole.upsert({
    where: {
      user_id_role_id: {
        user_id: userId,
        role_id: role.id,
      },
    },
    update: { status: 1, updated_by: actorId },
    create: {
      user_id: userId,
      role_id: role.id,
      tenant_id: tenantId,
      status: 1,
      created_by: actorId,
      updated_by: actorId,
    },
  });

  return role;
}

export async function ensureTenantUserWithPortalRole(params: {
  tx: Prisma.TransactionClient;
  tenantId: string;
  email: string;
  fullName: string;
  phone?: string | null;
  avatar?: string | null;
  password?: string;
  portalType: PortalType;
  roleId?: string | null;
  replaceSamePortalRole?: boolean;
  actorId: string;
}) {
  const {
    tx,
    tenantId,
    email,
    fullName,
    phone,
    avatar,
    password,
    portalType,
    roleId,
    replaceSamePortalRole = false,
    actorId,
  } = params;
  const normalizedEmail = email.trim().toLowerCase();

  let user = await tx.user.findUnique({
    where: {
      tenant_id_email: { tenant_id: tenantId, email: normalizedEmail },
    },
  });

  if (!user) {
    if (!password) {
      throw new Error("Password is required when creating a new user account");
    }
    const passwordHash = await hashPassword(password);
    user = await tx.user.create({
      data: {
        tenant_id: tenantId,
        email: normalizedEmail,
        password_hash: passwordHash,
        full_name: fullName.trim(),
        phone: phone ?? null,
        avatar: avatar ?? null,
        status: 1,
        created_by: actorId,
        updated_by: actorId,
      },
    });
  } else {
    const nextHash =
      password && password.length >= 6
        ? await hashPassword(password)
        : undefined;
    user = await tx.user.update({
      where: { id: user.id },
      data: {
        full_name: fullName.trim(),
        ...(phone !== undefined ? { phone } : {}),
        ...(avatar !== undefined ? { avatar } : {}),
        ...(nextHash ? { password_hash: nextHash } : {}),
        updated_by: actorId,
      },
    });
  }

  let resolvedRoleId = roleId ?? undefined;
  if (!resolvedRoleId) {
    const defaultRole = await tx.role.findFirst({
      where: {
        tenant_id: tenantId,
        portal_type: portalType,
        status: 1,
      },
      orderBy: [{ is_system: "desc" }, { created_at: "asc" }],
      select: { id: true },
    });
    if (!defaultRole) {
      throw new Error(`Default ${portalType} role is missing for this tenant`);
    }
    resolvedRoleId = defaultRole.id;
  }

  await syncPortalRoleForUserTx({
    tx,
    tenantId,
    userId: user.id,
    portalType,
    roleId: resolvedRoleId,
    actorId,
    replaceSamePortalRole,
  });

  return user;
}

export async function ensurePortalProfilesForAssignedRoles(params: {
  tx: Prisma.TransactionClient;
  tenantId: string;
  user: {
    id: string;
    email: string;
    full_name: string;
    phone: string | null;
    avatar: string | null;
  };
  portalTypes: PortalType[];
  actorId: string;
}) {
  const { tx, tenantId, user, portalTypes, actorId } = params;
  const contactNo = user.phone?.trim() || "N/A";
  const portalSet = new Set(portalTypes);

  if (portalSet.has("COACH")) {
    const existingCoach = await tx.coach.findFirst({
      where: {
        tenant_id: tenantId,
        OR: [{ user_id: user.id }, { email: user.email }],
      },
      select: { id: true },
    });
    if (!existingCoach) {
      await tx.coach.create({
        data: {
          tenant_id: tenantId,
          user_id: user.id,
          coach_name: user.full_name,
          coach_photo: user.avatar,
          email: user.email,
          contact_no: contactNo,
          status: 1,
          created_by: actorId,
          updated_by: actorId,
        },
      });
    }
  }

  if (portalSet.has("STUDENT")) {
    const existingStudent = await tx.student.findFirst({
      where: {
        tenant_id: tenantId,
        OR: [{ user_id: user.id }, { email: user.email }],
      },
      select: { id: true },
    });
    if (!existingStudent) {
      await tx.student.create({
        data: {
          tenant_id: tenantId,
          user_id: user.id,
          std_name: user.full_name,
          std_photo: user.avatar,
          email: user.email,
          contact_no: contactNo,
          status: 1,
          created_by: actorId,
          updated_by: actorId,
        },
      });
    }
  }

  if (portalSet.has("PARENT")) {
    const existingParent = await tx.parent.findFirst({
      where: {
        tenant_id: tenantId,
        OR: [{ user_id: user.id }, { email: user.email }],
      },
      select: { id: true },
    });
    if (!existingParent) {
      await tx.parent.create({
        data: {
          tenant_id: tenantId,
          user_id: user.id,
          name: user.full_name,
          photo: user.avatar,
          email: user.email,
          contact_no: contactNo,
          status: 1,
          created_by: actorId,
          updated_by: actorId,
        },
      });
    }
  }
}
