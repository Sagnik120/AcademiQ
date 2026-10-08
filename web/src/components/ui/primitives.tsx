"use client";

import { AnimatePresence, motion } from "motion/react";
import { Eye, EyeOff, X } from "lucide-react";
import { forwardRef, useEffect, useId, useState } from "react";
import { cn, EASE, SPRING, ZOOM } from "@/lib/utils";

export function Card({ className, lift, ...rest }: React.HTMLAttributes<HTMLDivElement> & { lift?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-[22px] border border-line bg-surface shadow-[var(--shadow-soft)]",
        lift && "transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-1 hover:border-line-2 hover:shadow-[var(--shadow-lift)]",
        className,
      )}
      {...rest}
    />
  );
}

export type Tone = "neutral" | "pine" | "pencil" | "signal" | "sky";

const TONE: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink-2 border-line",
  pine: "bg-pine-50 text-pine-700 border-pine-100",
  pencil: "bg-pencil-50 text-pencil-700 border-pencil-100",
  signal: "bg-signal-50 text-signal-700 border-signal-100",
  sky: "bg-sky-50 text-sky-700 border-sky-100",
};
const DOT: Record<Tone, string> = {
  neutral: "bg-ink-3",
  pine: "bg-pine-500",
  pencil: "bg-pencil-500",
  signal: "bg-signal-500",
  sky: "bg-sky-500",
};

export function Badge({ tone = "neutral", dot, className, children }: { tone?: Tone; dot?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold", TONE[tone], className)}>
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", DOT[tone])} />}
      {children}
    </span>
  );
}

export function Kicker({ className, children }: { className?: string; children: React.ReactNode }) {
  return <p className={cn("font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-pine-600", className)}>{children}</p>;
}

export function Label({ htmlFor, hint, children }: { htmlFor?: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="text-[13px] font-semibold text-ink">
        {children}
      </label>
      {hint && <span className="text-xs text-ink-3">{hint}</span>}
    </div>
  );
}

const CONTROL =
  "w-full rounded-xl border border-line-2 bg-surface px-3.5 text-sm text-ink placeholder:text-ink-3 outline-none " +
  "transition-[border-color,box-shadow] duration-200 focus:border-pine-500 focus:shadow-[0_0_0_4px_rgb(26_138_97/0.14)] " +
  "disabled:bg-surface-2 disabled:text-ink-3";

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(CONTROL, "h-11", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(CONTROL, "min-h-24 resize-y py-2.5 leading-relaxed", className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select
      ref={ref}
      className={cn(
        CONTROL,
        "h-11 appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%2216%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%237a8a83%22 stroke-width=%222.2%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:16px] bg-[right_12px_center] bg-no-repeat pr-9",
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
});

export const PasswordInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function PasswordInput({ className, ...rest }, ref) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input ref={ref} type={show ? "text" : "password"} className={cn("pr-11", className)} {...rest} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
});

export function FieldError({ children }: { children?: React.ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {children && (
        <motion.p
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          className="mt-1.5 origin-left text-xs font-medium text-signal-700"
          role="alert"
        >
          {children}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <label htmlFor={id} className={cn("flex items-start justify-between gap-4 rounded-2xl border border-line bg-surface px-4 py-3", disabled && "opacity-60")}>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-xs leading-relaxed text-ink-3">{description}</span>}
      </span>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors duration-200", checked ? "bg-pine-600" : "bg-line-2")}
      >
        <motion.span layout transition={SPRING} className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow", checked ? "right-0.5" : "left-0.5")} />
      </button>
    </label>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} />;
}

/** Circular gauge used for scores and the trust meter. */
export function Ring({
  value, size = 96, stroke = 9, color = "var(--pine-500)", track = "var(--surface-3)", children,
}: { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c - (pct / 100) * c }}
          transition={{ duration: 1.1, ease: EASE }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function Tabs<T extends string>({
  items, value, onChange, className, id,
}: { items: { value: T; label: string; badge?: React.ReactNode }[]; value: T; onChange: (v: T) => void; className?: string; id?: string }) {
  const auto = useId();
  const layoutId = id ?? auto;
  return (
    <div role="tablist" className={cn("no-scrollbar inline-flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-line bg-surface-2 p-1", className)}>
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={cn("relative flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors", active ? "text-ink" : "text-ink-3 hover:text-ink-2")}
          >
            {active && <motion.span layoutId={layoutId} transition={SPRING} className="absolute inset-0 rounded-xl bg-surface shadow-[var(--shadow-soft)]" />}
            <span className="relative">{item.label}</span>
            {item.badge != null && <span className="relative rounded-full bg-surface-3 px-1.5 text-[11px] font-bold text-ink-2">{item.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Dialogs zoom in from the centre and zoom back out, never slide. */
export function Modal({
  open, onClose, title, description, children, size = "md", dismissable = true,
}: { open: boolean; onClose: () => void; title?: string; description?: string; children: React.ReactNode; size?: "sm" | "md" | "lg" | "xl"; dismissable?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && dismissable && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose, dismissable]);

  const width = { sm: "max-w-md", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" }[size];
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80] grid place-items-center p-4" data-lenis-prevent>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="absolute inset-0 bg-ink/35 backdrop-blur-sm"
            onClick={() => dismissable && onClose()}
          />
          <motion.div
            role="dialog" aria-modal="true" aria-label={title}
            {...ZOOM}
            className={cn("relative max-h-[90dvh] w-full overflow-y-auto rounded-[26px] border border-line bg-surface p-6 shadow-[var(--shadow-lift)]", width)}
          >
            {(title || dismissable) && (
              <div className="mb-4 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  {title && <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">{title}</h2>}
                  {description && <p className="mt-1 text-sm leading-relaxed text-ink-2">{description}</p>}
                </div>
                {dismissable && (
                  <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink-3 hover:bg-surface-2 hover:text-ink">
                    <X className="h-4.5 w-4.5" />
                  </button>
                )}
              </div>
            )}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="dot-grid grid place-items-center rounded-[22px] border border-dashed border-line-2 bg-surface/60 px-6 py-14 text-center">
      <div className="max-w-sm">
        {icon && <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-surface text-pine-600 shadow-[var(--shadow-soft)]">{icon}</div>}
        <h3 className="font-display text-xl font-semibold text-ink">{title}</h3>
        {body && <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{body}</p>}
        {action && <div className="mt-5 flex justify-center">{action}</div>}
      </div>
    </div>
  );
}

export function PageHeader({ kicker, title, sub, actions }: { kicker?: string; title: string; sub?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {kicker && <Kicker className="mb-2">{kicker}</Kicker>}
        <h1 className="font-display text-4xl font-semibold tracking-tight text-ink sm:text-5xl">{title}</h1>
        {sub && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-2">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function ProgressBar({ value, tone = "pine", className }: { value: number; tone?: "pine" | "pencil" | "signal"; className?: string }) {
  const fill = { pine: "bg-pine-500", pencil: "bg-pencil-500", signal: "bg-signal-500" }[tone];
  return (
    <div className={cn("h-2 overflow-hidden rounded-full bg-surface-3", className)}>
      <motion.div className={cn("h-full rounded-full", fill)} initial={{ width: 0 }} animate={{ width: `${Math.min(100, Math.max(0, value))}%` }} transition={{ duration: 0.8, ease: EASE }} />
    </div>
  );
}
