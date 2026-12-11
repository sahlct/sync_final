"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CreditCard, UserCheck, Users } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatsCard } from "@/components/ui/StatsCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateOnly } from "@/lib/timezone";

export interface ParentChildData {
  id: string;
  relationship: string;
  std_name: string;
  email: string;
  contact_no: string;
  enrollments: Array<{
    id: string;
    net_amount: string;
    paid_amount: string;
    batch: {
      batch_name: string;
      course: { course_name: string };
      venue: { venue_name: string } | null;
      class_schedules: Array<{
        id: string;
        title: string;
        schedule_date: string;
        start_time: string;
        end_time: string;
        session_status: string;
        coach: { coach_name: string } | null;
      }>;
    };
    fee_transactions: Array<{
      id: string;
      receipt_no: string;
      transaction_type: string;
      amount: string;
      payment_method: string;
      payment_date: string;
    }>;
  }>;
  attendances: Array<{
    id: string;
    attendance_status: string;
    batch: { batch_name: string };
    class_schedule: { title: string; schedule_date: string };
  }>;
}

export default function ParentDashboardPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const { data, isLoading } = useQuery({
    queryKey: ["parent", tenant, "children"],
    queryFn: async () => {
      const res = await apiRequest<{ children: ParentChildData[] }>(
        `/api/tenant/${tenant}/parent/children`
      );
      return res.data;
    },
  });

  const children = data?.children ?? [];
  const totalBatches = children.reduce((a, c) => a + c.enrollments.length, 0);
  const totalNet = children.reduce(
    (a, c) => a + c.enrollments.reduce((b, e) => b + Number(e.net_amount), 0),
    0
  );
  const totalPaid = children.reduce(
    (a, c) => a + c.enrollments.reduce((b, e) => b + Number(e.paid_amount), 0),
    0
  );
  const allAtt = children.flatMap((c) => c.attendances);
  const presentAtt = allAtt.filter(
    (a) => a.attendance_status === "PRESENT" || a.attendance_status === "LATE"
  ).length;
  const attPct = allAtt.length ? Math.round((presentAtt / allAtt.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Parent Portal — ${session?.user.full_name ?? ""}`}
        description="Monitor your connected children's classes, attendance, fees, and VisionLoop meetings."
        actions={
          <Link
            href={`/${tenant}/parent/children`}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            View Connected Children
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          title="Connected Children"
          value={isLoading ? "..." : children.length}
          icon={<Users className="h-5 w-5" />}
          accent="indigo"
        />
        <StatsCard
          title="Active Enrollments"
          value={isLoading ? "..." : totalBatches}
          icon={<CalendarDays className="h-5 w-5" />}
          accent="emerald"
        />
        <StatsCard
          title="Average Attendance"
          value={isLoading ? "..." : `${attPct}%`}
          icon={<UserCheck className="h-5 w-5" />}
          accent="emerald"
        />
        <StatsCard
          title="Pending Fee Balance"
          value={isLoading ? "..." : formatMoney(Math.max(0, totalNet - totalPaid), currency)}
          subtitle={`Paid: ${formatMoney(totalPaid, currency)}`}
          icon={<CreditCard className="h-5 w-5" />}
          accent="amber"
        />
      </div>

      <div className="space-y-4">
        {children.map((child) => (
          <div
            key={child.id}
            className="rounded-2xl border border-border bg-card p-5 shadow-xs"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <h2 className="text-base font-bold">{child.std_name}</h2>
                <p className="text-xs text-muted-foreground">
                  {child.relationship} • {child.email}
                </p>
              </div>
              <span className="rounded-lg bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                {child.enrollments.length} Batches
              </span>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase text-muted-foreground">
                  Upcoming Classes
                </p>
                {child.enrollments
                  .flatMap((e) => e.batch.class_schedules)
                  .slice(0, 4)
                  .map((cls) => (
                    <div
                      key={cls.id}
                      className="flex items-center justify-between rounded-xl border border-border bg-background p-2.5 text-xs"
                    >
                      <span>
                        {cls.title} ({formatTenantDateOnly(cls.schedule_date, tz)})
                      </span>
                      <StatusBadge value={cls.session_status} />
                    </div>
                  ))}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase text-muted-foreground">
                  Recent Attendance
                </p>
                {child.attendances.slice(0, 4).map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-xl border border-border bg-background p-2.5 text-xs"
                  >
                    <span>
                      {a.class_schedule.title} (
                      {formatTenantDateOnly(a.class_schedule.schedule_date, tz)})
                    </span>
                    <StatusBadge value={a.attendance_status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
