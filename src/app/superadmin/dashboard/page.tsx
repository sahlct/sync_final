"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  BookOpen,
  Building2,
  CreditCard,
  ExternalLink,
  GraduationCap,
  Users,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatsCard } from "@/components/ui/StatsCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateOnly } from "@/lib/timezone";

interface SuperadminDashboardData {
  stats: {
    totalCompanies: number;
    activeCompanies: number;
    inactiveCompanies: number;
    totalUsers: number;
    totalStudents: number;
    totalCoaches: number;
    totalCourses: number;
    totalRevenue: number;
  };
  recentCompanies: Array<{
    id: string;
    name: string;
    slug: string;
    timezone: string;
    currency: string;
    subscription_plan: string;
    status: number;
    created_at: string;
    _count: {
      users: number;
      students: number;
      coaches: number;
      courses: number;
    };
  }>;
}

export default function SuperadminDashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["superadmin", "dashboard"],
    queryFn: async () => {
      const res = await apiRequest<SuperadminDashboardData>(
        "/api/superadmin/dashboard"
      );
      return res.data;
    },
  });

  const s = data?.stats;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Overview"
        description="Global metrics across all registered sports academy tenants."
        actions={
          <Link
            href="/superadmin/companies"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            Manage Companies
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <StatsCard
          title="Total Companies"
          value={isLoading ? "..." : s?.totalCompanies ?? 0}
          subtitle={`${s?.activeCompanies ?? 0} active / ${s?.inactiveCompanies ?? 0} inactive`}
          icon={<Building2 className="h-5 w-5" />}
          accent="indigo"
        />
        <StatsCard
          title="Total Athletes"
          value={isLoading ? "..." : s?.totalStudents ?? 0}
          subtitle={`${s?.totalUsers ?? 0} total tenant accounts`}
          icon={<GraduationCap className="h-5 w-5" />}
          accent="emerald"
        />
        <StatsCard
          title="Total Coaches"
          value={isLoading ? "..." : s?.totalCoaches ?? 0}
          subtitle={`${s?.totalCourses ?? 0} courses across tenants`}
          icon={<Award className="h-5 w-5" />}
          accent="amber"
        />
        <StatsCard
          title="Platform Fee Volume"
          value={isLoading ? "..." : formatMoney(s?.totalRevenue ?? 0, "USD")}
          subtitle="Cumulative recorded payments"
          icon={<CreditCard className="h-5 w-5" />}
          accent="indigo"
        />
      </div>

      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-foreground">
              Recent Registered Academies
            </h2>
            <p className="text-xs text-muted-foreground">
              Click a tenant login link to open their dedicated organization portal.
            </p>
          </div>
          <Link
            href="/superadmin/companies"
            className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            View All →
          </Link>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(data?.recentCompanies ?? []).map((c) => (
            <div
              key={c.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-background p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-foreground">{c.name}</h3>
                  <p className="font-mono text-xs text-muted-foreground">
                    /{c.slug}/login
                  </p>
                </div>
                <StatusBadge value={c.status} />
              </div>

              <div className="mt-4 flex flex-wrap gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> {c._count.students} students
                </span>
                <span className="inline-flex items-center gap-1">
                  <BookOpen className="h-3.5 w-3.5" /> {c._count.courses} courses
                </span>
                <span>TZ: {c.timezone}</span>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs">
                <span className="text-muted-foreground">
                  Created {formatTenantDateOnly(c.created_at, "UTC")}
                </span>
                <Link
                  href={`/${c.slug}/login`}
                  target="_blank"
                  className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Open Login <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
