"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CalendarOff, CreditCard, Layers, UserCheck } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatsCard } from "@/components/ui/StatsCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateOnly } from "@/lib/timezone";

interface StudentDashboardData {
  stats: {
    enrolledBatches: number;
    attendanceRate: number;
    presentCount: number;
    totalAttendanceClasses: number;
    totalFee: number;
    paidFee: number;
    pendingFee: number;
    pendingLeaves: number;
  };
  enrollments: Array<{
    id: string;
    net_amount: string;
    paid_amount: string;
    batch: {
      batch_name: string;
      course: { course_name: string };
      venue: { venue_name: string } | null;
      batch_coaches: Array<{ coach: { coach_name: string } }>;
    };
  }>;
  upcomingClasses: Array<{
    id: string;
    title: string;
    schedule_date: string;
    start_time: string;
    end_time: string;
    session_status: string;
    batch: { batch_name: string };
    coach: { coach_name: string } | null;
  }>;
}

export default function StudentDashboardPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const { data, isLoading } = useQuery({
    queryKey: ["student", tenant, "dashboard"],
    queryFn: async () => {
      const res = await apiRequest<StudentDashboardData>(
        `/api/tenant/${tenant}/student/dashboard`
      );
      return res.data;
    },
  });

  const s = data?.stats;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${session?.user.full_name ?? "Athlete"}`}
        description="View your enrolled batches, upcoming classes, attendance rate, leaves, and fees."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/${tenant}/student/courses`}
              className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold hover:bg-muted"
            >
              Browse Courses
            </Link>
            <Link
              href={`/${tenant}/student/leaves`}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Apply Leave
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          title="Enrolled Batches"
          value={isLoading ? "..." : s?.enrolledBatches ?? 0}
          icon={<Layers className="h-5 w-5" />}
          accent="indigo"
        />
        <StatsCard
          title="My Attendance"
          value={isLoading ? "..." : `${s?.attendanceRate ?? 0}%`}
          subtitle={`${s?.presentCount ?? 0} / ${s?.totalAttendanceClasses ?? 0} classes`}
          icon={<UserCheck className="h-5 w-5" />}
          accent="emerald"
        />
        <StatsCard
          title="Pending Fee"
          value={isLoading ? "..." : formatMoney(s?.pendingFee ?? 0, currency)}
          subtitle={`Paid: ${formatMoney(s?.paidFee ?? 0, currency)}`}
          icon={<CreditCard className="h-5 w-5" />}
          accent="amber"
        />
        <StatsCard
          title="Pending Leaves"
          value={isLoading ? "..." : s?.pendingLeaves ?? 0}
          icon={<CalendarOff className="h-5 w-5" />}
          accent="rose"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold">My Enrolled Batches</h2>
            <Link
              href={`/${tenant}/student/fees`}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              My Fees →
            </Link>
          </div>
          <div className="space-y-2.5">
            {(data?.enrollments ?? []).map((e) => (
              <div
                key={e.id}
                className="rounded-xl border border-border bg-background p-3 text-xs"
              >
                <p className="text-sm font-semibold">{e.batch.batch_name}</p>
                <p className="text-muted-foreground">
                  {e.batch.course.course_name} • {e.batch.venue?.venue_name ?? "TBD"}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Coaches:{" "}
                  {e.batch.batch_coaches.map((c) => c.coach.coach_name).join(", ") ||
                    "-"}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold">
              <CalendarDays className="h-4 w-4 text-indigo-500" /> My Classes
            </h2>
            <Link
              href={`/${tenant}/student/classes`}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              All Classes →
            </Link>
          </div>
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
