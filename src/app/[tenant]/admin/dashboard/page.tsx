"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  Layers,
  MapPin,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatsCard } from "@/components/ui/StatsCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateTime } from "@/lib/timezone";

interface AdminDashboardResponse {
  stats: {
    coursesCount: number;
    batchesCount: number;
    studentsCount: number;
    coachesCount: number;
    parentsCount: number;
    venuesCount: number;
    pendingRegsCount: number;
    pendingLeavesCount: number;
    netRevenue: number;
    totalCollected: number;
  };
  todayClasses: Array<{
    id: string;
    title: string;
    start_time: string;
    end_time: string;
    session_status: string;
    batch: { batch_name: string };
    course: { course_name: string };
    coach: { coach_name: string } | null;
    venue: { venue_name: string } | null;
  }>;
  recentPayments: Array<{
    id: string;
    receipt_no: string;
    transaction_type: string;
    amount: string;
    payment_method: string;
    payment_date: string;
    student: { std_name: string };
    batch: { batch_name: string };
  }>;
}

export default function AdminDashboardPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "dashboard"],
    queryFn: async () => {
      const res = await apiRequest<AdminDashboardResponse>(
        `/api/tenant/${tenant}/admin/dashboard`
      );
      return res.data;
    },
  });

  const s = data?.stats;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${session?.tenant?.name ?? "Academy"} Dashboard`}
        description="Real-time overview of courses, batches, students, schedules, and collections."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/${tenant}/admin/batches`}
              className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted"
            >
              Manage Batches
            </Link>
            <Link
              href={`/${tenant}/admin/fees`}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Record Fee
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-4">
        <StatsCard
          title="Students"
          value={isLoading ? "..." : s?.studentsCount ?? 0}
          subtitle={`${s?.parentsCount ?? 0} linked parents`}
          icon={<GraduationCap className="h-5 w-5" />}
          accent="indigo"
        />
        <StatsCard
          title="Courses & Batches"
          value={isLoading ? "..." : `${s?.coursesCount ?? 0} / ${s?.batchesCount ?? 0}`}
          subtitle={`${s?.venuesCount ?? 0} active venues`}
          icon={<Layers className="h-5 w-5" />}
          accent="emerald"
        />
        <StatsCard
          title="Coaches"
          value={isLoading ? "..." : s?.coachesCount ?? 0}
          subtitle={`${s?.pendingRegsCount ?? 0} reg requests • ${s?.pendingLeavesCount ?? 0} leaves`}
          icon={<Award className="h-5 w-5" />}
          accent="amber"
        />
        <StatsCard
          title="Net Fee Revenue"
          value={isLoading ? "..." : formatMoney(s?.netRevenue ?? 0, currency)}
          subtitle={`Gross collected: ${formatMoney(s?.totalCollected ?? 0, currency)}`}
          icon={<CreditCard className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Today's Classes */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-indigo-500" />
              <h2 className="text-base font-bold">Today&apos;s Class Timetable</h2>
            </div>
            <Link
              href={`/${tenant}/admin/batches/timetable-report`}
              className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Full Report →
            </Link>
          </div>
          {(data?.todayClasses ?? []).length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No classes scheduled for today ({tz}).
            </p>
          ) : (
            <div className="space-y-2.5">
              {data!.todayClasses.map((cls) => (
                <div
                  key={cls.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{cls.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {cls.course.course_name} • {cls.batch.batch_name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {cls.start_time} – {cls.end_time}
                      {cls.coach ? ` • ${cls.coach.coach_name}` : ""}
                      {cls.venue ? ` • ${cls.venue.venue_name}` : ""}
                    </p>
                  </div>
                  <StatusBadge value={cls.session_status} />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Fee Transactions */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-emerald-500" />
              <h2 className="text-base font-bold">Recent Fee Collections</h2>
            </div>
            <Link
              href={`/${tenant}/admin/fees/collection-report`}
              className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              View Report →
            </Link>
          </div>
          {(data?.recentPayments ?? []).length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No recent fee transactions recorded.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data!.recentPayments.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {tx.student.std_name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {tx.batch.batch_name} • {tx.receipt_no} ({tx.payment_method})
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatTenantDateTime(tx.payment_date, tz)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold">
                      {formatMoney(tx.amount, currency)}
                    </p>
                    <StatusBadge value={tx.transaction_type} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Action Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Courses & Syllabus", href: `/${tenant}/admin/courses`, icon: BookOpen },
          { label: "Registration Queue", href: `/${tenant}/admin/students/registrations`, icon: ClipboardCheck },
          { label: "Daily Attendance", href: `/${tenant}/admin/attendance`, icon: GraduationCap },
          { label: "Venues & Turfs", href: `/${tenant}/admin/venues`, icon: MapPin },
        ].map((item) => (
          <Link
            key={item.label}
            href={item.href}
            className="flex items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-xs font-semibold transition hover:border-indigo-500 hover:bg-indigo-500/5"
          >
            <item.icon className="h-4 w-4 text-indigo-500" />
            <span>{item.label}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
