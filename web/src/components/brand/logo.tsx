import { cn } from "@/lib/utils";

/** A filled answer bubble with a tick cut through it: an exam mark that has been checked. */
export function Mark({ className, animate }: { className?: string; animate?: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("h-8 w-8", className)} aria-hidden>
      <rect x="1.5" y="1.5" width="37" height="37" rx="11" fill="var(--pine-600)" />
      <circle cx="20" cy="20" r="10.5" fill="none" stroke="rgb(255 255 255 / 0.35)" strokeWidth="1.5" />
      <path
        d="M13 20.8 18 25.5 27.5 14.5"
        fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"
        className={animate ? "animate-draw" : undefined}
        style={animate ? ({ "--len": 30 } as React.CSSProperties) : undefined}
      />
      <circle cx="31" cy="9" r="3" fill="var(--pencil-300)" />
    </svg>
  );
}

export function Logo({ className, tone = "ink" }: { className?: string; tone?: "ink" | "white" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Mark />
      <span className={cn("font-display text-[21px] font-bold tracking-tight", tone === "white" ? "text-white" : "text-ink")}>
        Academi<span className="text-pine-600">Q</span>
      </span>
    </span>
  );
}
