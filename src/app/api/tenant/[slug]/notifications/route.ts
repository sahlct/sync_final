import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import type { PortalType } from "@prisma/client";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "COACH", "STUDENT", "PARENT"],
    });

    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search } = parseTableQuery(searchParams);
    const scopeFilter = searchParams.get("target_scope") ?? "";

    if (ctx.activePortal === "ADMIN") {
      const where = {
        tenant_id: ctx.tenant!.id,
        status: 1,
        ...(scopeFilter ? { target_scope: scopeFilter } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: "insensitive" as const } },
                { message: { contains: search, mode: "insensitive" as const } },
              ],
            }
          : {}),
      };

      const [total, items] = await Promise.all([
        prisma.notification.count({ where }),
        prisma.notification.findMany({
          where,
          skip,
          take: limit,
          orderBy: { created_at: "desc" },
          include: {
            sender: { select: { id: true, full_name: true } },
            course: { select: { id: true, course_name: true } },
            batch: { select: { id: true, batch_name: true } },
            _count: { select: { recipients: true } },
          },
        }),
      ]);

      return ok(
        items,
        "Notifications fetched",
        buildPaginationMeta(page, limit, total)
      );
    }

    const where = {
      tenant_id: ctx.tenant!.id,
      user_id: ctx.user.id,
      status: 1,
      ...(search
        ? {
            notification: {
              OR: [
                { title: { contains: search, mode: "insensitive" as const } },
                { message: { contains: search, mode: "insensitive" as const } },
              ],
            },
          }
        : {}),
    };

    const [total, recs] = await Promise.all([
      prisma.notificationRecipient.count({ where }),
      prisma.notificationRecipient.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          notification: {
            include: {
              sender: { select: { id: true, full_name: true } },
              course: { select: { id: true, course_name: true } },
              batch: { select: { id: true, batch_name: true } },
            },
          },
        },
      }),
    ]);

    const items = recs.map((r) => ({
      ...r.notification,
      is_read: r.is_read,
      read_at: r.read_at,
    }));

    return ok(
      items,
      "Notifications fetched",
      buildPaginationMeta(page, limit, total)
    );
  } catch (err) {
    return handleApiError(err);
  }
}

const createNotificationSchema = z.object({
  title: z.string().min(2, "Title is required"),
  message: z.string().min(2, "Message is required"),
  target_scope: z.enum(["SINGLE", "COURSE", "BATCH", "COMPANY", "ROLE"]),
  target_roles: z
    .array(z.enum(["ADMIN", "COACH", "STUDENT", "PARENT"]))
    .default(["STUDENT", "COACH", "PARENT"]),
  course_id: z.string().optional().nullable(),
  batch_id: z.string().optional().nullable(),
  recipient_user_ids: z.array(z.string()).default([]),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.notifications.create",
    });

    const body = await req.json();
    const parsed = createNotificationSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const tenantId = ctx.tenant!.id;
    const userIds = new Set<string>();

    if (d.target_scope === "SINGLE") {
      d.recipient_user_ids.forEach((id) => userIds.add(id));
    } else if (d.target_scope === "COMPANY" || d.target_scope === "ROLE") {
      const roleUsers = await prisma.userRole.findMany({
        where: {
          tenant_id: tenantId,
          status: 1,
          role: { portal_type: { in: d.target_roles as PortalType[] } },
        },
        select: { user_id: true },
      });
      roleUsers.forEach((u) => userIds.add(u.user_id));
    } else if (d.target_scope === "BATCH" && d.batch_id) {
      if (d.target_roles.includes("STUDENT") || d.target_roles.includes("PARENT")) {
        const enrollments = await prisma.batchEnrollment.findMany({
          where: { batch_id: d.batch_id, tenant_id: tenantId, status: 1 },
          include: {
            student: {
              select: {
                user_id: true,
                parent_links: {
                  where: { status: 1 },
                  include: { parent: { select: { user_id: true } } },
                },
              },
            },
          },
        });
        for (const e of enrollments) {
          if (d.target_roles.includes("STUDENT")) userIds.add(e.student.user_id);
          if (d.target_roles.includes("PARENT")) {
            e.student.parent_links.forEach((pl) => userIds.add(pl.parent.user_id));
          }
        }
      }
      if (d.target_roles.includes("COACH")) {
        const bCoaches = await prisma.batchCoach.findMany({
          where: { batch_id: d.batch_id, tenant_id: tenantId, status: 1 },
          include: { coach: { select: { user_id: true } } },
        });
        bCoaches.forEach((bc) => userIds.add(bc.coach.user_id));
      }
    } else if (d.target_scope === "COURSE" && d.course_id) {
      const batches = await prisma.batch.findMany({
        where: { course_id: d.course_id, tenant_id: tenantId, status: 1 },
        select: { id: true },
      });
      const batchIds = batches.map((b) => b.id);
      if (batchIds.length > 0) {
        if (d.target_roles.includes("STUDENT") || d.target_roles.includes("PARENT")) {
          const enrollments = await prisma.batchEnrollment.findMany({
            where: { batch_id: { in: batchIds }, tenant_id: tenantId, status: 1 },
            include: {
              student: {
                select: {
                  user_id: true,
                  parent_links: {
                    where: { status: 1 },
                    include: { parent: { select: { user_id: true } } },
                  },
                },
              },
            },
          });
          for (const e of enrollments) {
            if (d.target_roles.includes("STUDENT")) userIds.add(e.student.user_id);
            if (d.target_roles.includes("PARENT")) {
              e.student.parent_links.forEach((pl) => userIds.add(pl.parent.user_id));
            }
          }
        }
        if (d.target_roles.includes("COACH")) {
          const bCoaches = await prisma.batchCoach.findMany({
            where: { batch_id: { in: batchIds }, tenant_id: tenantId, status: 1 },
            include: { coach: { select: { user_id: true } } },
          });
          bCoaches.forEach((bc) => userIds.add(bc.coach.user_id));
        }
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const notification = await tx.notification.create({
        data: {
          tenant_id: tenantId,
          sender_id: ctx.user.id,
          title: d.title.trim(),
          message: d.message.trim(),
          target_scope: d.target_scope,
          target_roles: d.target_roles,
          course_id: d.course_id || null,
          batch_id: d.batch_id || null,
          priority: d.priority,
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      for (const uid of userIds) {
        await tx.notificationRecipient.create({
          data: {
            tenant_id: tenantId,
            notification_id: notification.id,
            user_id: uid,
            is_read: false,
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          },
        });
      }

      return notification;
    });

    return ok(
      { notification: created, recipientCount: userIds.size },
      `Notification sent to ${userIds.size} recipients`,
      undefined,
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
