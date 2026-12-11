"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateOnly } from "@/lib/timezone";

interface StudentDetail {
  id: string;
  std_name: string;
  std_photo: string | null;
  dob: string | null;
  gender: string | null;
  email: string;
  contact_no: string;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  status: number;
  enrollments: Array<{
    id: string;
    fee_plan: string;
    total_amount: string;
    offer_amount: string;
    net_amount: string;
    paid_amount: string;
    enrollment_status: string;
    batch: {
      batch_name: string;
      batch_type: string;
      course: { course_name: string; category: string };
      venue: { venue_name: string } | null;
    };
  }>;
  fee_transactions: Array<{
    id: string;
    receipt_no: string;
    transaction_type: string;
    amount: string;
    payment_method: string;
    payment_date: string;
    batch: { batch_name: string };
  }>;
  attendances: Array<{
    id: string;
    attendance_status: string;
    class_schedule: { title: string; schedule_date: string };
    batch: { batch_name: string };
  }>;
  parent_links: Array<{
    relationship: string;
    parent: { name: string; email: string; contact_no: string };
  }>;
}

export default function StudentDetailPage() {
  const { tenant, id } = useParams<{ tenant: string; id: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const { data: student, isLoading } = useQuery({
    queryKey: ["admin", tenant, "student-detail", id],
    queryFn: async () => {
      const res = await apiRequest<StudentDetail>(
        `/api/tenant/${tenant}/admin/students/${id}`
      );
      return res.data;
    },
  });

  if (isLoading || !student) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={student.std_name}
        description={`${student.email} • ${student.contact_no}`}
        backHref={`/${tenant}/admin/students`}
      />

      {/* Personal Details */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="mb-4 text-base font-bold">Personal Information</h2>
        <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Gender / DOB</p>
            <p className="font-medium">
              {student.gender ?? "-"} •{" "}
              {student.dob ? formatTenantDateOnly(student.dob, tz) : "-"}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Location</p>
            <p className="font-medium">
              {[student.address, student.city, student.state, student.country]
                .filter(Boolean)
                .join(", ") || "-"}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Connected Parents</p>
            <p className="font-medium">
              {student.parent_links
                .map((p) => `${p.parent.name} (${p.relationship})`)
                .join(", ") || "None"}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Account Status</p>
            <div className="mt-1">
              <StatusBadge value={student.status} />
            </div>
          </div>
        </div>
      </div>

      {/* Course / Batch & Fee Details */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="mb-3 text-base font-bold">
            Course &amp; Batch Enrollments
          </h2>
          <div className="space-y-3">
            {student.enrollments.map((e) => {
              const pending = Math.max(0, Number(e.net_amount) - Number(e.paid_amount));
              return (
                <div
                  key={e.id}
                  className="rounded-xl border border-border bg-background p-4 text-xs"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-sm font-bold">{e.batch.batch_name}</p>
                      <p className="text-muted-foreground">
                        {e.batch.course.course_name} • {e.batch.venue?.venue_name ?? "No venue"}
                      </p>
                    </div>
                    <StatusBadge value={pending === 0 ? "PAID" : "PENDING"} />
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-2">
                    <div>
                      <span className="text-muted-foreground">Net Fee:</span>{" "}
                      <strong>{formatMoney(e.net_amount, currency)}</strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Paid:</span>{" "}
                      <strong className="text-emerald-600">
                        {formatMoney(e.paid_amount, currency)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Pending:</span>{" "}
                      <strong className="text-amber-600">
                        {formatMoney(pending, currency)}
                      </strong>
                    </div>
                  </div>
                </div>
              );
            })}
            {student.enrollments.length === 0 && (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No batch enrollments yet.
              </p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="mb-3 text-base font-bold">Fee Transaction History</h2>
          <div className="space-y-2">
            {student.fee_transactions.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-xs"
              >
                <div>
                  <p className="font-semibold">
                    {tx.receipt_no} • {tx.batch.batch_name}
                  </p>
                  <p className="text-muted-foreground">
                    {formatTenantDateOnly(tx.payment_date, tz)} • {tx.payment_method}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold">{formatMoney(tx.amount, currency)}</p>
                  <StatusBadge value={tx.transaction_type} />
                </div>
              </div>
            ))}
            {student.fee_transactions.length === 0 && (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No fee transactions recorded.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
