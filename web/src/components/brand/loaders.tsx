"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { cn, EASE } from "@/lib/utils";
import { Mark } from "./logo";

/**
 * Loader 1: the answer sheet. Rows of bubbles get shaded one by one,
 * the way a candidate fills an OMR sheet.
 */
export function BubbleSheetLoader({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("flex gap-3 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]", className)} aria-hidden>
      <div className="timing-track w-1.5 rounded-sm opacity-80" />
      <div className="grid gap-2.5">
        {Array.from({ length: rows }).map((_, row) => (
          <div key={row} className="flex items-center gap-2.5">
            <span className="w-4 font-mono text-[10px] text-ink-3">{String(row + 1).padStart(2, "0")}</span>
            {["A", "B", "C", "D"].map((letter, col) => {
              const picked = (row * 3 + 1) % 4 === col;
              return (
                <span key={letter} className="relative grid h-5 w-5 place-items-center rounded-full border border-line-2 font-mono text-[8px] text-ink-3">
                  {letter}
                  {picked && (
                    <span
                      className="absolute inset-[2px] rounded-full bg-ink"
                      style={{ animation: "bubble-fill 2.4s var(--ease-out) infinite", animationDelay: `${row * 0.28}s` }}
                    />
                  )}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Loader 2: the proctor's viewfinder. A scan line sweeps a face frame
 * while the corner brackets hold focus.
 */
export function ScanLoader({ size = 120, label, className }: { size?: number; label?: string; className?: string }) {
  const corner = "absolute h-5 w-5 border-pine-600";
  return (
    <div className={cn("flex flex-col items-center gap-4", className)} role="status" aria-live="polite">
      <div className="relative" style={{ width: size, height: size }}>
        <span className={cn(corner, "left-0 top-0 rounded-tl-lg border-l-2 border-t-2")} />
        <span className={cn(corner, "right-0 top-0 rounded-tr-lg border-r-2 border-t-2")} />
        <span className={cn(corner, "bottom-0 left-0 rounded-bl-lg border-b-2 border-l-2")} />
        <span className={cn(corner, "bottom-0 right-0 rounded-br-lg border-b-2 border-r-2")} />
        <svg viewBox="0 0 100 100" className="absolute inset-[14%] text-ink-3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <circle cx="50" cy="38" r="17" />
          <path d="M18 88c3-17 16-25 32-25s29 8 32 25" />
        </svg>
        <span
          className="animate-scan absolute inset-x-[8%] top-[10%] h-[2px] rounded-full bg-pine-500 shadow-[0_0_14px_2px_rgb(26_138_97/0.55)]"
          style={{ "--scan": `${size * 0.78}px` } as React.CSSProperties}
        />
      </div>
      {label && <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink-3">{label}</p>}
      <span className="sr-only">Loading</span>
    </div>
  );
}

/**
 * Loader 3: the pencil. A pencil tip runs along a ruled line, leaving a mark behind it.
 * Sized for inline use inside cards and lists.
 */
export function PencilLoader({ label, className }: { label?: string; className?: string }) {
  return (
    <div className={cn("w-full max-w-[220px]", className)} role="status" aria-live="polite">
      <div className="relative h-6">
        <span className="absolute inset-x-0 bottom-1 h-px bg-line-2" />
        <span
          className="absolute inset-x-0 bottom-1 h-[3px] origin-left rounded-full bg-pencil-500"
          style={{ animation: "line-grow 1.5s var(--ease-out) infinite" }}
        />
        <span className="absolute inset-x-0 bottom-0" style={{ animation: "pencil-run 1.5s var(--ease-out) infinite" }}>
          <svg viewBox="0 0 28 28" className="-ml-3 h-6 w-6 -translate-y-0.5 rotate-[12deg]">
            <path d="M5 23 7.5 15.5 19 4l5 5L12.5 20.5Z" fill="var(--pencil-300)" stroke="var(--ink)" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M5 23 7.5 15.5l5 5Z" fill="var(--surface)" stroke="var(--ink)" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M16.5 6.5l5 5" stroke="var(--ink)" strokeWidth="1.6" />
          </svg>
        </span>
      </div>
      {label && <p className="mt-2 text-center text-xs font-medium text-ink-3">{label}</p>}
      <span className="sr-only">Loading</span>
    </div>
  );
}

/** Full-area loader for route changes and first data loads. */
export function PageLoading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="grid min-h-[60dvh] place-items-center px-6">
      <ScanLoader label={label} />
    </div>
  );
}

/**
 * Shows its children only if loading lasts longer than `delay`,
 * so fast responses never flash a loader.
 */
export function Delayed({ delay = 220, children }: { delay?: number; children: React.ReactNode }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), delay);
    return () => clearTimeout(t);
  }, [delay]);
  return show ? <>{children}</> : null;
}

/** First-visit splash: the mark is ticked, a sheet of bubbles fills, then the page is revealed. */
export function BootLoader() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const seen = window.sessionStorage.getItem("academiq.booted");
    const t = setTimeout(() => {
      setVisible(false);
      window.sessionStorage.setItem("academiq.booted", "1");
    }, seen ? 500 : 1900);
    return () => clearTimeout(t);
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="fixed inset-0 z-[100] grid place-items-center bg-bg"
          exit={{ opacity: 0, scale: 1.04 }}
          transition={{ duration: 0.55, ease: EASE }}
        >
          <div className="dot-grid absolute inset-0 opacity-60" />
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: EASE }}
            className="relative flex flex-col items-center gap-6"
          >
            <div className="flex items-center gap-3">
              <Mark className="h-11 w-11" animate />
              <span className="font-display text-3xl font-bold tracking-tight text-ink">
                Academi<span className="text-pine-600">Q</span>
              </span>
            </div>
            <BubbleSheetLoader rows={3} />
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-ink-3">Preparing your exam hall</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
