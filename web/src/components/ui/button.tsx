"use client";

import Link from "next/link";
import { forwardRef } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "ink" | "pencil" | "outline" | "soft" | "ghost" | "danger";
type Size = "sm" | "md" | "lg" | "icon";

const VARIANT: Record<Variant, string> = {
  primary: "bg-pine-600 text-white hover:bg-pine-700 shadow-[0_1px_0_rgb(255_255_255/0.18)_inset,0_8px_20px_-10px_rgb(17_111_77/0.7)]",
  ink: "bg-ink text-white hover:bg-pine-900",
  pencil: "bg-pencil-300 text-ink hover:bg-pencil-500",
  outline: "border border-line-2 bg-surface text-ink hover:border-ink-3 hover:bg-surface-2",
  soft: "bg-pine-50 text-pine-700 hover:bg-pine-100",
  ghost: "text-ink-2 hover:bg-surface-2 hover:text-ink",
  danger: "bg-signal-500 text-white hover:bg-signal-700",
};

const SIZE: Record<Size, string> = {
  sm: "h-9 gap-1.5 rounded-lg px-3 text-[13px]",
  md: "h-11 gap-2 rounded-xl px-4 text-sm",
  lg: "h-13 gap-2.5 rounded-2xl px-6 text-[15px]",
  icon: "h-10 w-10 rounded-xl",
};

type Props = {
  variant?: Variant;
  size?: Size;
  href?: string;
  loading?: boolean;
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>;

/** Three bubbles filling in turn: the same motif as the page loaders, at button scale. */
export function BubbleSpinner({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-[3px]", className)} aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="relative h-2 w-2 rounded-full border border-current opacity-90">
          <span
            className="absolute inset-[1px] rounded-full bg-current"
            style={{ animation: "bubble-fill 1.1s ease-in-out infinite", animationDelay: `${i * 0.16}s` }}
          />
        </span>
      ))}
    </span>
  );
}

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = "primary", size = "md", href, loading, icon, iconRight, className, children, disabled, ...rest },
  ref,
) {
  const classes = cn(
    "relative inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-semibold",
    "transition-[background-color,border-color,color,transform,box-shadow] duration-200 active:scale-[0.97]",
    "disabled:pointer-events-none disabled:opacity-55",
    VARIANT[variant],
    SIZE[size],
    className,
  );
  const content = (
    <>
      {loading ? <BubbleSpinner /> : icon}
      {children}
      {!loading && iconRight}
    </>
  );
  if (href && !disabled && !loading) {
    return (
      <Link href={href} className={classes}>
        {content}
      </Link>
    );
  }
  return (
    <button ref={ref} className={classes} disabled={disabled || loading} aria-busy={loading} {...rest}>
      {content}
    </button>
  );
});
