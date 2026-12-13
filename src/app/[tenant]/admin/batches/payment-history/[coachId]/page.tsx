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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney, formatTenantDateOnly } from "@/lib/timezone";

interface CoachDetailResponse {
  coach: {
    id: string;
    coach_name: string;
    email: string;
    salary_mode: string;
    salary_amount: string;
  };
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

export default function SingleCoachPaymentDetailPage() {
  const { tenant, coachId } = useParams<{ tenant: string; coachId: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "coach-payment-detail", coachId, startDate, endDate],
    queryFn: async () => {
      const qs = buildQueryString({ start_date: startDate, end_date: endDate });
      const res = await apiRequest<CoachDetailResponse>(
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
        title={`${data.coach.coach_name} — Payment Statement`}
        description={`${data.coach.email} • Mode: ${data.coach.salary_mode} (${formatMoney(
          data.coach.salary_amount,
          currency
        )})`}
        backHref={`/${tenant}/admin/batches/payment-history`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 w-auto text-xs"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 w-auto text-xs"
            />
            {(startDate || endDate) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setStartDate("");
                  setEndDate("");
                }}
              >
                Reset
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          title="Classes (Completed / Total)"
          value={`${data.summary.completed_classes} / ${data.summary.total_classes}`}
          accent="indigo"
        />
        <StatsCard
          title="Total Accrued"
          value={formatMoney(data.summary.total_amount, currency)}
          accent="indigo"
        />
        <StatsCard
          title="Total Paid"
          value={formatMoney(data.summary.total_paid, currency)}
          accent="emerald"
        />
        <StatsCard
          title="Total Pending"
          value={formatMoney(data.summary.total_pending, currency)}
          accent="amber"
        />
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="mb-4 text-base font-bold">Classes in Date Range</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sl. No</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Class</TableHead>
              <TableHead>Course / Batch</TableHead>
              <TableHead>Time</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.classes.map((cls, idx) => (
              <TableRow key={cls.id}>
                <TableCell className="font-mono text-xs">{idx + 1}</TableCell>
                <TableCell className="text-xs">
                  {formatTenantDateOnly(cls.schedule_date, tz)}
                </TableCell>
                <TableCell className="font-medium">{cls.title}</TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {cls.course.course_name} • {cls.batch.batch_name}
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {cls.start_time} – {cls.end_time}
                </TableCell>
                <TableCell>
                  <StatusBadge value={cls.session_status} />
                </TableCell>
              </TableRow>
            ))}
            {data.classes.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-8 text-center text-xs text-muted-foreground"
                >
                  No classes found in the selected date range.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
