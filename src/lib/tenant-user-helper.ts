import type { PortalType, Prisma } from "@prisma/client";
import { hashPassword } from "./auth";

export async function ensureTenantUserWithPortalRole(params: {
  tx: Prisma.TransactionClient;
  tenantId: string;
  email: string;
  fullName: string;
  phone?: string | null;
  avatar?: string | null;
  password?: string;
  portalType: PortalType;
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

  const role = await tx.role.findFirst({
    where: {
      tenant_id: tenantId,
      portal_type: portalType,
      status: 1,
    },
    orderBy: [{ is_system: "desc" }, { created_at: "asc" }],
  });

  if (!role) {
    throw new Error(`Default ${portalType} role is missing for this tenant`);
  }

  await tx.userRole.upsert({
    where: {
      user_id_role_id: {
        user_id: user.id,
        role_id: role.id,
      },
    },
    update: { status: 1, updated_by: actorId },
    create: {
      user_id: user.id,
      role_id: role.id,
      tenant_id: tenantId,
      status: 1,
      created_by: actorId,
      updated_by: actorId,
    },
  });

  return user;
}
