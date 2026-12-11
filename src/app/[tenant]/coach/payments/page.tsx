"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatsCard } from "@/components/ui/StatsCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateOnly } from "@/lib/timezone";

interface CoachPaymentDetailResponse {
  summary: {
    total_classes: number;
    completed_classes: number;
    total_amount: number;
    total_paid: number;
    total_pending: number;
  };
  classes: Array<{
    id: string;
    title: string;
    schedule_date: string;
    start_time: string;
    end_time: string;
    session_status: string;
    batch: { batch_name: string };
    course: { course_name: string };
  }>;
}

export default function CoachMyPaymentsPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const coachId = session?.profileIds.coachId;
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["coach", tenant, "my-payments", coachId, startDate, endDate],
    enabled: !!coachId,
    queryFn: async () => {
      const qs = buildQueryString({ start_date: startDate, end_date: endDate });
      const res = await apiRequest<CoachPaymentDetailResponse>(
        `/api/tenant/${tenant}/admin/batches/payment-history/${coachId}${qs}`
      );
      return res.data;
    },
  });

  if (isLoading || !data) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Payment History"
        description="Track your completed classes, accrued earnings, paid disbursements, and pending payouts."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 rounded-xl border border-border bg-card px-3 text-xs"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 rounded-xl border border-border bg-card px-3 text-xs"
            />
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          title="Completed / Total Classes"
          value={`${data.summary.completed_classes} / ${data.summary.total_classes}`}
          accent="indigo"
        />
        <StatsCard
          title="Total Earnings"
          value={formatMoney(data.summary.total_amount, currency)}
          accent="indigo"
        />
        <StatsCard
          title="Paid"
          value={formatMoney(data.summary.total_paid, currency)}
          accent="emerald"
        />
        <StatsCard
          title="Pending"
          value={formatMoney(data.summary.total_pending, currency)}
          accent="amber"
        />
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="mb-3 text-base font-bold">Classes Log</h2>
        <div className="space-y-2">
          {data.classes.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-xs"
            >
              <div>
                <p className="font-semibold">{c.title}</p>
                <p className="text-muted-foreground">
                  {formatTenantDateOnly(c.schedule_date, tz)} • {c.start_time}–
                  {c.end_time} • {c.batch.batch_name}
                </p>
              </div>
              <StatusBadge value={c.session_status} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
