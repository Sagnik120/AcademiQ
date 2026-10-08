"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCamera } from "@/components/camera";
import { api } from "@/lib/api";
import type { ProctorResult } from "@/lib/types";

const FRAME_INTERVAL_MS = 2500;

export type ProctorEvent = { id: number; type: string; severity: string | null };

/**
 * Runs the proctoring session for an attempt: camera, periodic frame analysis,
 * and the integrity events only the browser can see (tab switch, fullscreen, copy/paste).
 */
export function useProctor(attemptId: string, enabled: boolean) {
  const { attach, ready: camReady, error: camError, start, stop, capture } = useCamera();
  const [trust, setTrust] = useState(100);
  const [alerts, setAlerts] = useState(0);
  const [flagged, setFlagged] = useState(false);
  const [faceCount, setFaceCount] = useState<number | null>(null);
  const [lastEvent, setLastEvent] = useState<ProctorEvent | null>(null);
  const [fullscreen, setFullscreen] = useState(() => typeof document === "undefined" || !!document.fullscreenElement);
  const active = useRef(false);
  const inFlight = useRef(false);
  const seq = useRef(0);

  const apply = useCallback((res: ProctorResult, fired: boolean) => {
    setTrust(res.current_trust_score);
    setFlagged(res.is_flagged);
    setAlerts(res.total_alerts);
    if (res.face_count != null) setFaceCount(res.face_count);
    if (fired && res.alert_type) setLastEvent({ id: ++seq.current, type: res.alert_type, severity: res.severity });
  }, []);

  const report = useCallback(
    async (event_type: "tab_switch" | "fullscreen_exit" | "copy_paste") => {
      if (!active.current) return;
      try {
        const before = seq.current;
        const res = await api.post<ProctorResult>(`/proctor/sessions/${attemptId}/event`, { event_type });
        if (before === seq.current) apply(res, true);
      } catch {
        // A dropped event must never interrupt the candidate
      }
    },
    [attemptId, apply],
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    (async () => {
      await start();
      try {
        const session = await api.post<{ final_trust_score: number | null; total_alerts: number; is_flagged: boolean }>(`/proctor/sessions/${attemptId}/start`);
        if (cancelled) return;
        if (session.final_trust_score != null) setTrust(session.final_trust_score);
        setAlerts(session.total_alerts);
        setFlagged(session.is_flagged);
      } catch {
        // Session start is retried implicitly: frames still carry the attempt id
      }
      if (cancelled) return;
      active.current = true;
      timer = setInterval(async () => {
        if (inFlight.current || document.hidden) return;
        const frame = capture(0.6, 480);
        if (!frame) return;
        inFlight.current = true;
        try {
          const res = await api.post<ProctorResult>(`/proctor/sessions/${attemptId}/frame`, { frame_base64: frame, timestamp: Date.now() / 1000 });
          if (!cancelled) apply(res, true);
        } catch {
          // Network blips are tolerated; the next frame tries again
        } finally {
          inFlight.current = false;
        }
      }, FRAME_INTERVAL_MS);
    })();

    const onVisibility = () => document.hidden && report("tab_switch");
    const onFullscreen = () => {
      const on = !!document.fullscreenElement;
      setFullscreen(on);
      if (!on) report("fullscreen_exit");
    };
    const onClipboard = (e: Event) => {
      e.preventDefault();
      report("copy_paste");
    };
    const onContext = (e: Event) => e.preventDefault();

    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("fullscreenchange", onFullscreen);
    document.addEventListener("copy", onClipboard);
    document.addEventListener("cut", onClipboard);
    document.addEventListener("paste", onClipboard);
    document.addEventListener("contextmenu", onContext);

    return () => {
      cancelled = true;
      active.current = false;
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("fullscreenchange", onFullscreen);
      document.removeEventListener("copy", onClipboard);
      document.removeEventListener("cut", onClipboard);
      document.removeEventListener("paste", onClipboard);
      document.removeEventListener("contextmenu", onContext);
      stop();
    };
  }, [enabled, attemptId, start, stop, capture, apply, report]);

  const shutdown = useCallback(() => {
    active.current = false;
    stop();
  }, [stop]);

  return { attach, camReady, camError, startCamera: start, trust, alerts, flagged, faceCount, lastEvent, fullscreen, shutdown };
}
