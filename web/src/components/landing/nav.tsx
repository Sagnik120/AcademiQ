"use client";

import { motion, useMotionValueEvent, useScroll } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { Logo, Mark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { cn, SPRING } from "@/lib/utils";
import { HOME, useAuth } from "@/providers/auth";

export const SECTIONS = [
  { id: "how", label: "How it works" },
  { id: "proctor", label: "Live proctor" },
  { id: "grading", label: "AI grading" },
  { id: "roles", label: "Who it's for" },
];

/** Floating nav that tightens into a pill once the page scrolls. */
export function LandingNav() {
  const { user } = useAuth();
  const { scrollY } = useScroll();
  const [compact, setCompact] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  useMotionValueEvent(scrollY, "change", (y) => {
    setCompact(y > 60);
    let current: string | null = null;
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id);
      if (el && el.getBoundingClientRect().top < window.innerHeight * 0.4) current = s.id;
    }
    setActive(current);
  });

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-3">
      <motion.header
        layout
        transition={SPRING}
        className={cn(
          "pointer-events-auto flex items-center justify-between gap-3 border border-line bg-surface/85 backdrop-blur-xl",
          compact ? "w-auto rounded-full py-1.5 pl-2 pr-1.5 shadow-[var(--shadow-lift)]" : "w-full max-w-6xl rounded-[22px] px-4 py-2.5 shadow-[var(--shadow-soft)]",
        )}
      >
        <motion.div layout="position">
          <Link href="/" aria-label="AcademiQ home" className="flex items-center">
            {compact ? <Mark className="h-9 w-9" /> : <Logo />}
          </Link>
        </motion.div>
        <motion.nav layout="position" className="hidden items-center gap-0.5 md:flex" aria-label="Sections">
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className={cn("relative rounded-full px-3.5 py-2 text-sm font-semibold transition-colors", active === s.id ? "text-pine-700" : "text-ink-2 hover:text-ink")}
            >
              {active === s.id && <motion.span layoutId="landing-nav" transition={SPRING} className="absolute inset-0 rounded-full bg-pine-50" />}
              <span className="relative">{s.label}</span>
            </a>
          ))}
        </motion.nav>
        <motion.div layout="position" className="flex items-center gap-1.5">
          {user ? (
            <Button href={HOME[user.role]} size="sm" className="rounded-full">Open dashboard</Button>
          ) : (
            <>
              <Button href="/login" variant="ghost" size="sm" className="rounded-full">Sign in</Button>
              <Button href="/signup" size="sm" className="rounded-full">Get started</Button>
            </>
          )}
        </motion.div>
      </motion.header>
    </div>
  );
}
