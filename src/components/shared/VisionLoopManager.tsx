"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus, Trash2, Video } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { formatTenantDateTime } from "@/lib/timezone";

interface MeetingRow {
  id: string;
  title: string;
  description: string | null;
  room_code: string;
  scheduled_start: string;
  scheduled_end: string | null;
  allow_parents: boolean;
  meeting_status: string;
  batch: {
    id: string;
    batch_name: string;
    course: { id: string; course_name: string };
  };
  host_user: { id: string; full_name: string };
}

export function VisionLoopManager() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";
  const portalLower = session?.activePortal.toLowerCase() ?? "admin";
  const canCreate =
    session?.activePortal === "ADMIN" || session?.activePortal === "COACH";
  const canDelete = session?.activePortal === "ADMIN";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MeetingRow | null>(null);
  const [form, setForm] = useState({
    batch_id: "",
    title: "",
    description: "",
    scheduled_start: "",
    scheduled_end: "",
    allow_parents: false,
  });

  const { data: batchesRes } = useQuery({
    queryKey: ["visionloop", tenant, "batches"],
    enabled: canCreate,
    queryFn: () =>
      apiRequest<Array<{ id: string; batch_name: string }>>(
        `/api/tenant/${tenant}/admin/batches?limit=100`
      ),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["visionloop", tenant, { page, limit, search }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit, search });
      return apiRequest<MeetingRow[]>(`/api/tenant/${tenant}/visionloop${qs}`);
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/visionloop`, {
        method: "POST",
        body: JSON.stringify(form),
      }),
    onSuccess: async (res) => {
      toast({ title: "Meeting scheduled", description: res.message, variant: "success" });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["visionloop", tenant] });
    },
    onError: (err) => {
      toast({
        title: "Failed",
        description: err instanceof Error ? err.message : "Could not schedule meeting",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/tenant/${tenant}/visionloop/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Meeting deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["visionloop", tenant] });
    },
  });

  const columns: DataTableColumn<MeetingRow>[] = [
    {
      key: "meeting",
      header: "VisionLoop Session",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.title}</p>
          <p className="font-mono text-xs text-muted-foreground">{r.room_code}</p>
        </div>
      ),
    },
    {
      key: "batch",
      header: "Assigned Batch",
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.batch.batch_name}</p>
          <p className="text-muted-foreground">{r.batch.course.course_name}</p>
        </div>
      ),
    },
    {
      key: "schedule",
      header: "Scheduled Start",
      render: (r) => (
        <div className="text-xs">
          <p>{formatTenantDateTime(r.scheduled_start, tz)}</p>
          <p className="text-muted-foreground">Host: {r.host_user.full_name}</p>
        </div>
      ),
    },
    {
      key: "parents",
      header: "Parents Access",
      render: (r) => (
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            r.allow_parents
              ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
              : "bg-muted text-muted-foreground"
          }`}
        >
          {r.allow_parents ? "Parents Allowed" : "Coaches & Students Only"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.meeting_status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          <Link
            href={`/${tenant}/${portalLower}/visionloop/room/${r.room_code}`}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Video className="h-3.5 w-3.5" /> Join Room{" "}
            <ExternalLink className="h-3 w-3" />
          </Link>
          {canDelete && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="VisionLoop Video Meetings"
        description="Host and join interactive video sessions assigned to batches, with optional parent join access."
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
        actions={
          canCreate ? (
            <button
              type="button"
              onClick={() => {
                setForm({
                  batch_id: batchesRes?.data?.[0]?.id ?? "",
                  title: "",
                  description: "",
                  scheduled_start: "",
                  scheduled_end: "",
                  allow_parents: false,
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" /> Create Meeting
            </button>
          ) : undefined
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
        mode="create"
        title="Schedule VisionLoop Meeting"
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
        isSubmitting={createMutation.isPending}
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Assign Batch *</label>
            <select
              required
              value={form.batch_id}
              onChange={(e) => setForm((f) => ({ ...f, batch_id: e.target.value }))}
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
            <label className="text-xs font-medium">Meeting Title *</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Tactical Video Analysis & Parent Review"
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Start Time *</label>
              <input
                type="datetime-local"
                required
                value={form.scheduled_start}
                onChange={(e) =>
                  setForm((f) => ({ ...f, scheduled_start: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">End Time</label>
              <input
                type="datetime-local"
                value={form.scheduled_end}
                onChange={(e) =>
                  setForm((f) => ({ ...f, scheduled_end: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Agenda / Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
              className="w-full rounded-xl border border-border bg-background p-3 text-sm"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-background p-3 text-xs font-semibold">
            <input
              type="checkbox"
              checked={form.allow_parents}
              onChange={(e) =>
                setForm((f) => ({ ...f, allow_parents: e.target.checked }))
              }
            />
            Allow Parents of enrolled students to join this meeting
          </label>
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
