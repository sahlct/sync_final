"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateOnly } from "@/lib/timezone";

interface ParentDetailData {
  id: string;
  name: string;
  email: string;
  contact_no: string;
  address: string | null;
  children_links: Array<{
    relationship: string;
    student: {
      id: string;
      std_name: string;
      email: string;
      enrollments: Array<{
        id: string;
        net_amount: string;
        paid_amount: string;
        batch: {
          batch_name: string;
          course: { course_name: string };
          venue: { venue_name: string } | null;
        };
      }>;
      attendances: Array<{
        id: string;
        attendance_status: string;
        class_schedule: { title: string; schedule_date: string };
      }>;
      fee_transactions: Array<{
        id: string;
        receipt_no: string;
        transaction_type: string;
        amount: string;
        payment_date: string;
        batch: { batch_name: string };
      }>;
    };
  }>;
}

export default function ParentDetailPage() {
  const { tenant, id } = useParams<{ tenant: string; id: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const { data: parent, isLoading } = useQuery({
    queryKey: ["admin", tenant, "parent-detail", id],
    queryFn: async () => {
      const res = await apiRequest<ParentDetailData>(
        `/api/tenant/${tenant}/admin/parents/${id}`
      );
      return res.data;
    },
  });

  if (isLoading || !parent) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={parent.name}
        description={`${parent.email} • ${parent.contact_no}`}
        backHref={`/${tenant}/admin/parents`}
      />

      {parent.children_links.map((link) => {
        const s = link.student;
        return (
          <div
            key={s.id}
            className="space-y-4 rounded-2xl border border-border bg-card p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <h2 className="text-lg font-bold">{s.std_name}</h2>
                <p className="text-xs text-muted-foreground">
                  {link.relationship} • {s.email}
                </p>
              </div>
              <span className="rounded-lg bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                {s.enrollments.length} Active Enrollments
              </span>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase text-muted-foreground">
                  Courses, Batches &amp; Fee Status
                </h3>
                {s.enrollments.map((e) => (
                  <div
                    key={e.id}
                    className="rounded-xl border border-border bg-background p-3 text-xs"
                  >
                    <p className="font-semibold">
                      {e.batch.course.course_name} — {e.batch.batch_name}
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      Paid {formatMoney(e.paid_amount, currency)} /{" "}
                      {formatMoney(e.net_amount, currency)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase text-muted-foreground">
                  Recent Attendance &amp; Payments
                </h3>
                {s.attendances.slice(0, 5).map((a) => (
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
        );
      })}
    </div>
  );
}
