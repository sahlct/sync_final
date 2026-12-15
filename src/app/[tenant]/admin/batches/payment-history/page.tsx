"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { CloudImage } from "@/components/ui/CloudImage";
import { formatMoney } from "@/lib/timezone";

interface CoachHistoryRow {
  id: string;
  coach_name: string;
  coach_photo: string | null;
  email: string;
  contact_no: string;
  salary_mode: string;
  total_class: number;
  total_amount: number;
  total_paid: number;
  total_not_paid: number;
}

export default function CoachPaymentHistoryPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const currency = session?.tenant?.currency ?? "USD";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "coach-payment-history", { page, limit, search }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit, search });
      return apiRequest<CoachHistoryRow[]>(
        `/api/tenant/${tenant}/admin/batches/payment-history${qs}`
      );
    },
  });

  const columns: DataTableColumn<CoachHistoryRow>[] = [
    {
      key: "coach",
      header: "Coach",
      render: (r) => (
        <div className="flex items-center gap-2.5">
          {r.coach_photo ? (
            <CloudImage
              src={r.coach_photo}
              alt={r.coach_name}
              width={64}
              height={64}
              className="h-8 w-8 shrink-0 rounded-xl object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-[10px] font-bold text-emerald-600">
              {r.coach_name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <p className="font-semibold">{r.coach_name}</p>
            <p className="text-xs text-muted-foreground">
              {r.email} • {r.salary_mode}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "total_class",
      header: "Total Classes",
      render: (r) => <span className="font-semibold">{r.total_class}</span>,
    },
    {
      key: "total_amount",
      header: "Total Amount",
      render: (r) => (
        <span className="font-semibold">{formatMoney(r.total_amount, currency)}</span>
      ),
    },
    {
      key: "total_paid",
      header: "Total Paid",
      render: (r) => (
        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
          {formatMoney(r.total_paid, currency)}
        </span>
      ),
    },
    {
      key: "total_not_paid",
      header: "Total Not Paid",
      render: (r) => (
        <span className="font-semibold text-amber-600 dark:text-amber-400">
          {formatMoney(r.total_not_paid, currency)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Action",
      className: "text-right",
      render: (r) => (
        <Link
          href={`/${tenant}/admin/batches/payment-history/${r.id}`}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-500/20 dark:text-indigo-400"
        >
          <Eye className="h-3.5 w-3.5" /> View
        </Link>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Coach Payment History"
        description="Summary of total classes taught, accrued amounts, paid totals, and unpaid balances per coach."
      />

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        page={page}
        limit={limit}
        total={data?.meta?.total ?? 0}
        totalPages={data?.meta?.totalPages ?? 1}
        onPageChange={setPage}
        onLimitChange={(n) => {
          setLimit(n);
          setPage(1);
        }}
      />
    </div>
  );
}
