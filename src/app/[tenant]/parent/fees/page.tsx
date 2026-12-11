"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateTime } from "@/lib/timezone";
import type { ParentChildData } from "../dashboard/page";

export default function ParentChildrenFeesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const { data } = useQuery({
    queryKey: ["parent", tenant, "children"],
    queryFn: async () => {
      const res = await apiRequest<{ children: ParentChildData[] }>(
        `/api/tenant/${tenant}/parent/children`
      );
      return res.data;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Children Fees & Receipts"
        description="Fee balances and payment receipts across your connected children."
      />
      {(data?.children ?? []).map((child) => (
        <div key={child.id} className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-base font-bold">{child.std_name}</h2>
          {child.enrollments.map((en) => {
            const pending = Math.max(0, Number(en.net_amount) - Number(en.paid_amount));
            return (
              <div
                key={en.id}
                className="space-y-2 rounded-xl border border-border bg-background p-4 text-xs"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {en.batch.course.course_name} — {en.batch.batch_name}
                  </p>
                  <div className="flex gap-3">
                    <span>Net: {formatMoney(en.net_amount, currency)}</span>
                    <span className="text-emerald-600">
                      Paid: {formatMoney(en.paid_amount, currency)}
                    </span>
                    <span className="text-amber-600">
                      Pending: {formatMoney(pending, currency)}
                    </span>
                  </div>
                </div>
                {en.fee_transactions.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between border-t border-border pt-2"
                  >
                    <span>
                      {t.receipt_no} • {formatTenantDateTime(t.payment_date, tz)} (
                      {t.payment_method})
                    </span>
                    <div className="flex items-center gap-2">
                      <strong>{formatMoney(t.amount, currency)}</strong>
                      <StatusBadge value={t.transaction_type} />
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
