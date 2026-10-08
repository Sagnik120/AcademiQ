"use client";

import { ArrowRight, BadgeCheck, PlayCircle, ScanFace, ShieldCheck, Sparkles } from "lucide-react";
import { motion, useScroll, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Ring } from "@/components/ui/primitives";
import { clock, cn, EASE } from "@/lib/utils";

const HEADLINE = ["Exams", "you", "can", "trust."];
const OPTIONS = ["A linked list", "A hash table", "A binary heap", "A stack"];

function Countdown() {
  const [left, setLeft] = useState(42 * 60 + 18);
  useEffect(() => {
    const t = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 42 * 60 + 18)), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="font-mono text-lg font-semibold tabular-nums">{clock(left)}</span>;
}

/** A live-looking exam: the sheet fills itself, the proctor tile scans, the trust ring holds. */
function ExamScene() {
  // One tick drives the loop: odd ticks show the answer picked, each full cycle fills one more bubble
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1900);
    return () => clearInterval(t);
  }, []);
  const picked = tick % 2 === 1 ? 1 : null;
  const filled = 6 + (Math.floor(tick / 2) % 6);

  return (
    <div className="relative mx-auto aspect-[10/11] w-full max-w-[520px]">
      {/* Answer sheet */}
      <motion.div
        initial={{ opacity: 0, y: 40, rotate: -4 }} animate={{ opacity: 1, y: 0, rotate: -2 }} transition={{ duration: 0.9, ease: EASE, delay: 0.25 }}
        className="absolute left-0 top-[9%] w-[82%] rounded-[26px] border border-line bg-surface p-5 shadow-[var(--shadow-lift)] sm:p-6"
      >
        <div className="timing-track absolute inset-y-6 left-2 w-1 opacity-80" />
        <div className="ml-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">Question 07 of 12</span>
            <span className="flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1"><Countdown /></span>
          </div>
          <p className="mt-4 max-w-[74%] font-display text-[19px] font-medium leading-snug sm:text-[21px]">Which structure gives O(1) average lookup by key?</p>
          <div className="mt-4 grid gap-2">
            {OPTIONS.map((o, i) => {
              const on = picked === i;
              return (
                <div key={o} className={cn("flex items-center gap-3 rounded-xl border-2 px-3 py-2 text-sm transition-colors duration-300", on ? "border-pine-600 bg-pine-50" : "border-line")}>
                  <span className={cn("relative grid h-6 w-6 place-items-center rounded-full border-2 font-mono text-[10px] font-bold transition-colors duration-300", on ? "border-ink bg-ink text-white" : "border-line-2 text-ink-3")}>{String.fromCharCode(65 + i)}</span>
                  {o}
                </div>
              );
            })}
          </div>
          <div className="mt-5 flex gap-1.5">
            {Array.from({ length: 12 }).map((_, i) => (
              <span key={i} className={cn("h-3.5 w-3.5 rounded-full border-2 transition-colors duration-500", i < filled ? "border-ink bg-ink" : i === filled ? "border-pine-500" : "border-line-2")} />
            ))}
          </div>
        </div>
      </motion.div>

      {/* Proctor tile */}
      <motion.div
        initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, ease: EASE, delay: 0.6 }}
        className="animate-float-soft absolute right-0 top-0 w-[42%] overflow-hidden rounded-[22px] border border-pine-700 bg-pine-900 shadow-[var(--shadow-lift)]"
      >
        <div className="relative aspect-[4/3.4]">
          <svg viewBox="0 0 100 85" className="absolute inset-0 h-full w-full" fill="none" stroke="var(--pine-200)" strokeWidth="1.6" strokeLinecap="round">
            <circle cx="50" cy="34" r="15" />
            <path d="M20 85c3-18 15-26 30-26s27 8 30 26" />
          </svg>
          {["left-2 top-2 border-l-2 border-t-2 rounded-tl-md", "right-2 top-2 border-r-2 border-t-2 rounded-tr-md", "left-2 bottom-2 border-l-2 border-b-2 rounded-bl-md", "right-2 bottom-2 border-r-2 border-b-2 rounded-br-md"].map((c) => (
            <span key={c} className={cn("absolute h-4 w-4 border-pencil-300", c)} />
          ))}
          <span className="animate-scan absolute inset-x-3 top-3 h-[2px] rounded-full bg-pencil-300 shadow-[0_0_12px_2px_rgb(248_207_99/0.7)]" style={{ "--scan": "110px" } as React.CSSProperties} />
          <span className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-ink/60 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-white"><span className="animate-blink h-1 w-1 rounded-full bg-signal-500" /> Rec</span>
        </div>
        <p className="flex items-center gap-1.5 px-3 py-2 text-[11px] font-semibold text-pine-100"><BadgeCheck className="h-3.5 w-3.5 text-pencil-300" /> Face matched · 1 person</p>
      </motion.div>

      {/* Trust ring */}
      <motion.div
        initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, ease: EASE, delay: 0.8 }}
        className="absolute bottom-[4%] right-[4%] flex items-center gap-3 rounded-[22px] border border-line bg-surface p-3.5 pr-5 shadow-[var(--shadow-lift)]"
      >
        <Ring value={98} size={62} stroke={6}><span className="font-mono text-lg font-semibold">98</span></Ring>
        <div>
          <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-ink-3">Trust score</p>
          <p className="text-sm font-semibold">No alerts</p>
        </div>
      </motion.div>

      {/* AI grade chip */}
      <motion.div
        initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.7, ease: EASE, delay: 1 }}
        className="absolute bottom-0 left-[6%] flex items-center gap-2.5 rounded-2xl bg-ink px-4 py-3 text-white shadow-[var(--shadow-lift)]"
      >
        <Sparkles className="h-4 w-4 text-pencil-300" />
        <span className="text-sm font-semibold">Written answer graded <span className="font-mono text-pencil-300">4/5</span></span>
      </motion.div>
    </div>
  );
}

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const sceneY = useTransform(scrollYProgress, [0, 1], [0, 110]);
  const textY = useTransform(scrollYProgress, [0, 1], [0, -50]);
  const fade = useTransform(scrollYProgress, [0, 0.8], [1, 0]);

  return (
    <section ref={ref} className="relative overflow-hidden pb-16 pt-32 sm:pt-40">
      <div className="dot-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,#000_25%,transparent_72%)]" />
      <div className="timing-track absolute bottom-0 left-4 top-28 hidden w-1.5 opacity-70 xl:block" />
      <div className="absolute -right-40 top-10 h-[480px] w-[480px] rounded-full bg-pine-200/45 blur-[110px]" />
      <div className="absolute -left-40 top-80 h-[360px] w-[360px] rounded-full bg-pencil-100/80 blur-[100px]" />

      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 lg:grid-cols-[1.05fr_1fr] lg:gap-8">
        <motion.div style={{ y: textY, opacity: fade }}>
          <motion.p
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}
            className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-2 shadow-[var(--shadow-soft)]"
          >
            <span className="animate-pulse-ring h-2 w-2 rounded-full bg-pine-500" /> AI-proctored exams, start to scorecard
          </motion.p>

          <h1 className="mt-6 font-display text-[clamp(52px,8.6vw,108px)] font-semibold leading-[0.93] tracking-[-0.035em] text-ink">
            {HEADLINE.map((word, i) => (
              <span key={word} className="inline-block overflow-hidden pb-[0.12em] pr-[0.22em] align-bottom">
                <motion.span
                  className={cn("inline-block", i === 3 && "text-pine-600")}
                  initial={{ y: "110%" }} animate={{ y: 0 }} transition={{ duration: 0.9, ease: EASE, delay: 0.1 + i * 0.09 }}
                >
                  {word}
                </motion.span>
              </span>
            ))}
          </h1>

          <motion.p
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE, delay: 0.55 }}
            className="mt-6 max-w-[520px] text-lg leading-relaxed text-ink-2"
          >
            AcademiQ checks who is sitting the exam, watches how it is taken, and grades written answers with the reasons shown. Educators get evidence, candidates get a fair result.
          </motion.p>

          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE, delay: 0.7 }} className="mt-8 flex flex-wrap gap-3">
            <Button href="/signup" size="lg" iconRight={<ArrowRight className="h-4 w-4" />}>Create a free account</Button>
            <a href="#proctor"><Button variant="outline" size="lg" icon={<PlayCircle className="h-4 w-4" />}>Try the live proctor</Button></a>
          </motion.div>

          <motion.ul initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.95 }} className="mt-9 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-ink-2">
            <li className="flex items-center gap-2"><ScanFace className="h-4 w-4 text-pine-600" /> Face-verified check-in</li>
            <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-pine-600" /> Head-pose monitoring</li>
            <li className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-pine-600" /> Cited AI grading</li>
          </motion.ul>
        </motion.div>

        <motion.div style={{ y: sceneY }}>
          <ExamScene />
        </motion.div>
      </div>
    </section>
  );
}
