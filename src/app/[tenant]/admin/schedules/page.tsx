"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Plus, Sparkles, Trash2 } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { formatTenantDateOnly } from "@/lib/timezone";

interface ScheduleRow {
  id: string;
  batch_id: string;
  course_id: string;
  syllabus_id: string | null;
  coach_id: string | null;
  venue_id: string | null;
  title: string;
  schedule_date: string;
  start_time: string;
  end_time: string;
  duration: number;
  session_status: "PENDING" | "COMPLETED" | "CANCELLED";
  notes: string | null;
  course: { id: string; course_name: string };
  batch: { id: string; batch_name: string };
  syllabus: { id: string; title: string; order_index: number } | null;
  coach: { id: string; coach_name: string } | null;
  venue: { id: string; venue_name: string } | null;
}

const EMPTY_SCHEDULE = {
  batch_id: "",
  course_id: "",
  syllabus_id: "",
  coach_id: "",
  venue_id: "",
  title: "",
  schedule_date: "",
  start_time: "07:00",
  end_time: "08:00",
  duration: 60,
  session_status: "PENDING",
  notes: "",
};

export default function SchedulesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [batchFilter, setBatchFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_SCHEDULE);
  const [deleteTarget, setDeleteTarget] = useState<ScheduleRow | null>(null);

  const { data: coursesRes } = useQuery({
    queryKey: ["admin", tenant, "sched-courses"],
    queryFn: () =>
      apiRequest<Array<{ id: string; course_name: string }>>(
        `/api/tenant/${tenant}/admin/courses?limit=100`
      ),
  });

  const { data: batchesRes } = useQuery({
    queryKey: ["admin", tenant, "sched-batches", courseFilter],
    queryFn: () => {
      const qs = buildQueryString({ limit: 100, course_id: courseFilter });
      return apiRequest<Array<{ id: string; batch_name: string; course_id: string }>>(
        `/api/tenant/${tenant}/admin/batches${qs}`
      );
    },
  });

  const { data: coachesRes } = useQuery({
    queryKey: ["admin", tenant, "sched-coaches"],
    queryFn: () =>
      apiRequest<Array<{ id: string; coach_name: string }>>(
        `/api/tenant/${tenant}/admin/coaches?limit=100`
      ),
  });

  const { data: syllabusRes } = useQuery({
    queryKey: ["admin", tenant, "sched-syllabus", form.course_id || courseFilter],
    queryFn: () => {
      const qs = buildQueryString({
        limit: 100,
        course_id: form.course_id || courseFilter,
      });
      return apiRequest<Array<{ id: string; title: string; order_index: number }>>(
        `/api/tenant/${tenant}/admin/syllabus${qs}`
      );
    },
  });

  const { data: venuesRes } = useQuery({
    queryKey: ["admin", tenant, "sched-venues"],
    queryFn: () =>
      apiRequest<Array<{ id: string; venue_name: string }>>(
        `/api/tenant/${tenant}/admin/venues?limit=100`
      ),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "schedules", { page, limit, search, courseFilter, batchFilter }],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        course_id: courseFilter,
        batch_id: batchFilter,
      });
      return apiRequest<ScheduleRow[]>(`/api/tenant/${tenant}/admin/schedules${qs}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (modalMode === "create") {
        return apiRequest(`/api/tenant/${tenant}/admin/schedules`, {
          method: "POST",
          body: JSON.stringify({ ...form, mode: "SINGLE" }),
        });
      }
      return apiRequest(`/api/tenant/${tenant}/admin/schedules/${editingId}`, {
        method: "PUT",
        body: JSON.stringify(form),
      });
    },
    onSuccess: async (res) => {
      toast({ title: "Schedule saved", description: res.message, variant: "success" });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "schedules"] });
    },
    onError: (err) => {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not save schedule",
        variant: "error",
      });
    },
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/admin/schedules`, {
        method: "POST",
        body: JSON.stringify({
          mode: "GENERATE_FROM_BATCH",
          batch_id: batchFilter,
        }),
      }),
    onSuccess: async (res) => {
      toast({ title: "Timetable generated", description: res.message, variant: "success" });
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "schedules"] });
    },
    onError: (err) => {
      toast({
        title: "Generation failed",
        description: err instanceof Error ? err.message : "Check batch pattern dates",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/schedules/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Class deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "schedules"] });
    },
  });

  const columns: DataTableColumn<ScheduleRow>[] = [
    {
      key: "date",
      header: "Date & Time",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">{formatTenantDateOnly(r.schedule_date, tz)}</p>
          <p className="font-mono text-muted-foreground">
            {r.start_time} – {r.end_time}
          </p>
        </div>
      ),
    },
    {
      key: "title",
      header: "Class & Syllabus",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.title}</p>
          <p className="text-xs text-muted-foreground">
            {r.syllabus ? `Unit #${r.syllabus.order_index}: ${r.syllabus.title}` : "Custom topic"}
          </p>
        </div>
      ),
    },
    {
      key: "batch",
      header: "Course & Batch",
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.course.course_name}</p>
          <p className="text-muted-foreground">{r.batch.batch_name}</p>
        </div>
      ),
    },
    {
      key: "coach",
      header: "Coach & Venue",
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.coach?.coach_name ?? "Unassigned"}</p>
          <p className="text-muted-foreground">{r.venue?.venue_name ?? "-"}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.session_status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) => (
        <div className="flex justify-end gap-1">
          <button
            type="button"
            onClick={() => {
              setModalMode("edit");
              setEditingId(r.id);
              setForm({
                batch_id: r.batch_id,
                course_id: r.course_id,
                syllabus_id: r.syllabus_id ?? "",
                coach_id: r.coach_id ?? "",
                venue_id: r.venue_id ?? "",
                title: r.title,
                schedule_date: r.schedule_date.slice(0, 10),
                start_time: r.start_time,
                end_time: r.end_time,
                duration: r.duration,
                session_status: r.session_status,
                notes: r.notes ?? "",
              });
              setModalOpen(true);
            }}
            className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-500/10"
          >
            <Edit className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(r)}
            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Schedule Management"
        description="Select a course and batch to view orderly class days, map syllabus topics, assign coaches, or generate timetable sessions."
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
        actions={
          <div className="flex flex-wrap gap-2">
            {batchFilter && (
              <button
                type="button"
                disabled={generateMutation.isPending}
                onClick={() => generateMutation.mutate()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-500/20 dark:text-indigo-400"
              >
                <Sparkles className="h-4 w-4" /> Auto-Generate Timetable
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setModalMode("create");
                setEditingId(null);
                setForm({
                  ...EMPTY_SCHEDULE,
                  course_id: courseFilter || coursesRes?.data?.[0]?.id || "",
                  batch_id: batchFilter || batchesRes?.data?.[0]?.id || "",
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" /> Assign Class Schedule
            </button>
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

      <FormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        mode={modalMode}
        title={modalMode === "create" ? "Assign Class Schedule" : "Edit Class Schedule"}
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        isSubmitting={saveMutation.isPending}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-medium">Batch *</label>
            <select
              required
              disabled={modalMode === "edit"}
              value={form.batch_id}
              onChange={(e) => {
                const chosen = batchesRes?.data?.find((b) => b.id === e.target.value);
                setForm((f) => ({
                  ...f,
                  batch_id: e.target.value,
                  course_id: chosen?.course_id ?? f.course_id,
                }));
              }}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="">Select Batch</option>
              {(batchesRes?.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Syllabus Topic</label>
            <select
              value={form.syllabus_id}
              onChange={(e) => {
                const s = syllabusRes?.data?.find((item) => item.id === e.target.value);
                setForm((f) => ({
                  ...f,
                  syllabus_id: e.target.value,
                  title: f.title || (s ? s.title : ""),
                }));
              }}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="">Optional Syllabus Unit</option>
              {(syllabusRes?.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  #{s.order_index} — {s.title}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label className="text-xs font-medium">Class Title *</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Assigned Coach</label>
            <select
              value={form.coach_id}
              onChange={(e) => setForm((f) => ({ ...f, coach_id: e.target.value }))}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="">Select Coach</option>
              {(coachesRes?.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.coach_name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Venue</label>
            <select
              value={form.venue_id}
              onChange={(e) => setForm((f) => ({ ...f, venue_id: e.target.value }))}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="">Default Batch Venue</option>
              {(venuesRes?.data ?? []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.venue_name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Date *</label>
            <input
              type="date"
              required
              value={form.schedule_date}
              onChange={(e) =>
                setForm((f) => ({ ...f, schedule_date: e.target.value }))
              }
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Start Time *</label>
              <input
                type="time"
                required
                value={form.start_time}
                onChange={(e) =>
                  setForm((f) => ({ ...f, start_time: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">End Time *</label>
              <input
                type="time"
                required
                value={form.end_time}
                onChange={(e) =>
                  setForm((f) => ({ ...f, end_time: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-2 text-sm"
              />
            </div>
          </div>
        </div>
      </FormModal>

      <DeleteConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        itemName={deleteTarget?.title}
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}
