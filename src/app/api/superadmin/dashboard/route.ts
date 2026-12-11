import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

export async function GET(req: Request) {
  try {
    await requireAuth(req, { requireSuperadmin: true });

    const [
      totalCompanies,
      activeCompanies,
      totalUsers,
      totalStudents,
      totalCoaches,
      totalCourses,
      recentCompanies,
      revenueAgg,
    ] = await Promise.all([
      prisma.tenant.count(),
      prisma.tenant.count({ where: { status: 1 } }),
      prisma.user.count({ where: { is_superadmin: false } }),
      prisma.student.count(),
      prisma.coach.count(),
      prisma.course.count(),
      prisma.tenant.findMany({
        take: 6,
        orderBy: { created_at: "desc" },
        include: {
          _count: {
            select: { users: true, students: true, coaches: true, courses: true },
          },
        },
      }),
      prisma.feeTransaction.aggregate({
        where: { transaction_type: "PAYMENT", status: 1 },
        _sum: { amount: true },
      }),
    ]);

    return ok({
      stats: {
        totalCompanies,
        activeCompanies,
        inactiveCompanies: totalCompanies - activeCompanies,
        totalUsers,
        totalStudents,
        totalCoaches,
        totalCourses,
        totalRevenue: Number(revenueAgg._sum.amount ?? 0),
      },
      recentCompanies,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
