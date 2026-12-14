"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Video, VideoOff } from "lucide-react";
import { Button } from "@/components/ui/button";

interface VisionLoopStageProps {
  title: string;
  roomCode: string;
  displayName: string;
  roleLabel: string;
  onLeave?: () => void;
  leaveLabel?: string;
  extraControls?: React.ReactNode;
}

export function VisionLoopStage({
  title,
  roomCode,
  displayName,
  roleLabel,
  onLeave,
  leaveLabel = "Leave Meeting",
  extraControls,
}: VisionLoopStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [useJitsiEmbed, setUseJitsiEmbed] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function startPreview() {
      if (useJitsiEmbed) {
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        return;
      }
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
        // Camera/mic might not be available on headless or permission-denied devices
      }
    }
    startPreview();
    return () => {
      mounted = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [useJitsiEmbed]);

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

  return (
    <div className="space-y-4">
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-border bg-slate-950 shadow-xl">
        {useJitsiEmbed ? (
          <iframe
            title={title}
            src={`https://meet.jit.si/${encodeURIComponent(
              roomCode
            )}#userInfo.displayName=${encodeURIComponent(displayName)}`}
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
              {displayName} ({roleLabel})
            </div>
          </>
        )}
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-border bg-card p-3">
        <Button
          type="button"
          variant={micOn ? "secondary" : "destructive"}
          onClick={toggleMic}
          className="text-xs font-semibold"
        >
          {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          {micOn ? "Mute" : "Unmute"}
        </Button>
        <Button
          type="button"
          variant={camOn ? "secondary" : "destructive"}
          onClick={toggleCam}
          className="text-xs font-semibold"
        >
          {camOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          {camOn ? "Stop Video" : "Start Video"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => setUseJitsiEmbed((v) => !v)}
          className="text-xs font-semibold"
        >
          {useJitsiEmbed
            ? "Use Local WebRTC Stage"
            : "Launch Multi-Peer Jitsi Bridge"}
        </Button>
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
