"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateTime } from "@/lib/timezone";

interface CollectionRow {
  id: string;
  receipt_no: string;
  transaction_type: string;
  amount: string;
  fee_plan: string | null;
  payment_method: string;
  gateway: string | null;
  payment_date: string;
  refund_reason: string | null;
  student: { std_name: string; email: string };
  batch: { batch_name: string; course: { course_name: string } };
}

export default function FeeCollectionReportPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [txType, setTxType] = useState("");
  const [method, setMethod] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "fee-collection", { page, limit, search, txType, method }],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        transaction_type: txType,
        payment_method: method,
      });
      return apiRequest<CollectionRow[]>(
        `/api/tenant/${tenant}/admin/fees/collection-report${qs}`
      );
    },
  });

  const columns: DataTableColumn<CollectionRow>[] = [
    {
      key: "receipt",
      header: "Receipt & Date",
      render: (r) => (
        <div className="text-xs">
          <p className="font-mono font-bold">{r.receipt_no}</p>
          <p className="text-muted-foreground">
            {formatTenantDateTime(r.payment_date, tz)}
          </p>
        </div>
      ),
    },
    {
      key: "student",
      header: "Student",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">{r.student.std_name}</p>
          <p className="text-muted-foreground">{r.student.email}</p>
        </div>
      ),
    },
    {
      key: "batch",
      header: "Course & Batch",
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.batch.course.course_name}</p>
          <p className="text-muted-foreground">{r.batch.batch_name}</p>
        </div>
      ),
    },
    {
      key: "method",
      header: "Method & Gateway",
      render: (r) => (
        <div className="text-xs capitalize">
          <p className="font-medium">{r.payment_method}</p>
          <p className="text-muted-foreground">{r.gateway ?? "manual"}</p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      render: (r) => (
        <span className="font-bold">{formatMoney(r.amount, currency)}</span>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (r) => <StatusBadge value={r.transaction_type} />,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Fee Collection Report"
        description="Chronological stream of every individual payment and refund transaction."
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
        filters={
          <div className="flex flex-wrap gap-2">
            <select
              value={txType}
              onChange={(e) => {
                setTxType(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">All Types</option>
              <option value="PAYMENT">Payments</option>
              <option value="REFUND">Refunds</option>
            </select>
            <select
              value={method}
              onChange={(e) => {
                setMethod(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">All Methods</option>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="emailmoney">Email Money</option>
            </select>
          </div>
        }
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
