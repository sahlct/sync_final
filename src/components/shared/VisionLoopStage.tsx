"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  PhoneOff,
  Users,
  Video,
  VideoOff,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface RemotePeerInfo {
  peer_key: string;
  display_name: string;
  role_label: string;
  audio_on: boolean;
  video_on: boolean;
}

interface SignalMessage {
  id: string;
  from_peer: string;
  kind: "OFFER" | "ANSWER" | "ICE";
  payload: unknown;
}

interface SignalApiResponse {
  success: boolean;
  data?: {
    peers: RemotePeerInfo[];
    signals: SignalMessage[];
    iceServers: RTCIceServer[];
  };
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function RemotePeerTile({
  peer,
  stream,
  connState,
  onAudioBlocked,
  unlockCounter,
}: {
  peer: RemotePeerInfo;
  stream: MediaStream | undefined;
  connState?: RTCPeerConnectionState;
  onAudioBlocked: () => void;
  unlockCounter: number;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastAudioTrackIdRef = useRef<string | null>(null);

  useEffect(() => {
    const vEl = videoRef.current;
    const aEl = audioRef.current;
    if (!stream) {
      if (vEl) vEl.srcObject = null;
      if (aEl) aEl.srcObject = null;
      lastAudioTrackIdRef.current = null;
      return;
    }

    if (vEl) {
      const videoTracks = stream.getVideoTracks();
      vEl.srcObject = videoTracks.length > 0 ? new MediaStream(videoTracks) : null;
      vEl.muted = true; // Audio plays via dedicated unmuted <audio> element
      if (videoTracks.length > 0) {
        vEl.play().catch(() => {});
      }
    }

    if (aEl) {
      const audioTracks = stream.getAudioTracks();
      const firstAudioId = audioTracks[0]?.id ?? null;
      if (audioTracks.length > 0) {
        if (lastAudioTrackIdRef.current !== firstAudioId || unlockCounter > 0) {
          if (lastAudioTrackIdRef.current !== firstAudioId) {
            aEl.srcObject = new MediaStream(audioTracks);
            lastAudioTrackIdRef.current = firstAudioId;
          }
          aEl.muted = false;
          aEl.volume = 1;
          aEl.play().catch((err: unknown) => {
            const name =
              err && typeof err === "object" && "name" in err
                ? String((err as { name: string }).name)
                : "";
            if (name === "NotAllowedError") {
              onAudioBlocked();
            }
          });
        }
      } else {
        aEl.srcObject = null;
        lastAudioTrackIdRef.current = null;
      }
    }
  }, [stream, unlockCounter, onAudioBlocked]);

  const showVideo = peer.video_on && !!stream && stream.getVideoTracks().length > 0;

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-border bg-slate-950 shadow-md">
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className={`h-full w-full object-cover ${
          showVideo ? "opacity-100" : "opacity-0"
        }`}
      />
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

      {!showVideo && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/95 text-slate-200">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-indigo-600/25 text-lg font-bold text-indigo-300 ring-2 ring-indigo-500/40">
            {getInitials(peer.display_name)}
          </div>
          <p className="mt-2.5 text-xs font-medium text-slate-400">
            {connState === "connected"
              ? "Camera off"
              : "Connecting video & audio..."}
          </p>
        </div>
      )}

      {connState && connState !== "connected" && (
        <div className="absolute right-3 top-3 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-amber-300 backdrop-blur-md">
          {connState === "failed" ? "Reconnecting..." : "Connecting..."}
        </div>
      )}

      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
        <div className="truncate rounded-xl bg-black/65 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
          {peer.display_name} ({peer.role_label})
        </div>
        {!peer.audio_on && (
          <div
            title="Microphone muted"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white shadow-sm"
          >
            <MicOff className="h-3.5 w-3.5" />
          </div>
        )}
      </div>
    </div>
  );
}

interface VisionLoopStageProps {
  meetingId: string;
  title: string;
  displayName: string;
  roleLabel: string;
  onLeave?: () => void;
  leaveLabel?: string;
  extraControls?: React.ReactNode;
}

export function VisionLoopStage({
  meetingId,
  displayName,
  roleLabel,
  onLeave,
  leaveLabel = "Leave Meeting",
  extraControls,
}: VisionLoopStageProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [hasAudioDevice, setHasAudioDevice] = useState(true);
  const [hasVideoDevice, setHasVideoDevice] = useState(true);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [unlockCounter, setUnlockCounter] = useState(0);

  const [remotePeers, setRemotePeers] = useState<RemotePeerInfo[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [connStates, setConnStates] = useState<
    Record<string, RTCPeerConnectionState>
  >({});

  const audioOnRef = useRef(true);
  const videoOnRef = useRef(true);

  const handleAudioBlocked = useCallback(() => {
    setAudioBlocked(true);
  }, []);

  useEffect(() => {
    let active = true;
    const peerKey = `p_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    const pcs = new Map<string, RTCPeerConnection>();
    const remoteMediaMap = new Map<string, MediaStream>();
    const queuedIce = new Map<string, RTCIceCandidateInit[]>();
    const processedSignalIds = new Set<string>();
    const ackQueue = new Set<string>();
    let outgoingSignals: Array<{
      toPeer: string;
      kind: "OFFER" | "ANSWER" | "ICE";
      payload: unknown;
    }> = [];
    let iceServers: RTCIceServer[] = [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" },
    ];
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let inFlight = false;

    function syncRemoteStreamsState() {
      if (!active) return;
      const obj: Record<string, MediaStream> = {};
      remoteMediaMap.forEach((ms, key) => {
        obj[key] = ms;
      });
      setRemoteStreams(obj);
    }

    function updateConnState(remoteKey: string, state: RTCPeerConnectionState) {
      if (!active) return;
      setConnStates((prev) => ({ ...prev, [remoteKey]: state }));
    }

    function enqueueSignal(
      toPeer: string,
      kind: "OFFER" | "ANSWER" | "ICE",
      payload: unknown,
      immediate = false
    ) {
      outgoingSignals.push({ toPeer, kind, payload });
      if (immediate) {
        if (flushTimer) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        void exchangeSignals();
      } else if (!flushTimer) {
        flushTimer = setTimeout(() => {
          flushTimer = null;
          void exchangeSignals();
        }, 120);
      }
    }

    function closePeerConnection(remoteKey: string) {
      const pc = pcs.get(remoteKey);
      if (pc) {
        try {
          pc.close();
        } catch {
          // ignore
        }
        pcs.delete(remoteKey);
      }
      remoteMediaMap.delete(remoteKey);
      queuedIce.delete(remoteKey);
      if (active) {
        syncRemoteStreamsState();
        setConnStates((prev) => {
          const next = { ...prev };
          delete next[remoteKey];
          return next;
        });
      }
    }

    function getOrCreatePeerConnection(remoteKey: string): RTCPeerConnection {
      const existing = pcs.get(remoteKey);
      if (existing) return existing;

      const pc = new RTCPeerConnection({
        iceServers,
        iceCandidatePoolSize: 4,
      });

      const localStream = localStreamRef.current;
      if (localStream) {
        const audioTracks = localStream.getAudioTracks();
        const videoTracks = localStream.getVideoTracks();
        audioTracks.forEach((t) => pc.addTrack(t, localStream));
        videoTracks.forEach((t) => pc.addTrack(t, localStream));
        if (audioTracks.length === 0) {
          pc.addTransceiver("audio", { direction: "recvonly" });
        }
        if (videoTracks.length === 0) {
          pc.addTransceiver("video", { direction: "recvonly" });
        }
      } else {
        pc.addTransceiver("audio", { direction: "recvonly" });
        pc.addTransceiver("video", { direction: "recvonly" });
      }

      pc.ontrack = (event) => {
        let ms = remoteMediaMap.get(remoteKey);
        if (!ms) {
          ms = new MediaStream();
          remoteMediaMap.set(remoteKey, ms);
        }
        const already = ms.getTracks().some((t) => t.id === event.track.id);
        if (!already) {
          ms.addTrack(event.track);
        }
        // Trigger React state refresh with a fresh wrapper reference so RemotePeerTile updates tracks
        remoteMediaMap.set(remoteKey, new MediaStream(ms.getTracks()));
        syncRemoteStreamsState();
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          enqueueSignal(remoteKey, "ICE", event.candidate.toJSON(), false);
        }
      };

      pc.onconnectionstatechange = () => {
        updateConnState(remoteKey, pc.connectionState);
        if (pc.connectionState === "failed" && peerKey > remoteKey) {
          void sendOfferToPeer(remoteKey, pc, true);
        }
      };

      pcs.set(remoteKey, pc);
      return pc;
    }

    async function sendOfferToPeer(
      remoteKey: string,
      pc: RTCPeerConnection,
      iceRestart = false
    ) {
      try {
        const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
        await pc.setLocalDescription(offer);
        if (pc.localDescription) {
          enqueueSignal(remoteKey, "OFFER", pc.localDescription.toJSON(), true);
        }
      } catch {
        // Ignore transient negotiation errors
      }
    }

    async function flushQueuedIce(remoteKey: string, pc: RTCPeerConnection) {
      const list = queuedIce.get(remoteKey);
      if (!list || list.length === 0 || !pc.remoteDescription) return;
      queuedIce.delete(remoteKey);
      for (const cand of list) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // Ignore stale candidates
        }
      }
    }

    async function handleIncomingSignal(sig: SignalMessage) {
      if (processedSignalIds.has(sig.id)) {
        ackQueue.add(sig.id);
        return;
      }
      processedSignalIds.add(sig.id);
      ackQueue.add(sig.id);

      const pc = getOrCreatePeerConnection(sig.from_peer);
      try {
        if (sig.kind === "OFFER") {
          const desc = sig.payload as RTCSessionDescriptionInit;
          if (pc.signalingState === "have-local-offer") {
            if (peerKey > sig.from_peer) {
              // Impolite peer ignores concurrent incoming offer to avoid glare
              return;
            }
            await pc.setLocalDescription({ type: "rollback" });
          }
          await pc.setRemoteDescription(new RTCSessionDescription(desc));
          await flushQueuedIce(sig.from_peer, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (pc.localDescription) {
            enqueueSignal(sig.from_peer, "ANSWER", pc.localDescription.toJSON(), true);
          }
        } else if (sig.kind === "ANSWER") {
          if (pc.signalingState === "have-local-offer") {
            const desc = sig.payload as RTCSessionDescriptionInit;
            await pc.setRemoteDescription(new RTCSessionDescription(desc));
            await flushQueuedIce(sig.from_peer, pc);
          }
        } else if (sig.kind === "ICE") {
          const cand = sig.payload as RTCIceCandidateInit;
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          } else {
            const existingQueue = queuedIce.get(sig.from_peer) ?? [];
            existingQueue.push(cand);
            queuedIce.set(sig.from_peer, existingQueue);
          }
        }
      } catch {
        // Ignore out-of-order signaling frame
      }
    }

    async function exchangeSignals() {
      if (!active || inFlight) return;
      inFlight = true;
      const toSend = outgoingSignals;
      outgoingSignals = [];
      const toAck = Array.from(ackQueue);
      ackQueue.clear();

      try {
        const res = await fetch("/api/visionloop/signal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            meetingId,
            peerKey,
            audioOn: audioOnRef.current,
            videoOn: videoOnRef.current,
            outgoingSignals: toSend,
            ackSignalIds: toAck,
          }),
        });
        if (!res.ok) {
          return;
        }
        const json = (await res.json()) as SignalApiResponse;
        if (!active || !json.success || !json.data) return;

        if (Array.isArray(json.data.iceServers) && json.data.iceServers.length > 0) {
          iceServers = json.data.iceServers;
        }

        const peers = json.data.peers ?? [];
        setRemotePeers(peers);

        const activeKeySet = new Set(peers.map((p) => p.peer_key));
        for (const knownKey of Array.from(pcs.keys())) {
          if (!activeKeySet.has(knownKey)) {
            closePeerConnection(knownKey);
          }
        }

        for (const sig of json.data.signals ?? []) {
          await handleIncomingSignal(sig);
        }

        for (const peer of peers) {
          if (!pcs.has(peer.peer_key)) {
            const pc = getOrCreatePeerConnection(peer.peer_key);
            if (peerKey > peer.peer_key) {
              void sendOfferToPeer(peer.peer_key, pc);
            }
          }
        }
      } catch {
        // Ignore transient network errors and retry next interval
      } finally {
        inFlight = false;
      }
    }

    function sendLeaveBeacon() {
      const payload = JSON.stringify({
        meetingId,
        peerKey,
        leaving: true,
      });
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        navigator.sendBeacon(
          "/api/visionloop/signal",
          new Blob([payload], { type: "application/json" })
        );
      } else {
        void fetch("/api/visionloop/signal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          keepalive: true,
          body: payload,
        });
      }
    }

    async function initMediaAndJoin() {
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        } catch {
          stream = null;
        }
      }

      if (!active) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      const gotAudio = (stream?.getAudioTracks().length ?? 0) > 0;
      const gotVideo = (stream?.getVideoTracks().length ?? 0) > 0;
      audioOnRef.current = gotAudio;
      videoOnRef.current = gotVideo;
      setHasAudioDevice(gotAudio);
      setHasVideoDevice(gotVideo);
      setMicOn(gotAudio);
      setCamOn(gotVideo);

      if (localVideoRef.current && stream && gotVideo) {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.muted = true;
        localVideoRef.current.play().catch(() => {});
      }

      await exchangeSignals();
      if (!active) return;

      pollTimer = setInterval(() => {
        void exchangeSignals();
      }, 1500);
    }

    window.addEventListener("beforeunload", sendLeaveBeacon);
    void initMediaAndJoin();

    return () => {
      active = false;
      window.removeEventListener("beforeunload", sendLeaveBeacon);
      if (flushTimer) clearTimeout(flushTimer);
      if (pollTimer) clearInterval(pollTimer);
      sendLeaveBeacon();
      pcs.forEach((pc) => {
        try {
          pc.close();
        } catch {
          // ignore
        }
      });
      pcs.clear();
      remoteMediaMap.clear();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    };
  }, [meetingId]);

  function toggleCam() {
    if (!hasVideoDevice) return;
    const next = !camOn;
    setCamOn(next);
    videoOnRef.current = next;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  }

  function toggleMic() {
    if (!hasAudioDevice) return;
    const next = !micOn;
    setMicOn(next);
    audioOnRef.current = next;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  }

  function enableAudioPlayback() {
    setAudioBlocked(false);
    setUnlockCounter((c) => c + 1);
  }

  const totalPeople = 1 + remotePeers.length;
  const gridColsClass =
    totalPeople === 1
      ? "grid-cols-1"
      : totalPeople === 2
        ? "grid-cols-1 md:grid-cols-2"
        : totalPeople <= 4
          ? "grid-cols-1 sm:grid-cols-2"
          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";

  return (
    <div className="space-y-4">
      {audioBlocked && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 font-medium text-amber-700 dark:text-amber-300">
            <Volume2 className="h-4 w-4 shrink-0" />
            <span>
              Your browser paused incoming meeting audio. Tap to unmute remote speakers.
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={enableAudioPlayback}
            className="bg-amber-600 text-white hover:bg-amber-700"
          >
            <Volume2 className="h-3.5 w-3.5" /> Enable Sound
          </Button>
        </div>
      )}

      {/* Participant Grid */}
      <div className={`grid gap-4 ${gridColsClass}`}>
        {/* Local Participant Tile */}
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-border bg-slate-950 shadow-md">
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={`h-full w-full -scale-x-100 object-cover ${
              camOn && hasVideoDevice ? "opacity-100" : "opacity-0"
            }`}
          />
          {(!camOn || !hasVideoDevice) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/95 text-slate-200">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-indigo-600/25 text-lg font-bold text-indigo-300 ring-2 ring-indigo-500/40">
                {getInitials(displayName)}
              </div>
              <p className="mt-2.5 text-xs font-medium text-slate-400">
                {hasVideoDevice ? "Camera turned off" : "No camera detected (audio/view mode)"}
              </p>
            </div>
          )}

          {totalPeople === 1 && (
            <div className="absolute right-3 top-3 rounded-full bg-black/60 px-3 py-1 text-[11px] font-medium text-slate-200 backdrop-blur-md">
              Waiting for other participants...
            </div>
          )}

          <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
            <div className="truncate rounded-xl bg-black/65 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
              {displayName} ({roleLabel}) • You
            </div>
            {(!micOn || !hasAudioDevice) && (
              <div
                title="Microphone muted"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white shadow-sm"
              >
                <MicOff className="h-3.5 w-3.5" />
              </div>
            )}
          </div>
        </div>

        {/* Remote Participants Tiles */}
        {remotePeers.map((peer) => (
          <RemotePeerTile
            key={peer.peer_key}
            peer={peer}
            stream={remoteStreams[peer.peer_key]}
            connState={connStates[peer.peer_key]}
            onAudioBlocked={handleAudioBlocked}
            unlockCounter={unlockCounter}
          />
        ))}
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-border bg-card p-3">
        <div className="inline-flex items-center gap-1.5 rounded-xl bg-muted px-3 py-2 text-xs font-semibold text-foreground">
          <Users className="h-3.5 w-3.5 text-indigo-500" />
          <span>{totalPeople} in call</span>
        </div>
        <Button
          type="button"
          variant={micOn ? "secondary" : "destructive"}
          disabled={!hasAudioDevice}
          onClick={toggleMic}
          className="text-xs font-semibold"
        >
          {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          {micOn ? "Mute" : "Unmute"}
        </Button>
        <Button
          type="button"
          variant={camOn ? "secondary" : "destructive"}
          disabled={!hasVideoDevice}
          onClick={toggleCam}
          className="text-xs font-semibold"
        >
          {camOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          {camOn ? "Stop Video" : "Start Video"}
        </Button>
        {audioBlocked && (
          <Button
            type="button"
            variant="outline"
            onClick={enableAudioPlayback}
            className="text-xs font-semibold"
          >
            <Volume2 className="h-4 w-4" /> Enable Sound
          </Button>
        )}
        {extraControls}
        {onLeave && (
          <Button
            type="button"
            variant="destructive"
            onClick={onLeave}
            className="text-xs font-semibold"
          >
            <PhoneOff className="h-4 w-4" /> {leaveLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
