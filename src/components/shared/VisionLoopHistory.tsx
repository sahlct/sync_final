"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Eye, Trash2, Users, Video } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { Button } from "@/components/ui/button";
import { AppSelect } from "@/components/ui/select";
import { formatDurationSeconds, formatTenantDateTime } from "@/lib/timezone";

interface HistoryMeetingRow {
  id: string;
  title: string;
  short_code: string;
  room_code: string;
  meeting_status: string;
  is_link_expired: boolean;
  effective_link_expired?: boolean;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number;
  joined_users_count: number;
  internal_users_count: number;
  outside_users_count: number;
  requested_count: number;
  accepted_count: number;
  batch: {
    id: string;
    batch_name: string;
    course: { id: string; course_name: string };
  } | null;
  host_user: { id: string; full_name: string };
}

export function VisionLoopHistory() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const tz = session?.tenant?.timezone ?? "UTC";
  const portalLower = session?.activePortal.toLowerCase() ?? "admin";
  const canFilterBatch =
    session?.activePortal === "ADMIN" || session?.activePortal === "COACH";
  const canDelete = session?.activePortal === "ADMIN";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<HistoryMeetingRow | null>(null);

  const { data: batchesRes } = useQuery({
    queryKey: ["visionloop", tenant, "batches"],
    enabled: canFilterBatch,
    queryFn: () =>
      apiRequest<Array<{ id: string; batch_name: string }>>(
        `/api/tenant/${tenant}/admin/batches?limit=100`
      ),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["visionloop", tenant, "history", { page, limit, search, batchFilter }],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        batch_id: batchFilter,
        scope: "history",
      });
      return apiRequest<HistoryMeetingRow[]>(
        `/api/tenant/${tenant}/visionloop${qs}`
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/tenant/${tenant}/visionloop/${id}`, { method: "DELETE" }),
    onSuccess: async (res) => {
      toast({
        title: "Meeting deleted",
        description: res.message,
        variant: "success",
      });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["visionloop", tenant] });
    },
    onError: (err) => {
      toast({
        title: "Delete failed",
        description:
          err instanceof Error ? err.message : "Could not delete meeting",
        variant: "error",
      });
    },
  });

  const columns: DataTableColumn<HistoryMeetingRow>[] = [
    {
      key: "meeting",
      header: "Meeting Name",
      render: (r) => (
        <div className="space-y-0.5">
          <p className="font-semibold text-foreground">{r.title}</p>
          <p className="text-xs text-muted-foreground">
            {r.batch
              ? `${r.batch.course.course_name} • ${r.batch.batch_name}`
              : "Open Academy Session"}{" "}
            • Host: {r.host_user.full_name}
          </p>
          {r.ended_at && (
            <p className="text-[11px] text-muted-foreground">
              Ended: {formatTenantDateTime(r.ended_at, tz)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "duration",
      header: "Duration",
      render: (r) => (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Clock className="h-3.5 w-3.5 text-indigo-500" />
          {formatDurationSeconds(r.duration_seconds)}
        </span>
      ),
    },
    {
      key: "joined_users",
      header: "Join Users",
      render: (r) => (
        <div className="text-xs">
          <span className="inline-flex items-center gap-1 font-semibold text-foreground">
            <Users className="h-3.5 w-3.5 text-emerald-500" />
            {r.joined_users_count}
          </span>
          {r.joined_users_count > 0 && (
            <p className="text-[11px] text-muted-foreground">
              {r.internal_users_count} academy
            </p>
          )}
        </div>
      ),
    },
    {
      key: "outside_users",
      header: "Outside Users",
      render: (r) => (
        <span className="text-xs font-semibold text-foreground">
          {r.outside_users_count}
        </span>
      ),
    },
    {
      key: "requested",
      header: "Requested",
      render: (r) => (
        <span className="text-xs font-semibold text-foreground">
          {r.requested_count}
        </span>
      ),
    },
    {
      key: "accepted",
      header: "Accepted",
      render: (r) => (
        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          {r.accepted_count}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge value={r.meeting_status} />
          {r.meeting_status !== "ENDED" && r.meeting_status !== "CANCELLED" && (
            <StatusBadge value="EXPIRED" label="Link Expired" />
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          <Link
            href={`/${tenant}/${portalLower}/visionloop/history/${r.id}`}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-semibold text-foreground transition hover:bg-muted"
          >
            <Eye className="h-3.5 w-3.5 text-indigo-500" /> View
          </Link>
          {canDelete && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Delete meeting and all connected records"
              onClick={() => setDeleteTarget(r)}
              className="h-8 w-8 text-rose-600 hover:bg-rose-500/10"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Meeting History"
        description="Ended and expired VisionLoop sessions with attendance counts, guest requests, and session duration."
        actions={
          <Link
            href={`/${tenant}/${portalLower}/visionloop`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
          >
            <Video className="h-3.5 w-3.5" /> Active Meetings
          </Link>
        }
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
        searchPlaceholder="Search meeting title or short code..."
        filters={
          canFilterBatch ? (
            <AppSelect
              value={batchFilter}
              onValueChange={(val) => {
                setBatchFilter(val);
                setPage(1);
              }}
              options={[
                { value: "", label: "All Groups / Batches" },
                ...(batchesRes?.data ?? []).map((b) => ({
                  value: b.id,
                  label: b.batch_name,
                })),
              ]}
              className="w-52"
            />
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

      <DeleteConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        itemName={deleteTarget?.title}
        description="This permanently deletes this meeting along with all participant logs, chat messages, and guest join requests."
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}
