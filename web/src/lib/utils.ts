import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const EASE = [0.22, 1, 0.36, 1] as const;
export const SPRING = { type: "spring", stiffness: 380, damping: 30, mass: 0.8 } as const;

/** Forms and dialogs only ever zoom in and out. */
export const ZOOM = {
  initial: { opacity: 0, scale: 0.92 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.94 },
  transition: { duration: 0.42, ease: EASE },
} as const;

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function formatDuration(totalSeconds: number | null | undefined) {
  if (totalSeconds == null) return "–";
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec.toString().padStart(2, "0")}s`;
  return `${sec}s`;
}

export function clock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = m.toString().padStart(2, "0");
  const ss = sec.toString().padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatDate(iso: string | null | undefined, withTime = true) {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "–";
  return d.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

export function timeAgo(iso: string | null | undefined) {
  if (!iso) return "";
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return formatDate(iso, false);
}

/** Roll number shown on the candidate card, derived from the account id so it is stable. */
export function rollNumber(id: string | undefined) {
  if (!id) return "AQ-0000-0000";
  const hex = id.replace(/-/g, "");
  const a = (parseInt(hex.slice(0, 6), 16) % 9000) + 1000;
  const b = (parseInt(hex.slice(6, 12), 16) % 9000) + 1000;
  return `AQ-${a}-${b}`;
}

export function trustTone(score: number | null | undefined): "pine" | "pencil" | "signal" {
  if (score == null) return "pine";
  if (score >= 80) return "pine";
  if (score >= 60) return "pencil";
  return "signal";
}

export const ALERT_LABEL: Record<string, string> = {
  head_turn_mild: "Looked away briefly",
  head_turn_severe: "Head turned away",
  head_down: "Looking down",
  absent: "Face not in frame",
  absent_extended: "Away from camera",
  multiple_face: "Another person in frame",
  tab_switch: "Switched tab or window",
  fullscreen_exit: "Left fullscreen",
  copy_paste: "Copy or paste attempted",
  identity_mismatch: "Identity mismatch",
};
