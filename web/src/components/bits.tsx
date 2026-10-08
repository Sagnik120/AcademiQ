"use client";

import { animate, motion, useInView, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef } from "react";
import { assetUrl } from "@/lib/api";
import { Badge, Ring, type Tone } from "@/components/ui/primitives";
import { cn, EASE, trustTone } from "@/lib/utils";

export function CountUp({ to, decimals = 0, suffix = "", className }: { to: number; decimals?: number; suffix?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const value = useMotionValue(0);
  const text = useTransform(value, (v) => `${v.toFixed(decimals)}${suffix}`);
  useEffect(() => {
    if (!inView) return;
    const controls = animate(value, to, { duration: 1.2, ease: EASE });
    return () => controls.stop();
  }, [inView, to, value]);
  return <motion.span ref={ref} className={className}>{text}</motion.span>;
}

export function Reveal({ children, delay = 0, y = 22, className }: { children: React.ReactNode; delay?: number; y?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.7, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  );
}

export function StatTile({ label, value, sub, icon, tone = "pine" }: { label: string; value: React.ReactNode; sub?: string; icon?: React.ReactNode; tone?: "pine" | "pencil" | "signal" | "sky" }) {
  const chip = { pine: "bg-pine-50 text-pine-600", pencil: "bg-pencil-50 text-pencil-700", signal: "bg-signal-50 text-signal-500", sky: "bg-sky-50 text-sky-500" }[tone];
  return (
    <div className="rounded-[22px] border border-line bg-surface p-5 shadow-[var(--shadow-soft)]">
      <div className="flex items-center justify-between">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-3">{label}</p>
        {icon && <span className={cn("grid h-9 w-9 place-items-center rounded-xl", chip)}>{icon}</span>}
      </div>
      <p className="mt-3 font-display text-4xl font-semibold tracking-tight text-ink">{value}</p>
      {sub && <p className="mt-1 text-xs text-ink-3">{sub}</p>}
    </div>
  );
}

const TRUST_COLOR = { pine: "var(--pine-500)", pencil: "var(--pencil-500)", signal: "var(--signal-500)" };

export function TrustRing({ score, size = 72, stroke = 7 }: { score: number | null | undefined; size?: number; stroke?: number }) {
  if (score == null) {
    return (
      <div className="grid shrink-0 place-items-center rounded-full border border-dashed border-line-2 font-mono text-xs text-ink-3" style={{ width: size, height: size }}>
        n/a
      </div>
    );
  }
  return (
    <Ring value={score} size={size} stroke={stroke} color={TRUST_COLOR[trustTone(score)]}>
      <span className="font-mono font-semibold text-ink" style={{ fontSize: size * 0.27 }}>{Math.round(score)}</span>
    </Ring>
  );
}

export function TrustBadge({ score }: { score: number | null | undefined }) {
  if (score == null) return <span className="text-sm text-ink-3">–</span>;
  return <Badge tone={trustTone(score)} dot>{Math.round(score)} trust</Badge>;
}

const STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  published: { label: "Published", tone: "pine" },
  archived: { label: "Archived", tone: "neutral" },
  active: { label: "Live", tone: "pine" },
  scheduled: { label: "Scheduled", tone: "sky" },
  completed: { label: "Closed", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "signal" },
  in_progress: { label: "In progress", tone: "pencil" },
  submitted: { label: "Submitted", tone: "pine" },
  timed_out: { label: "Timed out", tone: "pencil" },
  pending: { label: "Queued", tone: "neutral" },
  processing: { label: "Generating", tone: "sky" },
  failed: { label: "Failed", tone: "signal" },
};

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: "neutral" as Tone };
  return <Badge tone={s.tone} dot>{s.label}</Badge>;
}

export const TYPE_LABEL = { mcq: "Single choice", msq: "Multiple choice", text: "Written answer" } as const;

/** Course cover: the uploaded thumbnail, or a pattern generated from the course id. */
export function CourseCover({ id, title, url, className }: { id: string; title: string; url?: string | null; className?: string }) {
  const src = assetUrl(url);
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const palettes = [
    ["var(--pine-700)", "var(--pine-500)", "var(--pencil-300)"],
    ["var(--pine-900)", "var(--pine-600)", "var(--pine-200)"],
    ["#16324f", "var(--sky-500)", "var(--pencil-300)"],
    ["var(--pencil-700)", "var(--pencil-500)", "var(--pine-900)"],
  ];
  const [a, b, c] = palettes[h % palettes.length];
  const variant = (h >> 3) % 3;
  return (
    <div className={cn("relative overflow-hidden", className)} style={{ background: a }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
          {variant === 0 && (
            <>
              <circle cx="260" cy="30" r="90" fill={b} opacity="0.55" />
              <circle cx="300" cy="150" r="60" fill={c} opacity="0.85" />
              <circle cx="60" cy="170" r="70" fill={b} opacity="0.3" />
            </>
          )}
          {variant === 1 && (
            <>
              {Array.from({ length: 6 }).map((_, i) => (
                <rect key={i} x={170 + i * 26} y={30 + ((i * 37) % 60)} width="16" height={150} rx="8" fill={i % 2 ? c : b} opacity={i % 2 ? 0.9 : 0.5} />
              ))}
            </>
          )}
          {variant === 2 && (
            <>
              {Array.from({ length: 5 }).map((_, r) =>
                Array.from({ length: 6 }).map((_, col) => (
                  <circle key={`${r}-${col}`} cx={150 + col * 30} cy={20 + r * 32} r="9" fill={(r * 5 + col * 3 + h) % 4 === 0 ? c : "none"} stroke={b} strokeWidth="2" opacity="0.9" />
                )),
              )}
            </>
          )}
        </svg>
      )}
      <span className="absolute bottom-3 left-4 font-display text-5xl font-bold leading-none text-white/90 mix-blend-soft-light" aria-hidden>
        {title.slice(0, 1).toUpperCase()}
      </span>
    </div>
  );
}
