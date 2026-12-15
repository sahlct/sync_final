"use client";

import { useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  Clock,
  Loader2,
  MessageSquare,
  ShieldAlert,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { formatDurationSeconds, formatTenantDateTime } from "@/lib/timezone";

interface HistoryParticipantItem {
  key: string;
  user_id: string | null;
  email: string | null;
  phone: string | null;
  display_name: string;
  role_label: string;
  participant_type: "INTERNAL" | "GUEST";
  joined_at: string;
  left_at: string;
  duration_seconds: number;
  sessions_count: number;
}

interface HistoryJoinRequestItem {
  id: string;
  requester_name: string;
  requester_email: string;
  requester_phone: string | null;
  request_note: string | null;
  request_status: "PENDING" | "APPROVED" | "REJECTED";
  created_at: string;
  reviewed_at: string | null;
}

interface MeetingHistoryDetailResponse {
  meeting: {
    id: string;
    title: string;
    description: string | null;
    short_code: string;
    room_code: string;
    meeting_status: string;
    is_link_expired: boolean;
    effective_link_expired: boolean;
    allow_parents: boolean;
    scheduled_start: string | null;
    scheduled_end: string | null;
    actual_started_at: string | null;
    actual_ended_at: string | null;
    link_expires_at: string | null;
    created_at: string;
    chat_messages_count: number;
    host_user: {
      id: string;
      full_name: string;
      email: string;
      phone: string | null;
    };
    batch: {
      batch_name: string;
      course: { course_name: string };
    } | null;
  };
  summary: {
    started_at: string | null;
    ended_at: string | null;
    duration_seconds: number;
    joined_users_count: number;
    internal_users_count: number;
    outside_users_count: number;
    requested_count: number;
    accepted_count: number;
    rejected_count: number;
    pending_count: number;
  };
  participants: HistoryParticipantItem[];
  join_requests: HistoryJoinRequestItem[];
}

export function VisionLoopHistoryDetail() {
  const router = useRouter();
  const { tenant, id } = useParams<{ tenant: string; id: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const tz = session?.tenant?.timezone ?? "UTC";
  const portalLower = session?.activePortal.toLowerCase() ?? "admin";
  const canDelete = session?.activePortal === "ADMIN";
  const isHostOrAdmin =
    session?.activePortal === "ADMIN" || session?.activePortal === "COACH";

  const [participantSearch, setParticipantSearch] = useState("");
  const [pPage, setPPage] = useState(1);
  const [pLimit, setPLimit] = useState(10);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["visionloop", tenant, "history-detail", id],
    queryFn: async () => {
      const res = await apiRequest<MeetingHistoryDetailResponse>(
        `/api/tenant/${tenant}/visionloop/history/${id}`
      );
      return res.data;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/visionloop/${data!.meeting.id}`, {
        method: "DELETE",
      }),
    onSuccess: async (res) => {
      toast({
        title: "Meeting deleted",
        description: res.message,
        variant: "success",
      });
      await queryClient.invalidateQueries({ queryKey: ["visionloop", tenant] });
      router.push(`/${tenant}/${portalLower}/visionloop/history`);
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

  const filteredParticipants = useMemo(() => {
    const list = data?.participants ?? [];
    if (!participantSearch.trim()) return list;
    const q = participantSearch.trim().toLowerCase();
    return list.filter(
      (p) =>
        p.display_name.toLowerCase().includes(q) ||
        (p.email?.toLowerCase().includes(q) ?? false) ||
        p.role_label.toLowerCase().includes(q) ||
        (p.phone?.toLowerCase().includes(q) ?? false)
    );
  }, [data, participantSearch]);

  const paginatedParticipants = useMemo(() => {
    const start = (pPage - 1) * pLimit;
    return filteredParticipants.slice(start, start + pLimit);
  }, [filteredParticipants, pPage, pLimit]);

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-500" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-border bg-card p-10 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
        <h2 className="mt-3 text-lg font-bold">Meeting History Unavailable</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {error instanceof Error ? error.message : "Could not load meeting history details."}
        </p>
      </div>
    );
  }

  const { meeting, summary, join_requests } = data;

  const participantColumns: DataTableColumn<HistoryParticipantItem>[] = [
    {
      key: "name",
      header: "Participant",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold text-foreground">{r.display_name}</p>
          <p className="text-muted-foreground">{r.role_label}</p>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      render: (r) => (
        <div className="text-xs">
          <p className="text-foreground">{r.email || "-"}</p>
          {r.phone && <p className="text-muted-foreground">{r.phone}</p>}
        </div>
      ),
    },
    {
      key: "type",
      header: "User Type",
      render: (r) => (
        <Badge
          variant={r.participant_type === "GUEST" ? "warning" : "secondary"}
          className="text-[11px]"
        >
          {r.participant_type === "GUEST" ? "Outside Guest" : "Academy User"}
        </Badge>
      ),
    },
    {
      key: "joined_at",
      header: "Joined Time",
      render: (r) => (
        <span className="text-xs text-foreground">
          {formatTenantDateTime(r.joined_at, tz)}
        </span>
      ),
    },
    {
      key: "left_at",
      header: "Left Time",
      render: (r) => (
        <span className="text-xs text-foreground">
          {formatTenantDateTime(r.left_at, tz)}
        </span>
      ),
    },
    {
      key: "duration",
      header: "Time Spent",
      render: (r) => (
        <div className="text-xs">
          <span className="font-semibold text-foreground">
            {formatDurationSeconds(r.duration_seconds)}
          </span>
          {r.sessions_count > 1 && (
            <p className="text-[11px] text-muted-foreground">
              {r.sessions_count} joins
            </p>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={meeting.title}
        description={
          meeting.batch
            ? `${meeting.batch.course.course_name} • ${meeting.batch.batch_name}`
            : "Open Academy Session"
        }
        backHref={`/${tenant}/${portalLower}/visionloop/history`}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge value={meeting.meeting_status} />
            {canDelete && (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete Meeting
              </Button>
            )}
          </div>
        }
      />

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">Duration</p>
            <p className="mt-1 flex items-center gap-1.5 text-lg font-bold">
              <Clock className="h-4 w-4 text-indigo-500" />
              {formatDurationSeconds(summary.duration_seconds)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">Joined Users</p>
            <p className="mt-1 flex items-center gap-1.5 text-lg font-bold">
              <Users className="h-4 w-4 text-emerald-500" />
              {summary.joined_users_count}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">
              Academy Users
            </p>
            <p className="mt-1 text-lg font-bold">{summary.internal_users_count}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">
              Outside Users
            </p>
            <p className="mt-1 text-lg font-bold text-amber-600 dark:text-amber-400">
              {summary.outside_users_count}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">
              Requested / Accepted
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-lg font-bold">
              <UserCheck className="h-4 w-4 text-indigo-500" />
              {summary.accepted_count} / {summary.requested_count}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">
              Chat Messages
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-lg font-bold">
              <MessageSquare className="h-4 w-4 text-indigo-500" />
              {meeting.chat_messages_count}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Session Timing & Details Card */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm font-bold">
            <CalendarClock className="h-4 w-4 text-indigo-500" />
            Session Timing &amp; Details
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="font-semibold text-muted-foreground">Start Time</p>
            <p className="mt-1 font-medium text-foreground">
              {formatTenantDateTime(summary.started_at, tz)}
            </p>
            {meeting.scheduled_start &&
              summary.started_at !== meeting.scheduled_start && (
                <p className="text-[11px] text-muted-foreground">
                  Scheduled: {formatTenantDateTime(meeting.scheduled_start, tz)}
                </p>
              )}
          </div>

          <div>
            <p className="font-semibold text-muted-foreground">End Time</p>
            <p className="mt-1 font-medium text-foreground">
              {formatTenantDateTime(summary.ended_at, tz)}
            </p>
            {meeting.scheduled_end && summary.ended_at !== meeting.scheduled_end && (
              <p className="text-[11px] text-muted-foreground">
                Scheduled: {formatTenantDateTime(meeting.scheduled_end, tz)}
              </p>
            )}
          </div>

          <div>
            <p className="font-semibold text-muted-foreground">Host</p>
            <p className="mt-1 font-medium text-foreground">
              {meeting.host_user.full_name}
            </p>
            <p className="text-muted-foreground">{meeting.host_user.email}</p>
          </div>

          <div>
            <p className="font-semibold text-muted-foreground">Access &amp; Link</p>
            <p className="mt-1 font-mono text-foreground">/meet/{meeting.short_code}</p>
            <p className="text-muted-foreground">
              Parents: {meeting.allow_parents ? "Allowed" : "Restricted"}
            </p>
          </div>

          {meeting.description && (
            <div className="sm:col-span-2 lg:col-span-4">
              <p className="font-semibold text-muted-foreground">Description</p>
              <p className="mt-1 text-foreground">{meeting.description}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Joined Participants Detail Table */}
      <div className="space-y-2">
        <h2 className="text-sm font-bold text-foreground">
          Joined Participants ({summary.joined_users_count})
        </h2>
        <DataTable
          columns={participantColumns}
          data={paginatedParticipants}
          rowKey={(r) => r.key}
          search={participantSearch}
          onSearchChange={(val) => {
            setParticipantSearch(val);
            setPPage(1);
          }}
          searchPlaceholder="Search participant name, email, or role..."
          emptyTitle="No participant attendance logged for this session"
          page={pPage}
          limit={pLimit}
          total={filteredParticipants.length}
          totalPages={Math.max(1, Math.ceil(filteredParticipants.length / pLimit))}
          onPageChange={setPPage}
          onLimitChange={(n) => {
            setPLimit(n);
            setPPage(1);
          }}
        />
      </div>

      {/* Guest Join Requests Summary */}
      {isHostOrAdmin && join_requests.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm font-bold">
              <UserCheck className="h-4 w-4 text-indigo-500" />
              Guest Join Requests ({join_requests.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {join_requests.map((jr) => (
              <div
                key={jr.id}
                className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-background p-3 text-xs sm:flex-row sm:items-center"
              >
                <div>
                  <p className="font-semibold text-foreground">{jr.requester_name}</p>
                  <p className="text-muted-foreground">
                    {jr.requester_email}
                    {jr.requester_phone ? ` • ${jr.requester_phone}` : ""}
                  </p>
                  {jr.request_note && (
                    <p className="mt-0.5 italic text-muted-foreground">
                      &ldquo;{jr.request_note}&rdquo;
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-start gap-1 sm:items-end">
                  <StatusBadge value={jr.request_status} />
                  <p className="text-[11px] text-muted-foreground">
                    Requested: {formatTenantDateTime(jr.created_at, tz)}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <DeleteConfirmModal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => deleteMutation.mutate()}
        itemName={meeting.title}
        description="This permanently deletes this meeting along with all participant logs, chat messages, and guest join requests."
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}
