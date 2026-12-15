"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronRight,
  Gauge,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  MoreVertical,
  PhoneOff,
  Pin,
  PinOff,
  Send,
  SwitchCamera,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type DataMode = "saver" | "standard" | "audio";

const DATA_MODE_CONFIG: Record<
  DataMode,
  {
    label: string;
    hint: string;
    width: number;
    height: number;
    fps: number;
    maxVideoKbps: number;
    maxAudioKbps: number;
  }
> = {
  saver: {
    label: "Data Saver",
    hint: "Low data (360p • 15fps • ~160 kbps)",
    width: 480,
    height: 360,
    fps: 15,
    maxVideoKbps: 160,
    maxAudioKbps: 28,
  },
  standard: {
    label: "Standard",
    hint: "Balanced (480p • 20fps • ~400 kbps)",
    width: 640,
    height: 480,
    fps: 20,
    maxVideoKbps: 400,
    maxAudioKbps: 40,
  },
  audio: {
    label: "Audio Only",
    hint: "Minimal data (Voice only)",
    width: 480,
    height: 360,
    fps: 15,
    maxVideoKbps: 0,
    maxAudioKbps: 24,
  },
};

interface RemotePeerInfo {
  peer_key: string;
  display_name: string;
  role_label: string;
  audio_on: boolean;
  video_on: boolean;
  screen_on?: boolean;
}

interface SignalMessage {
  id: string;
  from_peer: string;
  kind: "OFFER" | "ANSWER" | "ICE";
  payload: unknown;
}

interface ChatMessageItem {
  id: string;
  sender_peer: string;
  sender_name: string;
  sender_role: string;
  message: string;
  created_at: string;
}

interface SignalApiResponse {
  success: boolean;
  data?: {
    peers: RemotePeerInfo[];
    signals: SignalMessage[];
    messages?: ChatMessageItem[];
    messagesMode?: "full" | "delta";
    iceServers?: RTCIceServer[];
  };
}

interface StageParticipant {
  key: string;
  isSelf: boolean;
  displayName: string;
  shortName: string;
  shortLabel: string;
  audioOn: boolean;
  videoOn: boolean;
  screenOn: boolean;
  hasMediaVideo: boolean;
  stream: MediaStream | null;
  connState?: RTCPeerConnectionState;
}

const AVATAR_BG_CLASSES = [
  "bg-rose-600 text-white",
  "bg-emerald-600 text-white",
  "bg-indigo-600 text-white",
  "bg-teal-600 text-white",
  "bg-amber-600 text-white",
  "bg-violet-600 text-white",
];

function getAvatarBgClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_BG_CLASSES[Math.abs(hash) % AVATAR_BG_CLASSES.length];
}

function getInitials(name: string): string {
  const cleaned = formatShortName(name);
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatShortName(rawName: string): string {
  return (
    rawName
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .replace(/\s+/g, " ")
      .trim() || rawName
  );
}

function formatShortRole(rawRole: string): string {
  const normalized = rawRole.trim().toLowerCase();
  if (normalized.includes("admin")) return "Admin";
  if (normalized.includes("guest") || normalized.includes("approved")) {
    return "Guest";
  }
  if (normalized.includes("coach")) return "Coach";
  if (normalized.includes("student") || normalized.includes("athlete")) {
    return "Student";
  }
  if (normalized.includes("parent")) return "Parent";
  return formatShortName(rawRole) || "Member";
}

function formatTileTag(name: string, roleLabel: string, isSelf: boolean): string {
  const shortName = formatShortName(name);
  if (isSelf) return `${shortName} - You`;
  const shortRole = formatShortRole(roleLabel);
  return `${shortName} - ${shortRole}`;
}

/**
 * Shapes SDP conservatively for low internet consumption:
 * sets `b=AS:` video ceiling and enables Opus DTX (`usedtx=1`) so silence consumes ~0 kbps.
 */
function shapeSdpForLowBandwidth(
  sdp: string,
  videoKbps: number,
  audioKbps: number
): string {
  const lines = sdp.split(/\r\n/);
  const out: string[] = [];
  let section: "none" | "audio" | "video" = "none";
  let videoBwInjected = false;
  let opusPayload: string | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    if (line.startsWith("m=audio ")) {
      section = "audio";
    } else if (line.startsWith("m=video ")) {
      section = "video";
      videoBwInjected = false;
    } else if (line.startsWith("m=")) {
      section = "none";
    }

    if (section === "video") {
      if (line.startsWith("b=AS:")) continue;
      if (line.startsWith("c=") && !videoBwInjected) {
        out.push(line);
        const cap = Math.max(64, videoKbps);
        out.push(`b=AS:${cap}`);
        videoBwInjected = true;
        continue;
      }
    }

    if (section === "audio") {
      const rtpmapMatch = line.match(/^a=rtpmap:(\d+)\s+opus\/48000/i);
      if (rtpmapMatch) {
        opusPayload = rtpmapMatch[1];
      }
      if (opusPayload && line.startsWith(`a=fmtp:${opusPayload} `)) {
        let updated = line;
        if (!updated.includes("usedtx=")) updated += ";usedtx=1";
        if (!updated.includes("maxaveragebitrate=")) {
          updated += `;maxaveragebitrate=${audioKbps * 1000}`;
        }
        out.push(updated);
        continue;
      }
    }

    out.push(line);
  }

  return out.join("\r\n");
}

/**
 * Applies adaptive RTCRtpSender bitrate, framerate, and pause state across peer connections.
 */
async function applySenderBandwidthCap(
  pc: RTCPeerConnection,
  mode: DataMode,
  peerCount: number,
  videoActive: boolean,
  isScreenSharing: boolean
) {
  const cfg = DATA_MODE_CONFIG[mode];
  const adaptiveVideoKbps = isScreenSharing
    ? 350
    : mode === "audio" || !videoActive
      ? 0
      : mode === "saver"
        ? peerCount <= 2
          ? cfg.maxVideoKbps
          : peerCount <= 4
            ? 110
            : 80
        : peerCount <= 2
          ? cfg.maxVideoKbps
          : 250;

  const adaptiveFps = isScreenSharing
    ? 8
    : mode === "saver" && peerCount > 2
      ? 12
      : cfg.fps;

  for (const sender of pc.getSenders()) {
    const kind = sender.track?.kind;
    if (!kind) continue;

    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) continue;

      if (kind === "video") {
        const shouldSend = isScreenSharing || (videoActive && mode !== "audio");
        for (const enc of params.encodings) {
          enc.active = shouldSend;
          if (shouldSend && adaptiveVideoKbps > 0) {
            enc.maxBitrate = adaptiveVideoKbps * 1000;
            enc.maxFramerate = adaptiveFps;
            if (!isScreenSharing && mode === "saver" && peerCount >= 4) {
              enc.scaleResolutionDownBy = 1.5;
            } else {
              enc.scaleResolutionDownBy = 1;
            }
          }
        }
      } else if (kind === "audio") {
        for (const enc of params.encodings) {
          enc.maxBitrate = cfg.maxAudioKbps * 1000;
        }
      }

      await sender.setParameters(params);
    } catch {
      // Some mobile browsers ignore optional encoding fields; ignore safely
    }
  }
}

function RemoteAudioElement({
  stream,
  unlockCounter,
  onAudioBlocked,
}: {
  stream: MediaStream | undefined;
  unlockCounter: number;
  onAudioBlocked: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastTrackIdRef = useRef<string | null>(null);

  useEffect(() => {
    const aEl = audioRef.current;
    if (!aEl) return;

    if (!stream) {
      aEl.srcObject = null;
      lastTrackIdRef.current = null;
      return;
    }

    const audioTracks = stream.getAudioTracks();
    const firstId = audioTracks[0]?.id ?? null;

    if (audioTracks.length === 0) {
      aEl.srcObject = null;
      lastTrackIdRef.current = null;
      return;
    }

    if (lastTrackIdRef.current !== firstId) {
      aEl.srcObject = new MediaStream(audioTracks);
      lastTrackIdRef.current = firstId;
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
  }, [stream, unlockCounter, onAudioBlocked]);

  return (
    <audio
      ref={audioRef}
      autoPlay
      playsInline
      className="pointer-events-none fixed h-0 w-0 opacity-0"
    />
  );
}

function ParticipantVideoSurface({
  stream,
  active,
  mirror,
  contain,
}: {
  stream: MediaStream | null;
  active: boolean;
  mirror: boolean;
  contain: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const vEl = videoRef.current;
    if (!vEl) return;

    if (!stream || !active) {
      vEl.srcObject = null;
      return;
    }

    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length === 0) {
      vEl.srcObject = null;
      return;
    }

    vEl.srcObject = new MediaStream(videoTracks);
    vEl.muted = true;
    vEl.play().catch(() => {});
  }, [stream, active]);

  return (
    <video
      ref={videoRef}
      autoPlay
      muted
      playsInline
      className={`h-full w-full ${
        contain ? "bg-black object-contain" : "object-cover"
      } ${mirror ? "-scale-x-100" : ""} ${active ? "opacity-100" : "opacity-0"}`}
    />
  );
}

interface VisionLoopStageProps {
  meetingId: string;
  title: string;
  displayName: string;
  roleLabel: string;
  onLeave?: () => void;
  leaveLabel?: string;
}

export function VisionLoopStage({
  meetingId,
  displayName,
  roleLabel,
  onLeave,
  leaveLabel = "Leave Meeting",
}: VisionLoopStageProps) {
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const stripScrollRef = useRef<HTMLDivElement | null>(null);

  const [selfPeerKey, setSelfPeerKey] = useState("self");
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [screenOn, setScreenOn] = useState(false);
  const [dataMode, setDataMode] = useState<DataMode>("saver");

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [displayStream, setDisplayStream] = useState<MediaStream | null>(null);

  const [hasAudioDevice, setHasAudioDevice] = useState(true);
  const [hasVideoDevice, setHasVideoDevice] = useState(true);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [isBackCamera, setIsBackCamera] = useState(false);
  const [switchingCam, setSwitchingCam] = useState(false);

  const [audioBlocked, setAudioBlocked] = useState(false);
  const [unlockCounter, setUnlockCounter] = useState(0);

  const [remotePeers, setRemotePeers] = useState<RemotePeerInfo[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [connStates, setConnStates] = useState<
    Record<string, RTCPeerConnectionState>
  >({});

  const [pinnedKey, setPinnedKey] = useState<string | null>(null);
  const [activeSpeakerKey, setActiveSpeakerKey] = useState<string | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [seenMsgCount, setSeenMsgCount] = useState(0);
  const [stageNotice, setStageNotice] = useState<string | null>(null);

  const audioOnRef = useRef(true);
  const videoOnRef = useRef(true);
  const screenOnRef = useRef(false);
  const dataModeRef = useRef<DataMode>("saver");
  const chatOpenRef = useRef(false);
  const lastMessageAtRef = useRef<string | null>(null);
  const needIceServersRef = useRef(true);
  const triggerSyncRef = useRef<((chatMessage?: string) => void) | null>(null);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
  }, [chatOpen]);

  const handleAudioBlocked = useCallback(() => {
    setAudioBlocked(true);
  }, []);

  const unlockAudio = useCallback(() => {
    setAudioBlocked(false);
    setUnlockCounter((c) => c + 1);
  }, []);

  const applyBandwidthAcrossAllPeers = useCallback(
    async (nextMode: DataMode, videoActive: boolean, isScreen: boolean) => {
      const entries = Array.from(pcsRef.current.values());
      const peerCount = Math.max(1, entries.length);
      for (const pc of entries) {
        await applySenderBandwidthCap(
          pc,
          nextMode,
          peerCount,
          videoActive,
          isScreen
        );
      }
    },
    []
  );

  // Sync camera devices dynamically
  const refreshCameraInventory = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === "videoinput");
      setVideoDevices(cams);
      const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(
        navigator.userAgent
      );
      setCanSwitchCamera(cams.length > 1 || (cams.length >= 1 && isMobileUa));
    } catch {
      // ignore enumeration failures
    }
  }, []);

  // Initialize local camera/mic + adaptive low-data multi-peer WebRTC signaling
  useEffect(() => {
    let active = true;
    const peerKey = `p_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    const pcs = pcsRef.current;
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
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    let syncPending = false;
    let queuedChatMessage: string | undefined;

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

    function computeNextPollDelayMs(): number {
      const entries = Array.from(pcs.values());
      if (entries.length === 0) {
        return 3000;
      }
      const hasNegotiating = entries.some(
        (pc) =>
          pc.connectionState === "new" ||
          pc.connectionState === "connecting" ||
          pc.signalingState !== "stable"
      );
      return hasNegotiating ? 1600 : 4500;
    }

    function scheduleNextPoll() {
      if (!active) return;
      if (pollTimer) clearTimeout(pollTimer);
      pollTimer = setTimeout(() => {
        void exchangeSignals().finally(() => {
          if (active) scheduleNextPoll();
        });
      }, computeNextPollDelayMs());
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
        void applyBandwidthAcrossAllPeers(
          dataModeRef.current,
          videoOnRef.current,
          screenOnRef.current
        );
      }
    }

    async function setShapedLocalDescription(
      pc: RTCPeerConnection,
      desc: RTCSessionDescriptionInit
    ) {
      const modeCfg = DATA_MODE_CONFIG[dataModeRef.current];
      const videoKbps = screenOnRef.current
        ? 350
        : modeCfg.maxVideoKbps || 120;
      if (desc.sdp) {
        try {
          const shaped = shapeSdpForLowBandwidth(
            desc.sdp,
            videoKbps,
            modeCfg.maxAudioKbps
          );
          await pc.setLocalDescription({ type: desc.type, sdp: shaped });
          return;
        } catch {
          // Fallback cleanly to unmodified SDP if browser rejects custom fmtp line
        }
      }
      await pc.setLocalDescription(desc);
    }

    function getOrCreatePeerConnection(remoteKey: string): RTCPeerConnection {
      const existing = pcs.get(remoteKey);
      if (existing) return existing;

      const pc = new RTCPeerConnection({
        iceServers,
        iceCandidatePoolSize: 2,
      });

      const localCam = localStreamRef.current;
      const activeScreen = screenStreamRef.current;
      const activeScreenTrack =
        screenOnRef.current && activeScreen
          ? activeScreen.getVideoTracks()[0] ?? null
          : null;

      const audioTracks = localCam?.getAudioTracks() ?? [];
      const videoTracks = localCam?.getVideoTracks() ?? [];

      if (audioTracks.length > 0 && localCam) {
        audioTracks.forEach((t) => pc.addTrack(t, localCam));
      } else {
        pc.addTransceiver("audio", { direction: "recvonly" });
      }

      if (activeScreenTrack && activeScreen) {
        pc.addTrack(activeScreenTrack, activeScreen);
      } else if (videoTracks.length > 0 && localCam) {
        videoTracks.forEach((t) => pc.addTrack(t, localCam));
      } else {
        pc.addTransceiver("video", { direction: "sendrecv" });
      }

      pc.ontrack = (event) => {
        let ms = remoteMediaMap.get(remoteKey);
        if (!ms) {
          ms = new MediaStream();
          remoteMediaMap.set(remoteKey, ms);
        }
        ms.getTracks().forEach((oldTrack) => {
          if (
            oldTrack.kind === event.track.kind &&
            oldTrack.id !== event.track.id
          ) {
            ms!.removeTrack(oldTrack);
          }
        });
        if (!ms.getTracks().some((t) => t.id === event.track.id)) {
          ms.addTrack(event.track);
        }
        if (event.track.kind === "video") {
          event.track.enabled = dataModeRef.current !== "audio";
        }
        event.track.onunmute = () => {
          const current = remoteMediaMap.get(remoteKey);
          if (current) {
            remoteMediaMap.set(remoteKey, new MediaStream(current.getTracks()));
            syncRemoteStreamsState();
          }
        };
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
        if (pc.connectionState === "connected") {
          void applyBandwidthAcrossAllPeers(
            dataModeRef.current,
            videoOnRef.current,
            screenOnRef.current
          );
        } else if (pc.connectionState === "failed" && peerKey > remoteKey) {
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
        const offer = await pc.createOffer(
          iceRestart ? { iceRestart: true } : undefined
        );
        await setShapedLocalDescription(pc, offer);
        await applySenderBandwidthCap(
          pc,
          dataModeRef.current,
          Math.max(1, pcs.size),
          videoOnRef.current,
          screenOnRef.current
        );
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
              return;
            }
            await pc.setLocalDescription({ type: "rollback" });
          }
          await pc.setRemoteDescription(new RTCSessionDescription(desc));
          await flushQueuedIce(sig.from_peer, pc);
          const answer = await pc.createAnswer();
          await setShapedLocalDescription(pc, answer);
          await applySenderBandwidthCap(
            pc,
            dataModeRef.current,
            Math.max(1, pcs.size),
            videoOnRef.current,
            screenOnRef.current
          );
          if (pc.localDescription) {
            enqueueSignal(
              sig.from_peer,
              "ANSWER",
              pc.localDescription.toJSON(),
              true
            );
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

    async function exchangeSignals(chatMessage?: string) {
      if (!active) return;
      if (chatMessage) {
        queuedChatMessage = chatMessage;
      }
      if (inFlight) {
        syncPending = true;
        return;
      }
      inFlight = true;
      const toSend = outgoingSignals;
      outgoingSignals = [];
      const toAck = Array.from(ackQueue);
      ackQueue.clear();
      const pendingChat = queuedChatMessage;
      queuedChatMessage = undefined;

      try {
        const res = await fetch("/api/visionloop/signal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            meetingId,
            peerKey,
            audioOn: audioOnRef.current,
            videoOn: videoOnRef.current && dataModeRef.current !== "audio",
            screenOn: screenOnRef.current,
            ...(lastMessageAtRef.current
              ? { afterMessageAt: lastMessageAtRef.current }
              : {}),
            needIceServers: needIceServersRef.current,
            ...(pendingChat ? { chatMessage: pendingChat } : {}),
            outgoingSignals: toSend,
            ackSignalIds: toAck,
          }),
        });
        if (!res.ok) {
          return;
        }
        const json = (await res.json()) as SignalApiResponse;
        if (!active || !json.success || !json.data) return;
        setSelfPeerKey(peerKey);

        if (
          Array.isArray(json.data.iceServers) &&
          json.data.iceServers.length > 0
        ) {
          iceServers = json.data.iceServers;
          needIceServersRef.current = false;
        }

        const peers = json.data.peers ?? [];
        setRemotePeers(peers);

        if (Array.isArray(json.data.messages) && json.data.messages.length > 0) {
          const incoming = json.data.messages;
          const newest = incoming[incoming.length - 1];
          if (newest?.created_at) {
            lastMessageAtRef.current = newest.created_at;
          }
          if (json.data.messagesMode === "delta") {
            setMessages((prev) => {
              const seen = new Set(prev.map((m) => m.id));
              const appended = incoming.filter((m) => !seen.has(m.id));
              if (appended.length === 0) return prev;
              const nextAll = [...prev, ...appended];
              if (chatOpenRef.current) {
                setSeenMsgCount(nextAll.length);
              }
              return nextAll;
            });
          } else {
            setMessages(incoming);
            if (chatOpenRef.current) {
              setSeenMsgCount(incoming.length);
            }
          }
        }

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
        // Ignore transient network errors and retry on next poll
      } finally {
        inFlight = false;
        if (syncPending && active) {
          syncPending = false;
          void exchangeSignals();
        }
      }
    }

    triggerSyncRef.current = (msg?: string) => {
      void exchangeSignals(msg);
    };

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
      const saverCfg = DATA_MODE_CONFIG.saver;
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: saverCfg.width },
            height: { ideal: saverCfg.height },
            frameRate: { ideal: saverCfg.fps, max: 18 },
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
      setLocalStream(stream);
      setDisplayStream(stream);

      const gotAudio = (stream?.getAudioTracks().length ?? 0) > 0;
      const videoTrack = stream?.getVideoTracks()[0];
      const gotVideo = Boolean(videoTrack);

      audioOnRef.current = gotAudio;
      videoOnRef.current = gotVideo;
      setHasAudioDevice(gotAudio);
      setHasVideoDevice(gotVideo);
      setMicOn(gotAudio);
      setCamOn(gotVideo);

      if (videoTrack) {
        const settings = videoTrack.getSettings();
        if (settings.deviceId) {
          setActiveDeviceId(settings.deviceId);
        }
        if (settings.facingMode === "environment") {
          setFacingMode("environment");
          setIsBackCamera(true);
        }
      }

      await refreshCameraInventory();
      await exchangeSignals();
      if (!active) return;

      scheduleNextPoll();
    }

    window.addEventListener("beforeunload", sendLeaveBeacon);
    navigator.mediaDevices?.addEventListener?.(
      "devicechange",
      refreshCameraInventory
    );
    void initMediaAndJoin();

    return () => {
      active = false;
      triggerSyncRef.current = null;
      window.removeEventListener("beforeunload", sendLeaveBeacon);
      navigator.mediaDevices?.removeEventListener?.(
        "devicechange",
        refreshCameraInventory
      );
      if (flushTimer) clearTimeout(flushTimer);
      if (pollTimer) clearTimeout(pollTimer);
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
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    };
  }, [meetingId, applyBandwidthAcrossAllPeers, refreshCameraInventory]);

  // Monitor audio levels across active streams to highlight/promote active speaker
  useEffect(() => {
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    let ctx: AudioContext | null = null;
    const monitors = new Map<
      string,
      {
        analyser: AnalyserNode;
        data: Uint8Array<ArrayBuffer>;
        source: MediaStreamAudioSourceNode;
      }
    >();

    function syncMonitors() {
      try {
        const candidates: Array<{ key: string; stream: MediaStream }> = [];
        if (localStream && micOn) {
          candidates.push({ key: selfPeerKey, stream: localStream });
        }
        for (const p of remotePeers) {
          const rs = remoteStreams[p.peer_key];
          if (rs && p.audio_on) {
            candidates.push({ key: p.peer_key, stream: rs });
          }
        }

        const activeKeys = new Set(candidates.map((c) => c.key));
        for (const key of Array.from(monitors.keys())) {
          if (!activeKeys.has(key)) {
            monitors.get(key)?.source.disconnect();
            monitors.delete(key);
          }
        }

        if (candidates.length > 0 && !ctx) {
          ctx = new AudioCtx();
        }
        if (!ctx) return;

        for (const item of candidates) {
          if (monitors.has(item.key)) continue;
          const tracks = item.stream.getAudioTracks();
          if (tracks.length === 0) continue;
          const source = ctx.createMediaStreamSource(new MediaStream(tracks));
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          monitors.set(item.key, {
            analyser,
            data: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
            source,
          });
        }
      } catch {
        // Ignore AudioContext restriction errors until user gesture
      }
    }

    syncMonitors();

    const timer = setInterval(() => {
      if (!ctx || ctx.state === "suspended") return;
      let loudestKey: string | null = null;
      let loudestLevel = 12;

      monitors.forEach((m, key) => {
        m.analyser.getByteFrequencyData(m.data);
        let sum = 0;
        for (let i = 0; i < m.data.length; i += 1) {
          sum += m.data[i];
        }
        const avg = sum / m.data.length;
        if (avg > loudestLevel) {
          loudestLevel = avg;
          loudestKey = key;
        }
      });

      if (loudestKey) {
        setActiveSpeakerKey(loudestKey);
      }
    }, 300);

    return () => {
      clearInterval(timer);
      monitors.forEach((m) => {
        try {
          m.source.disconnect();
        } catch {
          // ignore
        }
      });
      monitors.clear();
      if (ctx) {
        void ctx.close().catch(() => {});
      }
    };
  }, [localStream, micOn, remotePeers, remoteStreams, selfPeerKey]);

  async function replaceVideoTrackAcrossPeers(nextTrack: MediaStreamTrack | null) {
    const entries = Array.from(pcsRef.current.values());
    for (const pc of entries) {
      const videoTransceiver = pc
        .getTransceivers()
        .find(
          (tr) =>
            tr.receiver.track?.kind === "video" ||
            tr.sender.track?.kind === "video"
        );
      if (videoTransceiver) {
        await videoTransceiver.sender.replaceTrack(nextTrack).catch(() => {});
      }
    }
    await applyBandwidthAcrossAllPeers(
      dataModeRef.current,
      videoOnRef.current,
      screenOnRef.current
    );
  }

  async function switchCamera() {
    unlockAudio();
    setMenuOpen(false);
    if (!hasVideoDevice || !camOn || screenOn || switchingCam) return;

    setSwitchingCam(true);
    const modeCfg = DATA_MODE_CONFIG[dataModeRef.current];

    try {
      let nextStream: MediaStream | null = null;
      let chosenDevice: MediaDeviceInfo | null = null;
      let nextFacing: "user" | "environment" =
        facingMode === "user" ? "environment" : "user";

      if (videoDevices.length > 1) {
        const currentIdx = activeDeviceId
          ? videoDevices.findIndex((d) => d.deviceId === activeDeviceId)
          : -1;
        const nextIdx = (currentIdx + 1) % videoDevices.length;
        chosenDevice = videoDevices[nextIdx];
        try {
          nextStream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: { exact: chosenDevice.deviceId },
              width: { ideal: modeCfg.width },
              height: { ideal: modeCfg.height },
              frameRate: { ideal: modeCfg.fps, max: 20 },
            },
            audio: false,
          });
        } catch {
          nextStream = null;
        }
      }

      if (!nextStream) {
        try {
          nextStream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { exact: nextFacing },
              width: { ideal: modeCfg.width },
              height: { ideal: modeCfg.height },
              frameRate: { ideal: modeCfg.fps, max: 20 },
            },
            audio: false,
          });
        } catch {
          nextStream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: nextFacing },
              width: { ideal: modeCfg.width },
              height: { ideal: modeCfg.height },
              frameRate: { ideal: modeCfg.fps, max: 20 },
            },
            audio: false,
          });
        }
      }

      const newVideoTrack = nextStream.getVideoTracks()[0];
      if (!newVideoTrack) {
        nextStream.getTracks().forEach((t) => t.stop());
        return;
      }

      const oldStream = localStreamRef.current;
      const oldAudioTracks = oldStream?.getAudioTracks() ?? [];
      oldStream?.getVideoTracks().forEach((t) => t.stop());

      const updatedLocal = new MediaStream([...oldAudioTracks, newVideoTrack]);
      localStreamRef.current = updatedLocal;
      setLocalStream(updatedLocal);
      if (!screenOnRef.current) {
        setDisplayStream(updatedLocal);
      }

      const settings = newVideoTrack.getSettings();
      if (settings.deviceId) {
        setActiveDeviceId(settings.deviceId);
      } else if (chosenDevice) {
        setActiveDeviceId(chosenDevice.deviceId);
      }

      if (settings.facingMode === "environment") {
        nextFacing = "environment";
      } else if (settings.facingMode === "user") {
        nextFacing = "user";
      } else if (chosenDevice?.label) {
        nextFacing = /back|rear|environment/i.test(chosenDevice.label)
          ? "environment"
          : "user";
      }
      setFacingMode(nextFacing);
      setIsBackCamera(
        nextFacing === "environment" ||
          /back|rear|environment/i.test(newVideoTrack.label || "")
      );

      await replaceVideoTrackAcrossPeers(newVideoTrack);
      await refreshCameraInventory();
    } catch {
      setStageNotice("Unable to switch camera on this device.");
      setTimeout(() => setStageNotice(null), 3000);
    } finally {
      setSwitchingCam(false);
    }
  }

  async function changeDataMode(nextMode: DataMode) {
    unlockAudio();
    setDataMode(nextMode);
    dataModeRef.current = nextMode;
    setMenuOpen(false);

    const cfg = DATA_MODE_CONFIG[nextMode];

    // Toggle incoming video playback to save download data in Audio Only mode
    Object.values(remoteStreams).forEach((rs) => {
      rs.getVideoTracks().forEach((t) => {
        t.enabled = nextMode !== "audio";
      });
    });

    if (nextMode === "audio") {
      if (screenOnRef.current) {
        await stopScreenShare();
      }
      setCamOn(false);
      videoOnRef.current = false;
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = false;
      });
    } else {
      const camTracks = localStreamRef.current?.getVideoTracks() ?? [];
      for (const track of camTracks) {
        await track
          .applyConstraints({
            width: { ideal: cfg.width },
            height: { ideal: cfg.height },
            frameRate: { ideal: cfg.fps, max: cfg.fps + 2 },
          })
          .catch(() => {});
        track.enabled = true;
      }
      if (hasVideoDevice && camTracks.length > 0) {
        setCamOn(true);
        videoOnRef.current = true;
      }
    }

    await applyBandwidthAcrossAllPeers(
      nextMode,
      videoOnRef.current,
      screenOnRef.current
    );
    triggerSyncRef.current?.();
  }

  async function stopScreenShare() {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    screenOnRef.current = false;
    setScreenOn(false);

    const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
    if (camTrack) {
      camTrack.enabled = videoOnRef.current && dataModeRef.current !== "audio";
    }
    setDisplayStream(localStreamRef.current);
    await replaceVideoTrackAcrossPeers(camTrack);
    triggerSyncRef.current?.();
  }

  async function startScreenShare() {
    setMenuOpen(false);
    unlockAudio();

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getDisplayMedia
    ) {
      setStageNotice("Screen sharing is not supported in this mobile browser.");
      setTimeout(() => setStageNotice(null), 3500);
      return;
    }

    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 8, max: 10 },
        },
        audio: false,
      });
      const screenTrack = screen.getVideoTracks()[0];
      if (!screenTrack) {
        screen.getTracks().forEach((t) => t.stop());
        return;
      }

      if ("contentHint" in screenTrack) {
        screenTrack.contentHint = "detail";
      }

      screenTrack.onended = () => {
        void stopScreenShare();
      };

      screenStreamRef.current = screen;
      screenOnRef.current = true;
      setScreenOn(true);
      setDisplayStream(screen);
      await replaceVideoTrackAcrossPeers(screenTrack);
      triggerSyncRef.current?.();
    } catch {
      // User cancelled share picker
    }
  }

  function toggleCam() {
    unlockAudio();
    if (!hasVideoDevice || screenOn) return;
    if (dataModeRef.current === "audio") {
      void changeDataMode("saver");
      return;
    }
    const next = !camOn;
    setCamOn(next);
    videoOnRef.current = next;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    void applyBandwidthAcrossAllPeers(
      dataModeRef.current,
      next,
      screenOnRef.current
    );
    triggerSyncRef.current?.();
  }

  function toggleMic() {
    unlockAudio();
    if (!hasAudioDevice) return;
    const next = !micOn;
    setMicOn(next);
    audioOnRef.current = next;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    triggerSyncRef.current?.();
  }

  function sendChatMessage(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    unlockAudio();
    setChatInput("");
    triggerSyncRef.current?.(trimmed);
  }

  function scrollBottomRight() {
    if (stripScrollRef.current) {
      stripScrollRef.current.scrollBy({ left: 220, behavior: "smooth" });
    }
  }

  // Assemble participant list cleanly with short labels
  const participants: StageParticipant[] = useMemo(() => {
    const effectiveLocalCam = camOn && dataMode !== "audio";
    const selfItem: StageParticipant = {
      key: selfPeerKey,
      isSelf: true,
      displayName: formatShortName(displayName),
      shortName: formatShortName(displayName),
      shortLabel: formatTileTag(displayName, roleLabel, true),
      audioOn: micOn && hasAudioDevice,
      videoOn: screenOn || (effectiveLocalCam && hasVideoDevice),
      screenOn,
      hasMediaVideo:
        screenOn ||
        (effectiveLocalCam &&
          hasVideoDevice &&
          (displayStream?.getVideoTracks().length ?? 0) > 0),
      stream: displayStream,
    };

    const remotes: StageParticipant[] = remotePeers.map((p) => {
      const rs = remoteStreams[p.peer_key] ?? null;
      const hasTracks = (rs?.getVideoTracks().length ?? 0) > 0;
      const isVideoOrScreen =
        dataMode !== "audio" && Boolean(p.screen_on || p.video_on);
      return {
        key: p.peer_key,
        isSelf: false,
        displayName: formatShortName(p.display_name),
        shortName: formatShortName(p.display_name),
        shortLabel: formatTileTag(p.display_name, p.role_label, false),
        audioOn: p.audio_on,
        videoOn: isVideoOrScreen,
        screenOn: Boolean(p.screen_on),
        hasMediaVideo: isVideoOrScreen && hasTracks,
        stream: rs,
        connState: connStates[p.peer_key],
      };
    });

    return [selfItem, ...remotes];
  }, [
    selfPeerKey,
    displayName,
    roleLabel,
    micOn,
    hasAudioDevice,
    screenOn,
    camOn,
    dataMode,
    hasVideoDevice,
    displayStream,
    remotePeers,
    remoteStreams,
    connStates,
  ]);

  // Resolve primary stage participant: Pinned -> Presenter -> Active Speaker -> First Remote -> Self
  const mainParticipant = useMemo(() => {
    if (pinnedKey) {
      const found = participants.find((p) => p.key === pinnedKey);
      if (found) return found;
    }
    const presenter = participants.find((p) => p.screenOn);
    if (presenter) return presenter;

    if (activeSpeakerKey) {
      const speaker = participants.find((p) => p.key === activeSpeakerKey);
      if (speaker && (speaker.key !== selfPeerKey || participants.length === 1)) {
        return speaker;
      }
    }

    const firstRemote = participants.find((p) => !p.isSelf);
    if (firstRemote) return firstRemote;
    return participants[0];
  }, [participants, pinnedKey, activeSpeakerKey, selfPeerKey]);

  const bottomParticipants = useMemo(
    () => participants.filter((p) => p.key !== mainParticipant.key),
    [participants, mainParticipant.key]
  );

  const unreadChatCount = chatOpen
    ? 0
    : Math.max(0, messages.length - seenMsgCount);

  return (
    <div className="relative space-y-3">
      {/* Persistent audio elements kept outside conditional stage tiles */}
      {remotePeers.map((peer) => (
        <RemoteAudioElement
          key={peer.peer_key}
          stream={remoteStreams[peer.peer_key]}
          unlockCounter={unlockCounter}
          onAudioBlocked={handleAudioBlocked}
        />
      ))}

      {stageNotice && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center text-xs font-medium text-amber-700 dark:text-amber-300">
          {stageNotice}
        </div>
      )}

      {/* Main Active Stage (Speaker / Presenter / Pinned) */}
      <div className="relative h-[52vh] min-h-[290px] w-full overflow-hidden rounded-3xl border border-border bg-[#202124] shadow-lg sm:h-[58vh] sm:min-h-[380px]">
        <ParticipantVideoSurface
          stream={mainParticipant.stream}
          active={mainParticipant.hasMediaVideo}
          mirror={
            mainParticipant.isSelf && !mainParticipant.screenOn && !isBackCamera
          }
          contain={mainParticipant.screenOn}
        />

        {!mainParticipant.hasMediaVideo && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#202124]">
            <div
              className={`flex h-24 w-24 items-center justify-center rounded-full text-3xl font-semibold shadow-md sm:h-28 sm:w-28 sm:text-4xl ${getAvatarBgClass(
                mainParticipant.shortName
              )}`}
            >
              {getInitials(mainParticipant.shortName)}
            </div>
            {dataMode === "audio" && (
              <p className="mt-3 rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-slate-300">
                Audio Only Mode • Minimal Data
              </p>
            )}
            {participants.length === 1 && (
              <p className="mt-3 text-xs text-slate-400">
                Waiting for others to join...
              </p>
            )}
          </div>
        )}

        {/* Top Bar Overlays Inside Big Tile (Data Badge + Audio Unblock + Camera Switch + Pin) */}
        <div className="absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {mainParticipant.screenOn && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600/90 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                <MonitorUp className="h-3 w-3" /> Presenting
              </span>
            )}
            {dataMode !== "standard" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-medium text-emerald-300 backdrop-blur-md">
                <Gauge className="h-3 w-3" />
                {DATA_MODE_CONFIG[dataMode].label}
              </span>
            )}
            {!mainParticipant.isSelf &&
              mainParticipant.connState &&
              mainParticipant.connState !== "connected" && (
                <span className="rounded-full bg-amber-500/25 px-2.5 py-1 text-[11px] font-medium text-amber-200 backdrop-blur-md">
                  {mainParticipant.connState === "failed"
                    ? "Reconnecting..."
                    : "Connecting..."}
                </span>
              )}
          </div>

          <div className="flex items-center gap-2">
            {audioBlocked && (
              <button
                type="button"
                onClick={unlockAudio}
                title="Tap to enable audio"
                className="flex h-9 items-center gap-1.5 rounded-full bg-amber-500 px-3 text-xs font-semibold text-slate-950 shadow-md hover:bg-amber-400"
              >
                <Volume2 className="h-4 w-4" />
                <span>Unmute Audio</span>
              </button>
            )}
            {hasVideoDevice && camOn && !screenOn && canSwitchCamera && (
              <button
                type="button"
                onClick={() => void switchCamera()}
                disabled={switchingCam}
                title="Switch Front / Back Camera"
                aria-label="Switch camera"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/75 disabled:opacity-50"
              >
                <SwitchCamera className="h-4 w-4" />
              </button>
            )}
            {pinnedKey === mainParticipant.key ? (
              <button
                type="button"
                onClick={() => setPinnedKey(null)}
                title="Unpin speaker"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-900 shadow-md transition hover:bg-slate-200"
              >
                <PinOff className="h-4 w-4" />
              </button>
            ) : (
              participants.length > 1 && (
                <button
                  type="button"
                  onClick={() => setPinnedKey(mainParticipant.key)}
                  title="Pin to stage"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md transition hover:bg-black/70"
                >
                  <Pin className="h-4 w-4" />
                </button>
              )
            )}
          </div>
        </div>

        {/* Bottom-Left Name Chip on Main Stage */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
          <div className="inline-flex max-w-[85%] items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md">
            {!mainParticipant.audioOn && (
              <MicOff className="h-3.5 w-3.5 shrink-0 text-rose-400" />
            )}
            <span className="truncate">{mainParticipant.shortLabel}</span>
          </div>

          {participants.length > 1 && (
            <div className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-slate-200 backdrop-blur-md">
              <Users className="h-3 w-3" />
              <span>{participants.length}</span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Small Participant Boxes (Max 4 visible initially + horizontal right scroll for others) */}
      {bottomParticipants.length > 0 && (
        <div className="relative">
          <div
            ref={stripScrollRef}
            className="flex snap-x gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]"
          >
            {bottomParticipants.map((p) => {
              const count = bottomParticipants.length;
              const tileWidthClass =
                count === 1
                  ? "w-1/2 min-w-[160px] max-w-[230px]"
                  : count === 2
                    ? "w-[calc((100%-0.5rem)/2)] min-w-[calc((100%-0.5rem)/2)]"
                    : count === 3
                      ? "w-[calc((100%-1rem)/3)] min-w-[calc((100%-1rem)/3)]"
                      : "w-[calc((100%-1.5rem)/4)] min-w-[calc((100%-1.5rem)/4)]";
              const isSpeaking = activeSpeakerKey === p.key && p.audioOn;

              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    setPinnedKey(p.key);
                  }}
                  title={`Show ${p.shortLabel} on main view`}
                  className={`group relative h-28 shrink-0 snap-start overflow-hidden rounded-2xl border bg-[#292b2f] text-left transition sm:h-32 ${tileWidthClass} ${
                    isSpeaking
                      ? "border-emerald-400 ring-2 ring-emerald-400/50"
                      : "border-white/10 hover:border-indigo-400/60"
                  }`}
                >
                  <ParticipantVideoSurface
                    stream={p.stream}
                    active={p.hasMediaVideo}
                    mirror={p.isSelf && !p.screenOn && !isBackCamera}
                    contain={p.screenOn}
                  />

                  {!p.hasMediaVideo && (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#292b2f]">
                      <div
                        className={`flex h-11 w-11 items-center justify-center rounded-full text-sm font-semibold sm:h-12 sm:w-12 sm:text-base ${getAvatarBgClass(
                          p.shortName
                        )}`}
                      >
                        {getInitials(p.shortName)}
                      </div>
                    </div>
                  )}

                  {p.screenOn && (
                    <div className="absolute right-1.5 top-1.5 rounded-full bg-indigo-600/90 p-1 text-white">
                      <MonitorUp className="h-2.5 w-2.5" />
                    </div>
                  )}

                  <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center">
                    <div className="inline-flex max-w-full items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm sm:text-[11px]">
                      {!p.audioOn && (
                        <MicOff className="h-2.5 w-2.5 shrink-0 text-rose-400" />
                      )}
                      <span className="truncate">{p.shortLabel}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {bottomParticipants.length > 4 && (
            <button
              type="button"
              onClick={scrollBottomRight}
              title={`Scroll right (${bottomParticipants.length - 4} more)`}
              className="absolute right-1.5 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/75 text-white shadow-md backdrop-blur-md hover:bg-black"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* In-Call Chat Drawer / Popover */}
      {chatOpen && (
        <div className="fixed bottom-20 right-4 z-40 flex h-80 w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl sm:right-6">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-indigo-500" />
              <span className="text-sm font-bold">In-Call Chat</span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => {
                setSeenMsgCount(messages.length);
                setChatOpen(false);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
            {messages.length === 0 ? (
              <p className="py-10 text-center text-muted-foreground">
                Messages are visible to everyone currently in this meeting.
              </p>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl px-3 py-2 ${
                    m.sender_peer === selfPeerKey
                      ? "ml-6 bg-indigo-600/15 text-foreground"
                      : "mr-6 bg-muted text-foreground"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-semibold">
                      {formatTileTag(
                        m.sender_name,
                        m.sender_role,
                        m.sender_peer === selfPeerKey
                      )}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(m.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words text-xs">{m.message}</p>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={sendChatMessage}
            className="flex items-center gap-2 border-t border-border p-2.5"
          >
            <Input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Send a message to everyone..."
              className="h-9 text-xs"
            />
            <Button
              type="submit"
              size="icon"
              disabled={!chatInput.trim()}
              className="h-9 w-9 shrink-0 bg-indigo-600 text-white hover:bg-indigo-700"
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      )}

      {/* 3-Dot More Options Popover (Chat, Screen Share, Switch Camera, Low Data Modes) */}
      {menuOpen && (
        <div className="relative flex justify-center">
          <div className="absolute bottom-2 z-30 w-64 overflow-hidden rounded-2xl border border-border bg-card p-1.5 shadow-xl">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                unlockAudio();
                setSeenMsgCount(messages.length);
                setChatOpen((prev) => !prev);
              }}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-foreground hover:bg-muted"
            >
              <span className="flex items-center gap-2.5">
                <MessageSquare className="h-4 w-4 text-indigo-500" />
                In-Call Chat
              </span>
              {unreadChatCount > 0 && (
                <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {unreadChatCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (screenOn) {
                  setMenuOpen(false);
                  void stopScreenShare();
                } else {
                  void startScreenShare();
                }
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-foreground hover:bg-muted"
            >
              <MonitorUp
                className={`h-4 w-4 ${
                  screenOn ? "text-rose-500" : "text-emerald-500"
                }`}
              />
              <span>{screenOn ? "Stop Screen Share" : "Share Screen"}</span>
            </button>

            {hasVideoDevice && camOn && !screenOn && canSwitchCamera && (
              <button
                type="button"
                disabled={switchingCam}
                onClick={() => void switchCamera()}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
              >
                <SwitchCamera className="h-4 w-4 text-sky-500" />
                <span>
                  {isBackCamera ? "Switch to Front Camera" : "Switch to Back Camera"}
                </span>
              </button>
            )}

            <div className="my-1 border-t border-border pt-1.5">
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Data Usage Mode
              </p>
              {(["saver", "standard", "audio"] as DataMode[]).map((modeKey) => {
                const cfg = DATA_MODE_CONFIG[modeKey];
                const activeMode = dataMode === modeKey;
                return (
                  <button
                    key={modeKey}
                    type="button"
                    onClick={() => void changeDataMode(modeKey)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                      activeMode
                        ? "bg-indigo-600/12 font-semibold text-indigo-600 dark:text-indigo-400"
                        : "text-foreground hover:bg-muted"
                    }`}
                  >
                    <div>
                      <p>{cfg.label}</p>
                      <p className="text-[10px] font-normal text-muted-foreground">
                        {cfg.hint}
                      </p>
                    </div>
                    {activeMode && (
                      <span className="h-2 w-2 rounded-full bg-indigo-500" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Google Meet Style Icon-Only Bottom Dock */}
      <div className="flex justify-center">
        <div className="inline-flex items-center gap-2.5 rounded-full bg-[#1e1f22] px-4 py-2.5 shadow-xl ring-1 ring-white/10">
          {/* Video Toggle */}
          <button
            type="button"
            onClick={toggleCam}
            disabled={!hasVideoDevice || screenOn}
            title={
              camOn && dataMode !== "audio" ? "Turn off camera" : "Turn on camera"
            }
            aria-label={
              camOn && dataMode !== "audio" ? "Turn off camera" : "Turn on camera"
            }
            className={`flex h-11 w-12 items-center justify-center rounded-2xl transition disabled:opacity-50 ${
              camOn && dataMode !== "audio"
                ? "bg-[#33353a] text-white hover:bg-[#3f4248]"
                : "bg-rose-200 text-rose-900 hover:bg-rose-300"
            }`}
          >
            {camOn && dataMode !== "audio" ? (
              <Video className="h-5 w-5" />
            ) : (
              <VideoOff className="h-5 w-5" />
            )}
          </button>

          {/* Mic Toggle */}
          <button
            type="button"
            onClick={toggleMic}
            disabled={!hasAudioDevice}
            title={micOn ? "Mute microphone" : "Unmute microphone"}
            aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
            className={`flex h-11 w-12 items-center justify-center rounded-2xl transition disabled:opacity-50 ${
              micOn
                ? "bg-[#33353a] text-white hover:bg-[#3f4248]"
                : "bg-rose-200 text-rose-900 hover:bg-rose-300"
            }`}
          >
            {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
          </button>

          {/* 3-Dot More Options */}
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              setMenuOpen((prev) => !prev);
            }}
            title="More options (Chat, Screen Share, Camera, Data Saver)"
            aria-label="More options"
            className={`relative flex h-11 w-11 items-center justify-center rounded-full transition ${
              menuOpen || screenOn || chatOpen
                ? "bg-indigo-600 text-white hover:bg-indigo-500"
                : "bg-[#33353a] text-white hover:bg-[#3f4248]"
            }`}
          >
            <MoreVertical className="h-5 w-5" />
            {unreadChatCount > 0 && !chatOpen && (
              <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-[#1e1f22]" />
            )}
          </button>

          {/* Divider */}
          <div className="h-6 w-px bg-white/15" />

          {/* Red End / Leave Call Button */}
          {onLeave && (
            <button
              type="button"
              onClick={onLeave}
              title={leaveLabel}
              aria-label={leaveLabel}
              className="flex h-11 w-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-sm transition hover:bg-rose-700"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
