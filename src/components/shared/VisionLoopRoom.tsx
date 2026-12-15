"use client";

import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Copy,
  Link2,
  Link2Off,
  Loader2,
  Radio,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Button } from "@/components/ui/button";
import { VisionLoopStage } from "@/components/shared/VisionLoopStage";

interface MeetingJoinRequestItem {
  id: string;
  requester_name: string;
  requester_email: string;
  requester_phone: string | null;
  request_note: string | null;
  request_status: "PENDING" | "APPROVED" | "REJECTED";
  created_at: string;
}

interface MeetingRoomDetail {
  id: string;
  title: string;
  description: string | null;
  room_code: string;
  short_code: string;
  scheduled_start: string | null;
  link_expires_at: string | null;
  is_link_expired: boolean;
  effective_link_expired?: boolean;
  allow_parents: boolean;
  meeting_status: string;
  host_user: { id: string; full_name: string };
  batch: {
    batch_name: string;
    course: { course_name: string };
    batch_coaches: Array<{ coach: { coach_name: string } }>;
    enrollments: Array<{ student: { std_name: string } }>;
  } | null;
  join_requests?: MeetingJoinRequestItem[];
}

export function VisionLoopRoom() {
  const router = useRouter();
  const { tenant, roomCode } = useParams<{ tenant: string; roomCode: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const portalLower = session?.activePortal.toLowerCase() ?? "admin";
  const isHostOrAdmin =
    session?.activePortal === "ADMIN" || session?.activePortal === "COACH";

  const { data: meeting, isLoading, error } = useQuery({
    queryKey: ["visionloop-room", tenant, roomCode],
    queryFn: async () => {
      const res = await apiRequest<MeetingRoomDetail>(
        `/api/tenant/${tenant}/visionloop/${roomCode}`
      );
      return res.data;
    },
    retry: false,
    refetchInterval: isHostOrAdmin ? 15000 : false,
  });

  const patchMeetingMutation = useMutation({
    mutationFn: (payload: {
      meeting_status?: "LIVE" | "ENDED";
      is_link_expired?: boolean;
    }) =>
      apiRequest(`/api/tenant/${tenant}/visionloop/${meeting!.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: async (res) => {
      toast({ title: "Room updated", description: res.message, variant: "success" });
      await queryClient.invalidateQueries({
        queryKey: ["visionloop-room", tenant, roomCode],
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
      await queryClient.invalidateQueries({
        queryKey: ["visionloop-room", tenant, roomCode],
      });
    },
    onError: (err) => {
      toast({
        title: "Failed",
        description: err instanceof Error ? err.message : "Could not update request",
        variant: "error",
      });
    },
  });

  function copyShortLink() {
    if (!meeting) return;
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/meet/${meeting.short_code}`
        : `/meet/${meeting.short_code}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url);
      toast({ title: "Short link copied", description: url, variant: "success" });
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-500" />
      </div>
    );
  }

  if (error || !meeting) {
    return (
      <div className="rounded-2xl border border-border bg-card p-10 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
        <h2 className="mt-3 text-lg font-bold">Unable to Enter Room</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {error instanceof Error ? error.message : "Meeting not accessible"}
        </p>
      </div>
    );
  }

  const linkExpired =
    meeting.effective_link_expired ?? meeting.is_link_expired;
  const meetingClosed =
    linkExpired ||
    meeting.meeting_status === "ENDED" ||
    meeting.meeting_status === "CANCELLED";
  const pendingRequests = (meeting.join_requests ?? []).filter(
    (r) => r.request_status === "PENDING"
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title={meeting.title}
        backHref={`/${tenant}/${portalLower}/visionloop`}
        actions={<StatusBadge value={meeting.meeting_status} />}
      />

      <div className="grid gap-5 lg:grid-cols-4">
        <div className="lg:col-span-3">
          <VisionLoopStage
            meetingId={meeting.id}
            title={meeting.title}
            displayName={session?.user.full_name ?? "Sync360 User"}
            roleLabel={session?.activeRole.name ?? "Host"}
            leaveLabel={isHostOrAdmin ? "End Meeting" : "Leave Room"}
            onLeave={
              isHostOrAdmin
                ? () => patchMeetingMutation.mutate({ meeting_status: "ENDED" })
                : () => router.push(`/${tenant}/${portalLower}/visionloop`)
            }
          />
        </div>

        {/* Right Sidebar: Short Link Controls, Waiting Room Requests, Participant Roster */}
        <div className="space-y-4">
          {isHostOrAdmin && (
            <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <div className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-indigo-500" />
                  <h3 className="text-sm font-bold">Shareable Link</h3>
                </div>
                <StatusBadge
                  value={linkExpired ? "EXPIRED" : "ACTIVE"}
                  label={linkExpired ? "Expired" : "Active"}
                />
              </div>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-2.5 py-2 text-xs">
                <span className="truncate font-mono text-indigo-600 dark:text-indigo-400">
                  /meet/{meeting.short_code}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={copyShortLink}
                  className="h-7 w-7 shrink-0"
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
              {isHostOrAdmin && !meetingClosed && meeting.meeting_status !== "LIVE" && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => patchMeetingMutation.mutate({ meeting_status: "LIVE" })}
                  className="w-full bg-emerald-600 text-xs text-white hover:bg-emerald-700"
                >
                  <Radio className="h-3.5 w-3.5" /> Go Live
                </Button>
              )}
              {meetingClosed ? (
                <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-center text-xs font-medium text-rose-600 dark:text-rose-400">
                  Link Expired — Cannot be reactivated
                </div>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="w-full text-xs"
                  disabled={patchMeetingMutation.isPending}
                  onClick={() =>
                    patchMeetingMutation.mutate({
                      is_link_expired: true,
                    })
                  }
                >
                  <Link2Off className="h-3.5 w-3.5" /> Expire Link Now
                </Button>
              )}
            </div>
          )}

          {isHostOrAdmin && (
            <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <div className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-amber-500" />
                  <h3 className="text-sm font-bold">Join Requests</h3>
                </div>
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                  {pendingRequests.length}
                </span>
              </div>
              {pendingRequests.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No pending guest requests right now.
                </p>
              ) : (
                <div className="max-h-56 space-y-2.5 overflow-y-auto">
                  {pendingRequests.map((reqItem) => (
                    <div
                      key={reqItem.id}
                      className="space-y-2 rounded-xl border border-border bg-background p-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-foreground">
                          {reqItem.requester_name}
                        </p>
                        <p className="truncate text-muted-foreground">
                          {reqItem.requester_email}
                        </p>
                        {reqItem.request_note && (
                          <p className="mt-1 italic text-muted-foreground">
                            &ldquo;{reqItem.request_note}&rdquo;
                          </p>
                        )}
                      </div>
                      {meetingClosed ? (
                        <StatusBadge value={reqItem.request_status} />
                      ) : (
                        <div className="flex gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            disabled={reviewRequestMutation.isPending}
                            onClick={() =>
                              reviewRequestMutation.mutate({
                                requestId: reqItem.id,
                                action: "APPROVE",
                              })
                            }
                            className="h-7 flex-1 bg-emerald-600 text-[11px] text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3 w-3" /> Accept
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={reviewRequestMutation.isPending}
                            onClick={() =>
                              reviewRequestMutation.mutate({
                                requestId: reqItem.id,
                                action: "REJECT",
                              })
                            }
                            className="h-7 flex-1 border-rose-500/30 text-[11px] text-rose-600 hover:bg-rose-500/10"
                          >
                            <X className="h-3 w-3" /> Decline
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <Users className="h-4 w-4 text-indigo-500" />
              <h3 className="text-sm font-bold">Authorized Participants</h3>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <p className="font-semibold text-muted-foreground">Host</p>
                <p className="mt-1 font-medium">{meeting.host_user.full_name}</p>
              </div>
              {meeting.batch ? (
                <>
                  <div>
                    <p className="font-semibold text-muted-foreground">
                      Batch Coaches
                    </p>
                    <ul className="mt-1 space-y-1">
                      {meeting.batch.batch_coaches.map((c, i) => (
                        <li key={i}>{c.coach.coach_name}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-muted-foreground">
                      Enrolled Athletes ({meeting.batch.enrollments.length})
                    </p>
                    <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">
                      {meeting.batch.enrollments.map((e, i) => (
                        <li key={i}>{e.student.std_name}</li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground">
                  Open academy session (all verified students can join by email; non-users can request access).
                </p>
              )}
              <div className="rounded-xl bg-muted/60 p-2.5">
                <p className="font-semibold">
                  Parents: {meeting.allow_parents ? "Invited" : "Restricted"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
