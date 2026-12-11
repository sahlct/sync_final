"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  ShieldAlert,
  Users,
  Video,
  VideoOff,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface MeetingRoomDetail {
  id: string;
  title: string;
  description: string | null;
  room_code: string;
  scheduled_start: string;
  allow_parents: boolean;
  meeting_status: string;
  host_user: { id: string; full_name: string };
  batch: {
    batch_name: string;
    course: { course_name: string };
    batch_coaches: Array<{ coach: { coach_name: string } }>;
    enrollments: Array<{ student: { std_name: string } }>;
  };
}

export function VisionLoopRoom() {
  const { tenant, roomCode } = useParams<{ tenant: string; roomCode: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const portalLower = session?.activePortal.toLowerCase() ?? "admin";

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [useJitsiEmbed, setUseJitsiEmbed] = useState(false);

  const { data: meeting, isLoading, error } = useQuery({
    queryKey: ["visionloop-room", tenant, roomCode],
    queryFn: async () => {
      const res = await apiRequest<MeetingRoomDetail>(
        `/api/tenant/${tenant}/visionloop/${roomCode}`
      );
      return res.data;
    },
    retry: false,
  });

  const statusMutation = useMutation({
    mutationFn: (nextStatus: "LIVE" | "ENDED") =>
      apiRequest(`/api/tenant/${tenant}/visionloop/${meeting!.id}`, {
        method: "PATCH",
        body: JSON.stringify({ meeting_status: nextStatus }),
      }),
    onSuccess: async (res) => {
      toast({ title: "Room updated", description: res.message, variant: "success" });
      await queryClient.invalidateQueries({
        queryKey: ["visionloop-room", tenant, roomCode],
      });
    },
  });

  useEffect(() => {
    let mounted = true;
    async function startPreview() {
      if (useJitsiEmbed || !meeting) return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        // Camera/mic might not be available on headless devices
      }
    }
    startPreview();
    return () => {
      mounted = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [meeting, useJitsiEmbed]);

  function toggleCam() {
    const next = !camOn;
    setCamOn(next);
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  }

  function toggleMic() {
    const next = !micOn;
    setMicOn(next);
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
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

  const isHostOrAdmin =
    session?.activePortal === "ADMIN" ||
    session?.activePortal === "COACH";

  return (
    <div className="space-y-5">
      <PageHeader
        title={meeting.title}
        description={`${meeting.batch.course.course_name} • ${meeting.batch.batch_name} • Room: ${meeting.room_code}`}
        backHref={`/${tenant}/${portalLower}/visionloop`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={meeting.meeting_status} />
            <button
              type="button"
              onClick={() => setUseJitsiEmbed((v) => !v)}
              className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-muted"
            >
              {useJitsiEmbed ? "Use Local WebRTC Stage" : "Launch Multi-Peer Jitsi Bridge"}
            </button>
            {isHostOrAdmin && meeting.meeting_status !== "LIVE" && (
              <button
                type="button"
                onClick={() => statusMutation.mutate("LIVE")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Radio className="h-3.5 w-3.5" /> Go Live
              </button>
            )}
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-4">
        <div className="space-y-4 lg:col-span-3">
          <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-border bg-slate-950 shadow-xl">
            {useJitsiEmbed ? (
              <iframe
                title={meeting.title}
                src={`https://meet.jit.si/${encodeURIComponent(
                  meeting.room_code
                )}#userInfo.displayName=${encodeURIComponent(
                  session?.user.full_name ?? "Sync360 User"
                )}`}
                allow="camera; microphone; fullscreen; display-capture; autoplay"
                className="h-full w-full border-0"
              />
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className={`h-full w-full object-cover ${
                    camOn ? "opacity-100" : "opacity-0"
                  }`}
                />
                {!camOn && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300">
                    <VideoOff className="h-12 w-12" />
                    <p className="mt-2 text-sm font-medium">Camera turned off</p>
                  </div>
                )}
                <div className="absolute bottom-4 left-4 rounded-xl bg-black/65 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
                  {session?.user.full_name} ({session?.activeRole.name})
                </div>
              </>
            )}
          </div>

          {/* Controls Bar */}
          <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-border bg-card p-3">
            <button
              type="button"
              onClick={toggleMic}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
                micOn
                  ? "bg-muted text-foreground"
                  : "bg-rose-600 text-white"
              }`}
            >
              {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              {micOn ? "Mute" : "Unmute"}
            </button>
            <button
              type="button"
              onClick={toggleCam}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
                camOn
                  ? "bg-muted text-foreground"
                  : "bg-rose-600 text-white"
              }`}
            >
              {camOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
              {camOn ? "Stop Video" : "Start Video"}
            </button>
            {isHostOrAdmin && (
              <button
                type="button"
                onClick={() => statusMutation.mutate("ENDED")}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <PhoneOff className="h-4 w-4" /> End Meeting
              </button>
            )}
          </div>
        </div>

        {/* Participant Roster */}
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
            <div>
              <p className="font-semibold text-muted-foreground">Batch Coaches</p>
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
              <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto">
                {meeting.batch.enrollments.map((e, i) => (
                  <li key={i}>{e.student.std_name}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl bg-muted/60 p-2.5">
              <p className="font-semibold">
                Parents: {meeting.allow_parents ? "Invited" : "Restricted"}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
