"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateTime } from "@/lib/timezone";

interface StudentFeeData {
  id: string;
  total_net_amount: number;
  total_paid_amount: number;
  total_pending_amount: number;
  enrollments: Array<{
    id: string;
    batch_name: string;
    course_name: string;
    net_amount: number;
    paid_amount: number;
    pending_amount: number;
    transactions: Array<{
      id: string;
      receipt_no: string;
      transaction_type: string;
      amount: string;
      payment_method: string;
      payment_date: string;
    }>;
  }>;
}

export default function StudentMyFeesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const { data } = useQuery({
    queryKey: ["student", tenant, "my-fees"],
    queryFn: () => apiRequest<StudentFeeData[]>(`/api/tenant/${tenant}/admin/fees`),
  });

  const info = data?.data?.[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Fees & Payment History"
        description="Inspect batch fee balances and payment receipts."
      />

      {!info ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No active fee enrollments found.
        </div>
      ) : (
        <div className="space-y-4">
          {info.enrollments.map((en) => (
            <div
              key={en.id}
              className="space-y-3 rounded-2xl border border-border bg-card p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">{en.batch_name}</h2>
                  <p className="text-xs text-muted-foreground">{en.course_name}</p>
                </div>
                <div className="flex gap-4 text-xs">
                  <span>
                    Net: <strong>{formatMoney(en.net_amount, currency)}</strong>
                  </span>
                  <span className="text-emerald-600">
                    Paid: <strong>{formatMoney(en.paid_amount, currency)}</strong>
                  </span>
                  <span className="text-amber-600">
                    Pending: <strong>{formatMoney(en.pending_amount, currency)}</strong>
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                {en.transactions.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-xs"
                  >
                    <div>
                      <p className="font-mono font-semibold">{t.receipt_no}</p>
                      <p className="text-muted-foreground">
                        {formatTenantDateTime(t.payment_date, tz)} • {t.payment_method}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold">
                        {formatMoney(t.amount, currency)}
                      </span>
                      <StatusBadge value={t.transaction_type} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
