"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  ShieldAlert,
  UserPlus,
  Video,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useToast } from "@/components/providers/AppProviders";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { CloudImage } from "@/components/ui/CloudImage";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { VisionLoopStage } from "@/components/shared/VisionLoopStage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatTenantDateTime } from "@/lib/timezone";

interface PublicMeetInfoResponse {
  meeting: {
    id: string;
    title: string;
    description: string | null;
    short_code: string;
    room_code: string;
    scheduled_start: string | null;
    scheduled_end: string | null;
    link_expires_at: string | null;
    allow_parents: boolean;
    meeting_status: string;
    tenant: {
      name: string;
      slug: string;
      logo: string | null;
      timezone: string;
    };
    batch: {
      id: string;
      batch_name: string;
      course: { id: string; course_name: string };
    } | null;
    host_user: { full_name: string };
  };
  linkExpired: boolean;
  expiredReason: string | null;
  authorizedParticipant: {
    displayName: string;
    roleLabel: string;
    email: string;
  } | null;
}

interface VerifyEmailResponse {
  status: "VERIFIED" | "REQUEST_PENDING" | "REQUEST_REJECTED" | "NOT_VERIFIED";
  participant?: {
    displayName: string;
    roleLabel: string;
    email: string;
  };
  reason?: string;
}

interface PollStatusResponse {
  status:
    | "VERIFIED"
    | "REQUEST_PENDING"
    | "REQUEST_REJECTED"
    | "EXPIRED"
    | "NOT_FOUND";
  participant?: {
    displayName: string;
    roleLabel: string;
    email: string;
  };
  reason?: string;
}

export default function PublicVisionLoopMeetPage() {
  const { code } = useParams<{ code: string }>();
  const { toast } = useToast();

  const [email, setEmail] = useState("");
  const [step, setStep] = useState<
    "EMAIL" | "REQUEST_FORM" | "PENDING_LOBBY" | "REJECTED" | "JOINED"
  >("EMAIL");
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);
  const [participant, setParticipant] = useState<{
    displayName: string;
    roleLabel: string;
    email: string;
  } | null>(null);

  // Guest request fields
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");

  const {
    data: meetRes,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["public-meet", code],
    queryFn: () => apiRequest<PublicMeetInfoResponse>(`/api/public/meet/${code}`),
    retry: false,
    refetchInterval: step === "JOINED" ? 12000 : false,
  });

  const info = meetRes?.data;
  const effectiveParticipant = participant ?? info?.authorizedParticipant ?? null;
  const isJoined =
    !info?.linkExpired && (step === "JOINED" || !!info?.authorizedParticipant);

  // Poll approval status while waiting in lobby
  const { data: pollRes } = useQuery({
    queryKey: ["public-meet-poll", code, email],
    enabled: step === "PENDING_LOBBY" && !!email && !info?.linkExpired,
    queryFn: () =>
      apiRequest<PollStatusResponse>(
        `/api/public/meet/${code}/request-join?email=${encodeURIComponent(
          email.trim().toLowerCase()
        )}`
      ),
    refetchInterval: 4000,
  });

  // React to polling results without synchronous setState inside render
  useEffect(() => {
    const p = pollRes?.data;
    if (!p || step !== "PENDING_LOBBY") return;

    if (p.status === "VERIFIED" && p.participant) {
      const nextPart = p.participant;
      queueMicrotask(() => {
        setParticipant(nextPart);
        setStep("JOINED");
        toast({
          title: "Request Accepted",
          description: "The admin accepted your request. Welcome to the meeting!",
          variant: "success",
        });
      });
    } else if (p.status === "REQUEST_REJECTED") {
      queueMicrotask(() => {
        setRejectionReason(p.reason ?? "Your request was declined by the admin.");
        setStep("REJECTED");
      });
    } else if (p.status === "EXPIRED") {
      queueMicrotask(() => {
        refetch();
      });
    }
  }, [pollRes, step, toast, refetch]);

  const verifyMutation = useMutation({
    mutationFn: () =>
      apiRequest<VerifyEmailResponse>(`/api/public/meet/${code}/verify-email`, {
        method: "POST",
        body: JSON.stringify({ email }),
      }),
    onSuccess: (res) => {
      const d = res.data;
      if (d.status === "VERIFIED" && d.participant) {
        setParticipant(d.participant);
        setStep("JOINED");
        toast({
          title: "Email Verified",
          description: `Joined as ${d.participant.displayName} (${d.participant.roleLabel})`,
          variant: "success",
        });
      } else if (d.status === "REQUEST_PENDING") {
        setStep("PENDING_LOBBY");
      } else if (d.status === "REQUEST_REJECTED") {
        setRejectionReason(d.reason ?? "Your join request was declined.");
        setStep("REJECTED");
      } else {
        setStep("REQUEST_FORM");
        toast({
          title: "Email not in batch roster",
          description:
            "You can submit a join request so the academy admin can accept you.",
          variant: "info",
        });
      }
    },
    onError: (err) => {
      toast({
        title: "Verification Failed",
        description: err instanceof Error ? err.message : "Could not verify email",
        variant: "error",
      });
      refetch();
    },
  });

  const requestJoinMutation = useMutation({
    mutationFn: () =>
      apiRequest<VerifyEmailResponse>(`/api/public/meet/${code}/request-join`, {
        method: "POST",
        body: JSON.stringify({
          email,
          full_name: fullName,
          phone: phone || null,
          note: note || null,
        }),
      }),
    onSuccess: (res) => {
      const d = res.data;
      if (d.status === "VERIFIED" && d.participant) {
        setParticipant(d.participant);
        setStep("JOINED");
        toast({ title: "Verified & Joined", variant: "success" });
      } else {
        setStep("PENDING_LOBBY");
        toast({
          title: "Join Request Submitted",
          description: "Waiting for academy admin approval.",
          variant: "success",
        });
      }
    },
    onError: (err) => {
      toast({
        title: "Request Failed",
        description:
          err instanceof Error ? err.message : "Could not submit join request",
        variant: "error",
      });
    },
  });

  async function handleLeave() {
    await fetch(`/api/public/meet/${code}/verify-email`, {
      method: "DELETE",
      credentials: "include",
    });
    setParticipant(null);
    setStep("EMAIL");
    await refetch();
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-background to-indigo-50/40 dark:from-slate-950 dark:via-background dark:to-indigo-950/20">
      {/* Top Navbar */}
      <header className="border-b border-border bg-card/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            {info?.meeting.tenant.logo ? (
              <CloudImage
                src={info.meeting.tenant.logo}
                alt={info.meeting.tenant.name}
                width={36}
                height={36}
                className="h-9 w-9 rounded-xl object-cover"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                <Video className="h-4 w-4" />
              </div>
            )}
            <div>
              <p className="text-sm font-bold text-foreground">
                {info?.meeting.tenant.name ?? "Sync360 VisionLoop"}
              </p>
              <p className="text-[11px] font-medium text-muted-foreground">
                VisionLoop Direct Meet {info ? `• /meet/${info.meeting.short_code}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {info && (
              <Badge variant="secondary" className="hidden font-mono sm:inline-flex">
                {info.meeting.short_code}
              </Badge>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {isLoading ? (
          <div className="flex min-h-[55vh] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
          </div>
        ) : error || !info ? (
          <Card className="mx-auto max-w-lg text-center">
            <CardContent className="pt-8 pb-8">
              <ShieldAlert className="mx-auto h-12 w-12 text-rose-500" />
              <h1 className="mt-4 text-xl font-bold">Meeting Not Found</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {error instanceof Error
                  ? error.message
                  : "This VisionLoop short link is invalid or no longer exists."}
              </p>
            </CardContent>
          </Card>
        ) : info.linkExpired ? (
          <Card className="mx-auto max-w-lg text-center">
            <CardContent className="space-y-4 pt-8 pb-8">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/12 text-rose-600 dark:text-rose-400">
                <Clock className="h-7 w-7" />
              </div>
              <div>
                <StatusBadge value="EXPIRED" label="Link Expired" />
                <h1 className="mt-3 text-xl font-bold">{info.meeting.title}</h1>
                <p className="mt-2 text-sm text-muted-foreground">
                  {info.expiredReason ??
                    "This VisionLoop meeting link has expired or been closed by the organizer."}
                </p>
              </div>
            </CardContent>
          </Card>
        ) : isJoined && effectiveParticipant ? (
          <div className="space-y-5">
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold sm:text-xl">
                    {info.meeting.title}
                  </h1>
                  <StatusBadge value={info.meeting.meeting_status} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {info.meeting.batch
                    ? `${info.meeting.batch.course.course_name} • ${info.meeting.batch.batch_name}`
                    : "Open Academy Session"}{" "}
                  • Host: {info.meeting.host_user.full_name}
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {effectiveParticipant.displayName} ({effectiveParticipant.roleLabel})
                </span>
              </div>
            </div>

            <VisionLoopStage
              title={info.meeting.title}
              roomCode={info.meeting.room_code}
              displayName={effectiveParticipant.displayName}
              roleLabel={effectiveParticipant.roleLabel}
              onLeave={handleLeave}
            />
          </div>
        ) : (
          <div className="mx-auto grid max-w-4xl gap-6 lg:grid-cols-5">
            {/* Left: Meeting Summary Card */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="mb-2 flex items-center gap-2">
                  <StatusBadge value={info.meeting.meeting_status} />
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    {info.meeting.short_code}
                  </Badge>
                </div>
                <CardTitle className="text-lg">{info.meeting.title}</CardTitle>
                <CardDescription>
                  {info.meeting.description ||
                    "Enter your email to verify group access and join this VisionLoop video session."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                  <div>
                    <p className="font-semibold text-foreground">
                      {info.meeting.batch
                        ? info.meeting.batch.batch_name
                        : "Instant Open Group Meet"}
                    </p>
                    <p className="text-muted-foreground">
                      {info.meeting.batch
                        ? info.meeting.batch.course.course_name
                        : info.meeting.tenant.name}{" "}
                      • Host: {info.meeting.host_user.full_name}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3">
                  <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                  <div>
                    <p className="font-semibold text-foreground">
                      {info.meeting.scheduled_start
                        ? formatTenantDateTime(
                            info.meeting.scheduled_start,
                            info.meeting.tenant.timezone
                          )
                        : "Instant / Anytime Access"}
                    </p>
                    <p className="text-muted-foreground">
                      {info.meeting.link_expires_at
                        ? `Link expires ${formatTenantDateTime(
                            info.meeting.link_expires_at,
                            info.meeting.tenant.timezone
                          )}`
                        : "Active until closed by organizer"}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Right: Email Verification / Request to Join Card */}
            <Card className="lg:col-span-3">
              {step === "EMAIL" && (
                <>
                  <CardHeader>
                    <CardTitle>Verify Email &amp; Join Meeting</CardTitle>
                    <CardDescription>
                      Students and invited members can enter their academy email to join directly without portal login.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        verifyMutation.mutate();
                      }}
                      className="space-y-4"
                    >
                      <div className="space-y-1.5">
                        <Label htmlFor="meet-email">Email Address *</Label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                          <Input
                            id="meet-email"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="student@example.com"
                            className="pl-9"
                          />
                        </div>
                      </div>
                      <Button
                        type="submit"
                        disabled={verifyMutation.isPending}
                        className="w-full"
                      >
                        {verifyMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Video className="h-4 w-4" />
                        )}
                        Verify Email &amp; Join
                      </Button>
                    </form>
                  </CardContent>
                </>
              )}

              {step === "REQUEST_FORM" && (
                <>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <UserPlus className="h-5 w-5 text-indigo-500" />
                      Request Meeting Access
                    </CardTitle>
                    <CardDescription>
                      <strong>{email}</strong> is not in this session&apos;s verified student roster. Submit a quick request and the academy admin can accept you right into the room.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        requestJoinMutation.mutate();
                      }}
                      className="space-y-4"
                    >
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label>Email *</Label>
                          <Input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Your Full Name *</Label>
                          <Input
                            required
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Enter your name"
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Contact Number (optional)</Label>
                        <Input
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+1 555-0199"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Note for Admin (optional)</Label>
                        <Textarea
                          rows={2}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="e.g. Trial athlete joining Coach Marcus's session"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setStep("EMAIL")}
                        >
                          Use Different Email
                        </Button>
                        <Button
                          type="submit"
                          disabled={requestJoinMutation.isPending}
                          className="flex-1"
                        >
                          {requestJoinMutation.isPending && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          Ask to Join Meeting
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </>
              )}

              {step === "PENDING_LOBBY" && (
                <CardContent className="space-y-5 py-10 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
                    <Loader2 className="h-7 w-7 animate-spin" />
                  </div>
                  <div>
                    <StatusBadge value="PENDING" label="Waiting for Admin Approval" />
                    <h2 className="mt-3 text-lg font-bold">
                      Asking the Host to Let You In
                    </h2>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                      Your request for <strong>{email}</strong> has been sent. You will enter the meeting automatically as soon as the admin clicks Accept.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setStep("EMAIL")}
                  >
                    Use Another Email
                  </Button>
                </CardContent>
              )}

              {step === "REJECTED" && (
                <CardContent className="space-y-4 py-10 text-center">
                  <ShieldAlert className="mx-auto h-12 w-12 text-rose-500" />
                  <div>
                    <StatusBadge value="REJECTED" label="Request Declined" />
                    <h2 className="mt-3 text-lg font-bold">Unable to Join Meeting</h2>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                      {rejectionReason ??
                        "The academy admin declined your join request for this session."}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRejectionReason(null);
                      setStep("EMAIL");
                    }}
                  >
                    Try Another Email
                  </Button>
                </CardContent>
              )}
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
