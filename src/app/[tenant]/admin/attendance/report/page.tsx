"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";

interface AttendanceReportRow {
  id: string;
  std_name: string;
  email: string;
  course_name: string;
  batch_name: string;
  total_class: number;
  present: number;
  absent: number;
  present_percentage: number;
}

export default function AttendanceReportPage() {
  const { tenant } = useParams<{ tenant: string }>();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [batchFilter, setBatchFilter] = useState("");

  const { data: coursesRes } = useQuery({
    queryKey: ["att-report", tenant, "courses"],
    queryFn: () =>
      apiRequest<Array<{ id: string; course_name: string }>>(
        `/api/tenant/${tenant}/admin/courses?limit=100`
      ),
  });

  const { data: batchesRes } = useQuery({
    queryKey: ["att-report", tenant, "batches", courseFilter],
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
      "attendance-report",
      { page, limit, search, courseFilter, batchFilter },
    ],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        course_id: courseFilter,
        batch_id: batchFilter,
      });
      return apiRequest<AttendanceReportRow[]>(
        `/api/tenant/${tenant}/admin/attendance/report${qs}`
      );
    },
  });

  const columns: DataTableColumn<AttendanceReportRow>[] = [
    {
      key: "student",
      header: "Student",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.std_name}</p>
          <p className="text-xs text-muted-foreground">{r.email}</p>
        </div>
      ),
    },
    {
      key: "course_batch",
      header: "Course & Batch",
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.course_name}</p>
          <p className="text-muted-foreground">{r.batch_name}</p>
        </div>
      ),
    },
    {
      key: "total_class",
      header: "Total Classes",
      render: (r) => <span className="font-semibold">{r.total_class}</span>,
    },
    {
      key: "present",
      header: "Present",
      render: (r) => (
        <span className="font-semibold text-emerald-600">{r.present}</span>
      ),
    },
    {
      key: "absent",
      header: "Absent",
      render: (r) => <span className="font-semibold text-rose-600">{r.absent}</span>,
    },
    {
      key: "pct",
      header: "Present %",
      render: (r) => (
        <div className="flex items-center gap-2">
          <div className="h-2 w-20 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-emerald-500"
              style={{ width: `${Math.min(100, r.present_percentage)}%` }}
            />
          </div>
          <span className="font-mono text-xs font-bold">
            {r.present_percentage}%
          </span>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Attendance Report"
        description="Student attendance statistics per course and batch including total classes, present, absent, and percentage."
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
