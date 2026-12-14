"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Link2Off,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  Video,
  X,
} from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { formatTenantDateTime } from "@/lib/timezone";

interface MeetingRow {
  id: string;
  title: string;
  description: string | null;
  room_code: string;
  short_code: string;
  scheduled_start: string | null;
  scheduled_end: string | null;
  link_expires_at: string | null;
  is_link_expired: boolean;
  effective_link_expired?: boolean;
  allow_parents: boolean;
  meeting_status: string;
  batch: {
    id: string;
    batch_name: string;
    course: { id: string; course_name: string };
  } | null;
  host_user: { id: string; full_name: string };
  join_requests?: Array<{ id: string }>;
}

interface JoinRequestRow {
  id: string;
  requester_name: string;
  requester_email: string;
  requester_phone: string | null;
  request_note: string | null;
  request_status: "PENDING" | "APPROVED" | "REJECTED";
  created_at: string;
  meeting: {
    id: string;
    title: string;
    short_code: string;
    room_code: string;
    meeting_status: string;
    batch: { batch_name: string } | null;
  };
}

function getShortMeetUrl(shortCode: string): string {
  if (typeof window !== "undefined") {
    return `${window.location.origin}/meet/${shortCode}`;
  }
  return `/meet/${shortCode}`;
}

function computeIsLinkExpired(
  r: Pick<
    MeetingRow,
    "is_link_expired" | "effective_link_expired" | "meeting_status"
  >
): boolean {
  if (typeof r.effective_link_expired === "boolean") {
    return r.effective_link_expired;
  }
  if (r.is_link_expired) return true;
  return r.meeting_status === "ENDED" || r.meeting_status === "CANCELLED";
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

  const [activeTab, setActiveTab] = useState<"meetings" | "requests">("meetings");

  // Meetings table state
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MeetingRow | null>(null);
  const [linkManageTarget, setLinkManageTarget] = useState<MeetingRow | null>(null);
  const [linkExpiryInput, setLinkExpiryInput] = useState("");
  const [shareTarget, setShareTarget] = useState<MeetingRow | null>(null);

  // Join requests table state
  const [reqPage, setReqPage] = useState(1);
  const [reqLimit, setReqLimit] = useState(10);
  const [reqSearch, setReqSearch] = useState("");
  const [reqStatusFilter, setReqStatusFilter] = useState("");

  const [form, setForm] = useState({
    batch_id: "",
    title: "",
    description: "",
    scheduled_start: "",
    scheduled_end: "",
    expiry_preset: "never" as "never" | "1h" | "24h" | "7d" | "custom",
    custom_expiry: "",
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

  const { data: joinReqRes, isLoading: reqLoading } = useQuery({
    queryKey: [
      "visionloop",
      tenant,
      "join-requests",
      { reqPage, reqLimit, reqSearch, reqStatusFilter },
    ],
    enabled: canCreate,
    queryFn: () => {
      const qs = buildQueryString({
        page: reqPage,
        limit: reqLimit,
        search: reqSearch,
        request_status: reqStatusFilter,
      });
      return apiRequest<JoinRequestRow[]>(
        `/api/tenant/${tenant}/visionloop/join-requests${qs}`
      );
    },
    refetchInterval: canCreate ? 8000 : false,
  });

  const pendingReqCount = useMemo(() => {
    const meetingPending = (data?.data ?? []).reduce(
      (acc, m) => acc + (m.join_requests?.length ?? 0),
      0
    );
    if (meetingPending > 0) return meetingPending;
    return (joinReqRes?.data ?? []).filter((r) => r.request_status === "PENDING")
      .length;
  }, [data, joinReqRes]);

  function copyShortLink(shortCode: string) {
    const url = getShortMeetUrl(shortCode);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url);
      toast({
        title: "Short link copied",
        description: url,
        variant: "success",
      });
    }
  }

  const createMutation = useMutation({
    mutationFn: () => {
      let computedExpiry: string | null = null;
      const now = Date.now();
      if (form.expiry_preset === "1h") {
        computedExpiry = new Date(now + 3600 * 1000).toISOString();
      } else if (form.expiry_preset === "24h") {
        computedExpiry = new Date(now + 24 * 3600 * 1000).toISOString();
      } else if (form.expiry_preset === "7d") {
        computedExpiry = new Date(now + 7 * 24 * 3600 * 1000).toISOString();
      } else if (form.expiry_preset === "custom" && form.custom_expiry) {
        computedExpiry = new Date(form.custom_expiry).toISOString();
      }

      return apiRequest<MeetingRow>(`/api/tenant/${tenant}/visionloop`, {
        method: "POST",
        body: JSON.stringify({
          batch_id: form.batch_id || null,
          title: form.title,
          description: form.description || null,
          scheduled_start: form.scheduled_start || null,
          scheduled_end: form.scheduled_end || null,
          link_expires_at: computedExpiry,
          allow_parents: form.allow_parents,
        }),
      });
    },
    onSuccess: async (res) => {
      toast({
        title: "Meeting ready",
        description: res.message,
        variant: "success",
      });
      setModalOpen(false);
      setShareTarget(res.data);
      await queryClient.invalidateQueries({ queryKey: ["visionloop", tenant] });
    },
    onError: (err) => {
      toast({
        title: "Failed",
        description:
          err instanceof Error ? err.message : "Could not create meeting",
        variant: "error",
      });
    },
  });

  const updateLinkMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      is_link_expired?: boolean;
      link_expires_at?: string | null;
      meeting_status?: "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED";
    }) =>
      apiRequest(`/api/tenant/${tenant}/visionloop/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...(payload.is_link_expired !== undefined
            ? { is_link_expired: payload.is_link_expired }
            : {}),
          ...(payload.link_expires_at !== undefined
            ? { link_expires_at: payload.link_expires_at }
            : {}),
          ...(payload.meeting_status
            ? { meeting_status: payload.meeting_status }
            : {}),
        }),
      }),
    onSuccess: async (res) => {
      toast({ title: "Link updated", description: res.message, variant: "success" });
      setLinkManageTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["visionloop", tenant] });
    },
    onError: (err) => {
      toast({
        title: "Update failed",
        description: err instanceof Error ? err.message : "Could not update link",
        variant: "error",
      });
    },
  });

  const reviewRequestMutation = useMutation({
    mutationFn: (params: { requestId: string; action: "APPROVE" | "REJECT" }) =>
      apiRequest(
        `/api/tenant/${tenant}/visionloop/join-requests/${params.requestId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ action: params.action }),
        }
      ),
    onSuccess: async (res) => {
      toast({ title: "Request updated", description: res.message, variant: "success" });
      await queryClient.invalidateQueries({ queryKey: ["visionloop", tenant] });
    },
    onError: (err) => {
      toast({
        title: "Action failed",
        description:
          err instanceof Error ? err.message : "Could not review join request",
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

  const meetingColumns: DataTableColumn<MeetingRow>[] = [
    {
      key: "meeting",
      header: "VisionLoop Session & Short Link",
      render: (r) => {
        const expired = computeIsLinkExpired(r);
        const pendingCount = r.join_requests?.length ?? 0;
        return (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{r.title}</p>
              {pendingCount > 0 && canCreate && (
                <Badge
                  variant="warning"
                  className="cursor-pointer text-[10px]"
                  onClick={() => setActiveTab("requests")}
                >
                  {pendingCount} waiting
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <a
                href={`/meet/${r.short_code}`}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ${
                  expired
                    ? "bg-rose-500/10 text-rose-600 line-through dark:text-rose-400"
                    : "bg-indigo-500/10 text-indigo-600 hover:underline dark:text-indigo-400"
                }`}
              >
                <Link2 className="h-3 w-3" /> /meet/{r.short_code}
              </a>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Copy Short Meet Link"
                onClick={() => copyShortLink(r.short_code)}
                className="h-6 w-6 text-muted-foreground hover:text-foreground"
              >
                <Copy className="h-3 w-3" />
              </Button>
            </div>
          </div>
        );
      },
    },
    {
      key: "batch",
      header: "Assigned Group",
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.batch?.batch_name ?? "Open Instant Meet"}</p>
          <p className="text-muted-foreground">
            {r.batch?.course.course_name ?? "All Academy Students"}
          </p>
        </div>
      ),
    },
    {
      key: "schedule",
      header: "Schedule & Link Expiry",
      render: (r) => {
        const expired = computeIsLinkExpired(r);
        return (
          <div className="space-y-0.5 text-xs">
            <p className="font-medium">
              {r.scheduled_start
                ? formatTenantDateTime(r.scheduled_start, tz)
                : "Instant / Anytime"}
            </p>
            <p className="text-muted-foreground">
              {expired
                ? "Link Expired"
                : r.link_expires_at
                  ? `Expires: ${formatTenantDateTime(r.link_expires_at, tz)}`
                  : "Never expires"}{" "}
              • Host: {r.host_user.full_name}
            </p>
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      render: (r) => {
        const expired = computeIsLinkExpired(r);
        return (
          <div className="flex flex-col items-start gap-1">
            <StatusBadge value={r.meeting_status} />
            <StatusBadge
              value={expired ? "EXPIRED" : "ACTIVE"}
              label={expired ? "Link Expired" : "Link Active"}
            />
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) => {
        const expired = computeIsLinkExpired(r);
        return (
          <div className="flex items-center justify-end gap-1.5">
            {canCreate && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                title={expired ? "Manage or Reactivate Link" : "Manage Link Expiry"}
                onClick={() => {
                  setLinkManageTarget(r);
                  setLinkExpiryInput(
                    r.link_expires_at
                      ? new Date(r.link_expires_at).toISOString().slice(0, 16)
                      : ""
                  );
                }}
                className={
                  expired
                    ? "border-rose-500/30 text-rose-600 hover:bg-rose-500/10"
                    : "text-xs"
                }
              >
                {expired ? (
                  <RefreshCw className="h-3.5 w-3.5" />
                ) : (
                  <Clock className="h-3.5 w-3.5" />
                )}
                {expired ? "Reactivate" : "Expiry"}
              </Button>
            )}
            <Link
              href={`/${tenant}/${portalLower}/visionloop/room/${r.room_code}`}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Video className="h-3.5 w-3.5" /> Join Room{" "}
              <ExternalLink className="h-3 w-3" />
            </Link>
            {canDelete && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setDeleteTarget(r)}
                className="h-8 w-8 text-rose-600 hover:bg-rose-500/10"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const requestColumns: DataTableColumn<JoinRequestRow>[] = [
    {
      key: "requester",
      header: "Requester",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold text-foreground">{r.requester_name}</p>
          <p className="text-muted-foreground">{r.requester_email}</p>
          {r.requester_phone && (
            <p className="text-muted-foreground">{r.requester_phone}</p>
          )}
        </div>
      ),
    },
    {
      key: "meeting",
      header: "Requested Meeting",
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.meeting.title}</p>
          <p className="font-mono text-muted-foreground">/meet/{r.meeting.short_code}</p>
        </div>
      ),
    },
    {
      key: "note",
      header: "Note & Requested At",
      render: (r) => (
        <div className="max-w-xs text-xs">
          <p className="truncate text-foreground">{r.request_note || "-"}</p>
          <p className="text-muted-foreground">
            {formatTenantDateTime(r.created_at, tz)}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.request_status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          {r.request_status !== "APPROVED" && (
            <Button
              type="button"
              size="sm"
              disabled={reviewRequestMutation.isPending}
              onClick={() =>
                reviewRequestMutation.mutate({
                  requestId: r.id,
                  action: "APPROVE",
                })
              }
              className="bg-emerald-600 text-xs text-white hover:bg-emerald-700"
            >
              <Check className="h-3.5 w-3.5" /> Accept
            </Button>
          )}
          {r.request_status !== "REJECTED" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={reviewRequestMutation.isPending}
              onClick={() =>
                reviewRequestMutation.mutate({
                  requestId: r.id,
                  action: "REJECT",
                })
              }
              className="border-rose-500/30 text-xs text-rose-600 hover:bg-rose-500/10"
            >
              <X className="h-3.5 w-3.5" /> Decline
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="VisionLoop Video Meetings"
        description="Create instant or scheduled video meetings with shareable short links, email verification, link expiration, and guest join approvals."
        actions={
          canCreate ? (
            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as "meetings" | "requests")}
            >
              <TabsList>
                <TabsTrigger value="meetings">Meetings</TabsTrigger>
                <TabsTrigger value="requests" className="gap-1.5">
                  <UserCheck className="h-3.5 w-3.5" />
                  Join Requests
                  {pendingReqCount > 0 && (
                    <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                      {pendingReqCount}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : undefined
        }
      />

      {activeTab === "meetings" && (
        <DataTable
          columns={meetingColumns}
          data={data?.data ?? []}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          search={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search title or short code..."
          actions={
            canCreate ? (
              <Button
                type="button"
                onClick={() => {
                  setForm({
                    batch_id: batchesRes?.data?.[0]?.id ?? "",
                    title: "",
                    description: "",
                    scheduled_start: "",
                    scheduled_end: "",
                    expiry_preset: "never",
                    custom_expiry: "",
                    allow_parents: false,
                  });
                  setModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> Create Meeting
              </Button>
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
      )}

      {activeTab === "requests" && canCreate && (
        <DataTable
          columns={requestColumns}
          data={joinReqRes?.data ?? []}
          rowKey={(r) => r.id}
          isLoading={reqLoading}
          search={reqSearch}
          onSearchChange={(val) => {
            setReqSearch(val);
            setReqPage(1);
          }}
          searchPlaceholder="Search guest name, email, or meeting..."
          filters={
            <AppSelect
              value={reqStatusFilter}
              onValueChange={(val) => {
                setReqStatusFilter(val);
                setReqPage(1);
              }}
              options={[
                { value: "", label: "All Request Statuses" },
                { value: "PENDING", label: "Pending" },
                { value: "APPROVED", label: "Approved" },
                { value: "REJECTED", label: "Rejected" },
              ]}
              className="w-48"
            />
          }
          page={reqPage}
          limit={reqLimit}
          total={joinReqRes?.meta?.total ?? 0}
          totalPages={joinReqRes?.meta?.totalPages ?? 1}
          onPageChange={setReqPage}
          onLimitChange={(n) => {
            setReqLimit(n);
            setReqPage(1);
          }}
        />
      )}

      {/* Create Meeting Modal */}
      <FormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        mode="create"
        title="Create VisionLoop Meeting"
        subtitle="Create an instant Google Meet-style room (no times required) or schedule one with a shareable short link."
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
        isSubmitting={createMutation.isPending}
        submitLabel="Create & Generate Link"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Meeting Title *</Label>
            <Input
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. U-14 Video Review or Quick Team Standup"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Assign Student Group / Batch</Label>
            <AppSelect
              value={form.batch_id}
              onValueChange={(val) => setForm((f) => ({ ...f, batch_id: val }))}
              options={[
                {
                  value: "",
                  label: "Open / Instant Meet (All Academy Students + Requests)",
                },
                ...(batchesRes?.data ?? []).map((b) => ({
                  value: b.id,
                  label: b.batch_name,
                })),
              ]}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Start Time (Optional)</Label>
              <Input
                type="datetime-local"
                value={form.scheduled_start}
                onChange={(e) =>
                  setForm((f) => ({ ...f, scheduled_start: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>End Time (Optional)</Label>
              <Input
                type="datetime-local"
                value={form.scheduled_end}
                onChange={(e) =>
                  setForm((f) => ({ ...f, scheduled_end: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Short Link Expiry</Label>
              <AppSelect
                value={form.expiry_preset}
                onValueChange={(val) =>
                  setForm((f) => ({
                    ...f,
                    expiry_preset: val as typeof f.expiry_preset,
                  }))
                }
                options={[
                  { value: "never", label: "Never expires (manual close)" },
                  { value: "1h", label: "Expires in 1 hour" },
                  { value: "24h", label: "Expires in 24 hours" },
                  { value: "7d", label: "Expires in 7 days" },
                  { value: "custom", label: "Custom expiry date & time" },
                ]}
              />
            </div>
            {form.expiry_preset === "custom" && (
              <div className="space-y-1.5">
                <Label>Custom Expiry Date &amp; Time</Label>
                <Input
                  type="datetime-local"
                  value={form.custom_expiry}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, custom_expiry: e.target.value }))
                  }
                />
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Agenda / Description</Label>
            <Textarea
              rows={2}
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-input bg-background p-3 text-xs font-semibold">
            <Checkbox
              checked={form.allow_parents}
              onCheckedChange={(checked) =>
                setForm((f) => ({ ...f, allow_parents: Boolean(checked) }))
              }
            />
            Allow Parents of enrolled students to verify and join this meeting
          </label>
        </div>
      </FormModal>

      {/* Created Meeting Share Link Modal */}
      <FormModal
        open={!!shareTarget}
        onClose={() => setShareTarget(null)}
        mode="view"
        title="Meeting Ready — Share Short Link"
        subtitle="Share this link in your students group. Enrolled students verify by email to join; others can request approval."
        hideFooter
      >
        {shareTarget && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background p-3">
              <span className="truncate font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                {getShortMeetUrl(shareTarget.short_code)}
              </span>
              <Button
                type="button"
                size="sm"
                onClick={() => copyShortLink(shareTarget.short_code)}
              >
                <Copy className="h-3.5 w-3.5" /> Copy Link
              </Button>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShareTarget(null)}
              >
                Close
              </Button>
              <Link
                href={`/${tenant}/${portalLower}/visionloop/room/${shareTarget.room_code}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Video className="h-4 w-4" /> Enter Host Room
              </Link>
            </div>
          </div>
        )}
      </FormModal>

      {/* Manage Link Expiry Modal */}
      <FormModal
        open={!!linkManageTarget}
        onClose={() => setLinkManageTarget(null)}
        mode="edit"
        title={`Manage Short Link: ${linkManageTarget?.title ?? ""}`}
        subtitle={
          linkManageTarget
            ? `Public join URL: /meet/${linkManageTarget.short_code}`
            : undefined
        }
        onSubmit={(e) => {
          e.preventDefault();
          if (!linkManageTarget) return;
          updateLinkMutation.mutate({
            id: linkManageTarget.id,
            link_expires_at: linkExpiryInput
              ? new Date(linkExpiryInput).toISOString()
              : null,
            is_link_expired: false,
            ...(linkManageTarget.meeting_status === "ENDED"
              ? { meeting_status: "LIVE" }
              : {}),
          });
        }}
        isSubmitting={updateLinkMutation.isPending}
        submitLabel="Save & Keep Active"
      >
        {linkManageTarget && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-border bg-background p-3">
              <div>
                <p className="text-xs font-semibold">Current Link State</p>
                <p className="font-mono text-xs text-muted-foreground">
                  /meet/{linkManageTarget.short_code}
                </p>
              </div>
              <StatusBadge
                value={computeIsLinkExpired(linkManageTarget) ? "EXPIRED" : "ACTIVE"}
                label={
                  computeIsLinkExpired(linkManageTarget) ? "Expired" : "Active"
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label>Expiration Date &amp; Time (leave empty for no expiry)</Label>
              <Input
                type="datetime-local"
                value={linkExpiryInput}
                onChange={(e) => setLinkExpiryInput(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap gap-2 border-t border-border pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => copyShortLink(linkManageTarget.short_code)}
              >
                <Copy className="h-3.5 w-3.5" /> Copy Short Link
              </Button>
              {computeIsLinkExpired(linkManageTarget) ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={updateLinkMutation.isPending}
                  onClick={() =>
                    updateLinkMutation.mutate({
                      id: linkManageTarget.id,
                      is_link_expired: false,
                      ...(linkManageTarget.meeting_status === "ENDED" ||
                      linkManageTarget.meeting_status === "CANCELLED"
                        ? { meeting_status: "LIVE" }
                        : {}),
                    })
                  }
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Reactivate Link Now
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={updateLinkMutation.isPending}
                  onClick={() =>
                    updateLinkMutation.mutate({
                      id: linkManageTarget.id,
                      is_link_expired: true,
                    })
                  }
                >
                  <Link2Off className="h-3.5 w-3.5" /> Expire Link Immediately
                </Button>
              )}
            </div>
          </div>
        )}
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
