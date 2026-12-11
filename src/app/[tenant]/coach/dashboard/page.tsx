"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CalendarOff, Layers, Wallet } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatsCard } from "@/components/ui/StatsCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateOnly } from "@/lib/timezone";

interface CoachDashboardData {
  coachId: string;
  stats: {
    assignedBatches: number;
    upcomingClassesCount: number;
    pendingLeaves: number;
    totalEarned: number;
    totalPaid: number;
    totalPending: number;
  };
  batches: Array<{
    id: string;
    batch_name: string;
    batch_type: string;
    course: { course_name: string };
    venue: { venue_name: string } | null;
    _count: { enrollments: number };
  }>;
  upcomingClasses: Array<{
    id: string;
    title: string;
    schedule_date: string;
    start_time: string;
    end_time: string;
    session_status: string;
    batch: { batch_name: string };
    course: { course_name: string };
    venue: { venue_name: string } | null;
  }>;
}

export default function CoachDashboardPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const { data, isLoading } = useQuery({
    queryKey: ["coach", tenant, "dashboard"],
    queryFn: async () => {
      const res = await apiRequest<CoachDashboardData>(
        `/api/tenant/${tenant}/coach/dashboard`
      );
      return res.data;
    },
  });

  const s = data?.stats;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Coach Workspace — ${session?.user.full_name ?? ""}`}
        description="Manage your assigned batches, daily class timetable, attendance marking, and payouts."
        actions={
          <Link
            href={`/${tenant}/coach/attendance`}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Mark Attendance
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          title="My Batches"
          value={isLoading ? "..." : s?.assignedBatches ?? 0}
          icon={<Layers className="h-5 w-5" />}
          accent="indigo"
        />
        <StatsCard
          title="Pending Classes"
          value={isLoading ? "..." : s?.upcomingClassesCount ?? 0}
          icon={<CalendarDays className="h-5 w-5" />}
          accent="emerald"
        />
        <StatsCard
          title="Pending Student Leaves"
          value={isLoading ? "..." : s?.pendingLeaves ?? 0}
          icon={<CalendarOff className="h-5 w-5" />}
          accent="amber"
        />
        <StatsCard
          title="Pending Payout"
          value={isLoading ? "..." : formatMoney(s?.totalPending ?? 0, currency)}
          subtitle={`Paid: ${formatMoney(s?.totalPaid ?? 0, currency)}`}
          icon={<Wallet className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="mb-3 text-base font-bold">Assigned Batches</h2>
          <div className="space-y-2.5">
            {(data?.batches ?? []).map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-xs"
              >
                <div>
                  <p className="text-sm font-semibold">{b.batch_name}</p>
                  <p className="text-muted-foreground">
                    {b.course.course_name} • {b.venue?.venue_name ?? "No venue"}
                  </p>
                </div>
                <span className="rounded-lg bg-muted px-2.5 py-1 font-semibold">
                  {b._count.enrollments} athletes
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="mb-3 text-base font-bold">Upcoming &amp; Recent Classes</h2>
          <div className="space-y-2.5">
            {(data?.upcomingClasses ?? []).map((cls) => (
              <div
                key={cls.id}
                className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-xs"
              >
                <div>
                  <p className="text-sm font-semibold">{cls.title}</p>
                  <p className="text-muted-foreground">
                    {formatTenantDateOnly(cls.schedule_date, tz)} • {cls.start_time}–
                    {cls.end_time} • {cls.batch.batch_name}
                  </p>
                </div>
                <StatusBadge value={cls.session_status} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
