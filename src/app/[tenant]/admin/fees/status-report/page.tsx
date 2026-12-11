"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatTenantDateOnly } from "@/lib/timezone";

interface FeeStatusRow {
  id: string;
  std_name: string;
  email: string;
  course_name: string;
  batch_name: string;
  total_amount: number;
  offer_amount: number;
  net_amount: number;
  paid_amount: number;
  pending_amount: number;
  fee_status: "COMPLETED" | "PARTIAL" | "PENDING";
  last_paid_date: string | null;
}

export default function FeeStatusReportsPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [batchFilter, setBatchFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { data: coursesRes } = useQuery({
    queryKey: ["fee-status", tenant, "courses"],
    queryFn: () =>
      apiRequest<Array<{ id: string; course_name: string }>>(
        `/api/tenant/${tenant}/admin/courses?limit=100`
      ),
  });

  const { data: batchesRes } = useQuery({
    queryKey: ["fee-status", tenant, "batches", courseFilter],
    queryFn: () => {
      const qs = buildQueryString({ limit: 100, course_id: courseFilter });
      return apiRequest<Array<{ id: string; batch_name: string }>>(
        `/api/tenant/${tenant}/admin/batches${qs}`
      );
    },
  });

  const { data, isLoading } = useQuery({
    queryKey: [
      "admin",
      tenant,
      "fee-status-report",
      { page, limit, search, courseFilter, batchFilter, statusFilter },
    ],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        course_id: courseFilter,
        batch_id: batchFilter,
        fee_status: statusFilter,
      });
      return apiRequest<FeeStatusRow[]>(
        `/api/tenant/${tenant}/admin/fees/status-report${qs}`
      );
    },
  });

  const columns: DataTableColumn<FeeStatusRow>[] = [
    {
      key: "student",
      header: "Student",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.std_name}</p>
          <p className="text-xs text-muted-foreground">
            {r.course_name} • {r.batch_name}
          </p>
        </div>
      ),
    },
    {
      key: "total",
      header: "Total",
      render: (r) => <span>{formatMoney(r.total_amount, currency)}</span>,
    },
    {
      key: "offer",
      header: "Offer",
      render: (r) => <span>{formatMoney(r.offer_amount, currency)}</span>,
    },
    {
      key: "paid",
      header: "Paid",
      render: (r) => (
        <span className="font-semibold text-emerald-600">
          {formatMoney(r.paid_amount, currency)}
        </span>
      ),
    },
    {
      key: "pending",
      header: "Pending",
      render: (r) => (
        <span className="font-semibold text-amber-600">
          {formatMoney(r.pending_amount, currency)}
        </span>
      ),
    },
    {
      key: "last_paid",
      header: "Last Paid Date",
      render: (r) => (
        <span className="text-xs">
          {r.last_paid_date ? formatTenantDateOnly(r.last_paid_date, tz) : "-"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.fee_status} />,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Fee Status Reports"
        description="Filter students by course, batch, and payment status (Completed, Partial, Pending)."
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
              value={courseFilter}
              onChange={(e) => {
                setCourseFilter(e.target.value);
                setBatchFilter("");
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">All Courses</option>
              {(coursesRes?.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.course_name}
                </option>
              ))}
            </select>
            <select
              value={batchFilter}
              onChange={(e) => {
                setBatchFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">All Batches</option>
              {(batchesRes?.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">All Fee Status</option>
              <option value="COMPLETED">Completed</option>
              <option value="PARTIAL">Partial</option>
              <option value="PENDING">Pending</option>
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
