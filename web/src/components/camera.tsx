"use client";

import { Camera, RefreshCw, VideoOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function useCamera() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setReady(false);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser can't access a camera.");
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setReady(true);
      return true;
    } catch (err) {
      const name = (err as DOMException).name;
      setError(
        name === "NotAllowedError" ? "Camera access was blocked. Allow it in your browser's site settings, then retry."
        : name === "NotFoundError" ? "No camera was found on this device."
        : "The camera could not be started. Close other apps using it and retry.",
      );
      return false;
    }
  }, []);

  /** Attaches the running stream to a video element that mounted after start(). */
  const attach = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el && streamRef.current && el.srcObject !== streamRef.current) {
      el.srcObject = streamRef.current;
      el.play().catch(() => {});
    }
  }, []);

  const capture = useCallback((quality = 0.82, maxWidth = 640) => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) return null;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  }, []);

  useEffect(() => stop, [stop]);

  return { attach, ready, error, start, stop, capture };
}

/** Camera preview with a face guide. Used for Face ID enrolment and exam check-in. */
export function CameraCapture({
  onCapture, busy, captureLabel = "Take photo", hint = "Centre your face in the oval, in good light.",
}: { onCapture: (dataUrl: string) => void; busy?: boolean; captureLabel?: string; hint?: string }) {
  const { attach, ready, error, start, capture } = useCamera();

  useEffect(() => {
    start();
  }, [start]);

  return (
    <div>
      <div className="relative mx-auto aspect-[4/3] w-full max-w-md overflow-hidden rounded-[22px] border border-line bg-ink">
        <video ref={attach} muted playsInline className={cn("h-full w-full -scale-x-100 object-cover transition-opacity duration-500", ready ? "opacity-100" : "opacity-0")} />
        {ready && (
          <>
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="h-[72%] w-[46%] rounded-[50%] border-2 border-dashed border-white/80 shadow-[0_0_0_999px_rgb(14_31_25/0.42)]" />
            </div>
            <span className="animate-scan pointer-events-none absolute inset-x-[27%] top-[14%] h-[2px] rounded-full bg-pencil-300 shadow-[0_0_14px_2px_rgb(248_207_99/0.7)]" style={{ "--scan": "200px" } as React.CSSProperties} />
          </>
        )}
        {!ready && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            {error ? (
              <div>
                <VideoOff className="mx-auto h-8 w-8 text-signal-100" />
                <p className="mt-3 max-w-xs text-sm text-white/85">{error}</p>
                <Button variant="outline" size="sm" className="mt-4" onClick={() => start()} icon={<RefreshCw className="h-3.5 w-3.5" />}>
                  Retry camera
                </Button>
              </div>
            ) : (
              <p className="animate-blink font-mono text-xs uppercase tracking-[0.2em] text-white/70">Starting camera</p>
            )}
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-sm text-ink-2">{hint}</p>
      <div className="mt-4 flex justify-center">
        <Button
          size="lg"
          disabled={!ready}
          loading={busy}
          icon={<Camera className="h-4 w-4" />}
          onClick={() => {
            const shot = capture(0.9);
            if (shot) onCapture(shot);
          }}
        >
          {captureLabel}
        </Button>
      </div>
    </div>
  );
}
