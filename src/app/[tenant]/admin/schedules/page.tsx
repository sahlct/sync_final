"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/select";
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
  const [revertConfirmOpen, setRevertConfirmOpen] = useState(false);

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
      apiRequest<Array<{ id: string; coach_name: string; email: string }>>(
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
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "batches"] });
    },
    onError: (err) => {
      toast({
        title: "Generation failed",
        description: err instanceof Error ? err.message : "Check batch pattern dates",
        variant: "error",
      });
    },
  });

  const revertMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/admin/schedules`, {
        method: "POST",
        body: JSON.stringify({
          mode: "REVERT_AUTO_GENERATED",
          batch_id: batchFilter,
        }),
      }),
    onSuccess: async (res) => {
      toast({ title: "Timetable reverted", description: res.message, variant: "success" });
      setRevertConfirmOpen(false);
      setPage(1);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "schedules"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "batches"] });
    },
    onError: (err) => {
      toast({
        title: "Revert failed",
        description: err instanceof Error ? err.message : "Could not revert schedules",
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
            className="cursor-pointer rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-500/10"
          >
            <Edit className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(r)}
            className="cursor-pointer rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10"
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
            <AppSelect
              value={courseFilter}
              onValueChange={(val) => {
                setCourseFilter(val);
                setBatchFilter("");
                setPage(1);
              }}
              options={[
                { value: "", label: "All Courses" },
                ...(coursesRes?.data ?? []).map((c) => ({
                  value: c.id,
                  label: c.course_name,
                })),
              ]}
              className="w-44"
            />
            <AppSelect
              value={batchFilter}
              onValueChange={(val) => {
                setBatchFilter(val);
                setPage(1);
              }}
              options={[
                { value: "", label: "All Batches" },
                ...(batchesRes?.data ?? []).map((b) => ({
                  value: b.id,
                  label: b.batch_name,
                })),
              ]}
              className="w-44"
            />
          </div>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {batchFilter &&
              (Number(data?.meta?.autoGeneratedCount ?? 0) > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={revertMutation.isPending}
                  onClick={() => setRevertConfirmOpen(true)}
                  className="cursor-pointer border-rose-500/30 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
                >
                  <RotateCcw className="h-4 w-4" /> Revert Auto-Generated (
                  {Number(data?.meta?.autoGeneratedCount ?? 0)})
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={generateMutation.isPending}
                  onClick={() => generateMutation.mutate()}
                  className="cursor-pointer border-indigo-500/30 bg-indigo-500/10 text-indigo-600 hover:bg-indigo-500/20 dark:text-indigo-400"
                >
                  <Sparkles className="h-4 w-4" /> Auto-Generate Timetable
                </Button>
              ))}
            <Button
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
            >
              <Plus className="h-4 w-4" /> Assign Class Schedule
            </Button>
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
          <div className="space-y-1.5">
            <Label>Batch *</Label>
            <AppSelect
              disabled={modalMode === "edit"}
              value={form.batch_id}
              onValueChange={(val) => {
                const chosen = batchesRes?.data?.find((b) => b.id === val);
                setForm((f) => ({
                  ...f,
                  batch_id: val,
                  course_id: chosen?.course_id ?? f.course_id,
                }));
              }}
              options={[
                { value: "", label: "Select Batch" },
                ...(batchesRes?.data ?? []).map((b) => ({
                  value: b.id,
                  label: b.batch_name,
                })),
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Syllabus Topic</Label>
            <AppSelect
              value={form.syllabus_id}
              onValueChange={(val) => {
                const s = syllabusRes?.data?.find((item) => item.id === val);
                setForm((f) => ({
                  ...f,
                  syllabus_id: val,
                  title: f.title || (s ? s.title : ""),
                }));
              }}
              options={[
                { value: "", label: "Optional Syllabus Unit" },
                ...(syllabusRes?.data ?? []).map((s) => ({
                  value: s.id,
                  label: `#${s.order_index} — ${s.title}`,
                })),
              ]}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Class Title *</Label>
            <Input
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Assigned Coach</Label>
            <AppSelect
              value={form.coach_id}
              onValueChange={(val) => setForm((f) => ({ ...f, coach_id: val }))}
              options={[
                { value: "", label: "Select Coach" },
                ...(coachesRes?.data ?? []).map((c) => ({
                  value: c.id,
                  label: `${c.coach_name} (${c.email})`,
                })),
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Venue</Label>
            <AppSelect
              value={form.venue_id}
              onValueChange={(val) => setForm((f) => ({ ...f, venue_id: val }))}
              options={[
                { value: "", label: "Default Batch Venue" },
                ...(venuesRes?.data ?? []).map((v) => ({
                  value: v.id,
                  label: v.venue_name,
                })),
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Date *</Label>
            <Input
              type="date"
              required
              value={form.schedule_date}
              onChange={(e) =>
                setForm((f) => ({ ...f, schedule_date: e.target.value }))
              }
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label>Start Time *</Label>
              <Input
                type="time"
                required
                value={form.start_time}
                onChange={(e) =>
                  setForm((f) => ({ ...f, start_time: e.target.value }))
                }
                className="px-2"
              />
            </div>
            <div className="space-y-1.5">
              <Label>End Time *</Label>
              <Input
                type="time"
                required
                value={form.end_time}
                onChange={(e) =>
                  setForm((f) => ({ ...f, end_time: e.target.value }))
                }
                className="px-2"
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

      <DeleteConfirmModal
        open={revertConfirmOpen}
        onClose={() => setRevertConfirmOpen(false)}
        onConfirm={() => revertMutation.mutate()}
        title="Revert Auto-Generated Timetable"
        itemName={
          batchesRes?.data?.find((b) => b.id === batchFilter)?.batch_name ??
          "Selected Batch"
        }
        description={`This will remove all ${Number(
          data?.meta?.autoGeneratedCount ?? 0
        )} pending auto-generated class schedule(s) for this batch. Completed sessions or sessions with attendance/payouts are preserved, and you can re-generate again afterward.`}
        confirmLabel="Revert Auto-Generated"
        isDeleting={revertMutation.isPending}
      />
    </div>
  );
}
