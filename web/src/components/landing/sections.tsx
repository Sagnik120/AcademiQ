"use client";

import {
  ArrowRight, BadgeCheck, Check, ClipboardCheck, Eye, FileText, Flag, GraduationCap, Presentation,
  ScanFace, ShieldCheck, Sparkles, Users,
} from "lucide-react";
import { motion, useInView, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { useRef, useState } from "react";
import { CountUp, Reveal } from "@/components/bits";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Kicker, Ring } from "@/components/ui/primitives";
import { cn, EASE } from "@/lib/utils";

/* ── Marquee ────────────────────────────────────── */

const TICKER = ["Face-verified check-in", "Head-pose tracking", "Tab-switch detection", "Fullscreen lock", "Second-person alerts", "Cited AI grading", "PDF to question paper", "Snapshot evidence", "Educator override", "Live classes"];

export function Ticker() {
  return (
    <div className="fade-x overflow-hidden border-y border-line bg-surface py-4" aria-hidden>
      <div className="animate-marquee flex w-max gap-10">
        {[...TICKER, ...TICKER].map((t, i) => (
          <span key={i} className="flex items-center gap-10 whitespace-nowrap font-mono text-[13px] uppercase tracking-[0.18em] text-ink-2">
            {t}
            <span className="h-2.5 w-2.5 rounded-full border-2 border-ink" />
          </span>
        ))}
      </div>
    </div>
  );
}

/* ── Numbers ────────────────────────────────────── */

// Facts about how the system works, not marketing claims
const NUMBERS = [
  { to: 2.5, decimals: 1, suffix: "s", label: "between analysed frames", body: "A frame is checked for face count and head pose every 2.5 seconds." },
  { to: 9, suffix: "", label: "kinds of integrity alert", body: "From a glance away to a second face, each with its own weight." },
  { to: 60, suffix: "", label: "trust score that raises a flag", body: "Every attempt starts at 100. Below 60, a human takes a look." },
  { to: 3, suffix: "", label: "question types, one paper", body: "Single choice, multiple choice and written answers together." },
];

export function Numbers() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-24 sm:py-28">
      <Reveal className="max-w-3xl">
        <Kicker>The problem</Kicker>
        <h2 className="mt-3 font-display text-[clamp(34px,4.8vw,58px)] font-semibold leading-[1.03] tracking-[-0.03em]">
          An online exam is only worth something if everyone believes the <span className="pencil-mark">result</span>.
        </h2>
        <p className="mt-5 text-lg leading-relaxed text-ink-2">
          Without an invigilator, anyone can sit in for anyone, and a search engine is one tab away. Written answers pile up ungraded for weeks. AcademiQ closes each of those gaps with a specific mechanism.
        </p>
      </Reveal>
      <div className="mt-14 grid gap-px overflow-hidden rounded-[26px] border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
        {NUMBERS.map((n, i) => (
          <Reveal key={n.label} delay={i * 0.07} className="bg-surface p-7">
            <p className="font-display text-6xl font-semibold tracking-tight text-pine-600">
              <CountUp to={n.to} decimals={n.decimals ?? 0} suffix={n.suffix} />
            </p>
            <p className="mt-3 text-sm font-bold text-ink">{n.label}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{n.body}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ── How it works: pinned scroll story ──────────── */

const STEPS = [
  { icon: ScanFace, kicker: "Before", title: "Check in with your face", body: "One live photo is matched against the Face ID on the profile. A mismatch doesn't lock anyone out: after three tries the attempt continues, flagged, with both photos saved for the educator." },
  { icon: Eye, kicker: "During", title: "Take the exam, watched fairly", body: "The exam runs fullscreen. Frames are checked for a missing face, a second person, or a head turned away. Tab switches and copy-paste are caught by the page itself." },
  { icon: Sparkles, kicker: "After", title: "Get graded with reasons", body: "Objective answers are scored the moment you submit. Written answers go to an AI examiner that quotes the phrases that earned marks and the ones that lost them." },
  { icon: Flag, kicker: "Review", title: "A human makes the call", body: "Educators see a timeline of every alert with the frame that caused it, can overrule any AI mark, and clear or confirm a flag with a note." },
];

function StepVisual({ index }: { index: number }) {
  return (
    <div className="relative grid h-full place-items-center overflow-hidden rounded-[28px] border border-line bg-surface p-6 shadow-[var(--shadow-lift)]">
      <div className="dot-grid absolute inset-0 opacity-60" />
      {index === 0 && (
        <motion.div key="v0" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: EASE }} className="relative w-full max-w-sm">
          <div className="flex items-center justify-center gap-4">
            {["On file", "Live"].map((label, i) => (
              <div key={label} className="flex-1">
                <div className="relative aspect-square overflow-hidden rounded-3xl bg-pine-900">
                  <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" fill="none" stroke="var(--pine-200)" strokeWidth="2" strokeLinecap="round">
                    <circle cx="50" cy="40" r="17" /><path d="M18 100c3-20 16-30 32-30s29 10 32 30" />
                  </svg>
                  {i === 1 && <span className="animate-scan absolute inset-x-3 top-3 h-[2px] rounded-full bg-pencil-300 shadow-[0_0_12px_2px_rgb(248_207_99/0.7)]" style={{ "--scan": "120px" } as React.CSSProperties} />}
                </div>
                <p className="mt-2 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">{label}</p>
              </div>
            ))}
          </div>
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.5, type: "spring", stiffness: 280, damping: 16 }} className="mx-auto mt-5 flex w-fit items-center gap-2 rounded-full bg-pine-600 px-4 py-2 text-sm font-semibold text-white">
            <BadgeCheck className="h-4 w-4" /> Match 94% · identity confirmed
          </motion.div>
        </motion.div>
      )}
      {index === 1 && (
        <motion.div key="v1" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: EASE }} className="relative w-full max-w-sm space-y-3">
          {[
            { label: "Face in frame", ok: true }, { label: "Looking at the screen", ok: true },
            { label: "One person only", ok: true }, { label: "Switched to another tab", ok: false },
          ].map((row, i) => (
            <motion.div key={row.label} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.12 * i, duration: 0.45, ease: EASE }} className={cn("flex items-center gap-3 rounded-2xl border bg-surface px-4 py-3", row.ok ? "border-line" : "border-signal-100 bg-signal-50")}>
              <span className={cn("grid h-7 w-7 place-items-center rounded-full text-white", row.ok ? "bg-pine-600" : "animate-pulse-ring-signal bg-signal-500")}>
                {row.ok ? <Check className="h-4 w-4" strokeWidth={3} /> : <span className="font-mono text-xs font-bold">!</span>}
              </span>
              <span className="flex-1 text-sm font-semibold">{row.label}</span>
              {!row.ok && <span className="font-mono text-xs font-bold text-signal-700">−5</span>}
            </motion.div>
          ))}
        </motion.div>
      )}
      {index === 2 && (
        <motion.div key="v2" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: EASE }} className="relative w-full max-w-sm rounded-2xl border border-line bg-surface p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">Written answer</span>
            <span className="rounded-full bg-pencil-50 px-2.5 py-0.5 font-mono text-xs font-bold text-pencil-700">4 / 5</span>
          </div>
          <p className="mt-3 text-[15px] leading-[2]">
            A hash table needs collision handling because{" "}
            <motion.mark initial={{ backgroundSize: "0% 100%" }} animate={{ backgroundSize: "100% 100%" }} transition={{ delay: 0.4, duration: 0.7 }} className="rounded bg-transparent bg-[linear-gradient(var(--pine-200),var(--pine-200))] bg-no-repeat px-0.5 text-ink">two keys can hash to the same bucket</motion.mark>
            . One fix is{" "}
            <motion.mark initial={{ backgroundSize: "0% 100%" }} animate={{ backgroundSize: "100% 100%" }} transition={{ delay: 0.9, duration: 0.7 }} className="rounded bg-transparent bg-[linear-gradient(var(--pine-200),var(--pine-200))] bg-no-repeat px-0.5 text-ink">chaining with a linked list</motion.mark>
            , and it is{" "}
            <motion.mark initial={{ backgroundSize: "0% 100%" }} animate={{ backgroundSize: "100% 100%" }} transition={{ delay: 1.4, duration: 0.7 }} className="rounded bg-transparent bg-[linear-gradient(var(--signal-100),var(--signal-100))] bg-no-repeat px-0.5 text-ink">always O(1)</motion.mark>.
          </p>
        </motion.div>
      )}
      {index === 3 && (
        <motion.div key="v3" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: EASE }} className="relative w-full max-w-sm">
          <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4">
            <Ring value={57} size={70} stroke={7} color="var(--signal-500)"><span className="font-mono text-lg font-semibold">57</span></Ring>
            <div><p className="font-semibold">Flagged attempt</p><p className="text-sm text-ink-3">6 alerts · 2 snapshots</p></div>
          </div>
          <ol className="relative mt-4 space-y-2.5 pl-16 before:absolute before:bottom-2 before:left-[24px] before:top-2 before:w-px before:bg-line-2">
            {[["04:12", "Head turned away"], ["09:47", "Switched tab or window"], ["15:03", "Another person in frame"]].map(([time, label], i) => (
              <motion.li key={time} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 * i + 0.2 }} className="relative rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-semibold">
                <span className="absolute -left-16 top-1/2 w-12 -translate-y-1/2 rounded-md bg-surface py-0.5 text-center font-mono text-[11px] text-ink-2 ring-1 ring-line">{time}</span>
                {label}
              </motion.li>
            ))}
          </ol>
        </motion.div>
      )}
    </div>
  );
}

export function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const progress = useTransform(scrollYProgress, [0, 1], ["0%", "100%"]);
  useMotionValueEvent(scrollYProgress, "change", (v) => setActive(Math.min(STEPS.length - 1, Math.floor(v * STEPS.length))));

  return (
    <section id="how" className="scroll-mt-24 border-y border-line bg-surface-2/60">
      <div className="mx-auto max-w-6xl px-5 pt-24 sm:pt-28">
        <Reveal className="max-w-2xl">
          <Kicker>How it works</Kicker>
          <h2 className="mt-3 font-display text-[clamp(34px,4.8vw,58px)] font-semibold leading-[1.03] tracking-[-0.03em]">Four moments, one honest exam.</h2>
        </Reveal>
      </div>

      {/* Desktop: the visual stays pinned while the steps scroll past */}
      <div ref={ref} className="relative mx-auto hidden max-w-6xl px-5 lg:block" style={{ height: `${STEPS.length * 78}vh` }}>
        <div className="sticky top-0 grid h-dvh grid-cols-[1fr_1.05fr] items-center gap-14 py-24">
          <div className="relative pl-9">
            <span className="absolute bottom-3 left-2.5 top-3 w-0.5 rounded bg-line-2" />
            <motion.span className="absolute left-2.5 top-3 w-0.5 rounded bg-pine-600" style={{ height: progress }} />
            <ol className="space-y-7">
              {STEPS.map((s, i) => {
                const on = i === active;
                return (
                  <li key={s.title} className={cn("relative transition-opacity duration-500", on ? "opacity-100" : "opacity-35")}>
                    <span className={cn("absolute -left-9 top-1 grid h-5 w-5 place-items-center rounded-full border-2 bg-surface-2 transition-colors duration-300", on || i < active ? "border-pine-600 bg-pine-600" : "border-line-2")}>
                      {(on || i < active) && <Check className="h-3 w-3 text-white" strokeWidth={4} />}
                    </span>
                    <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-pine-600">{String(i + 1).padStart(2, "0")} · {s.kicker}</p>
                    <h3 className="mt-1 font-display text-[28px] font-semibold leading-tight tracking-tight">{s.title}</h3>
                    <motion.p initial={false} animate={{ height: on ? "auto" : 0, opacity: on ? 1 : 0 }} transition={{ duration: 0.45, ease: EASE }} className="overflow-hidden text-[15px] leading-relaxed text-ink-2">
                      <span className="block pt-2">{s.body}</span>
                    </motion.p>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="h-[min(520px,62vh)]"><StepVisual index={active} /></div>
        </div>
      </div>

      {/* Mobile: plain stacked steps */}
      <div className="mx-auto max-w-6xl space-y-10 px-5 py-14 lg:hidden">
        {STEPS.map((s, i) => (
          <Reveal key={s.title}>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-pine-600">{String(i + 1).padStart(2, "0")} · {s.kicker}</p>
            <h3 className="mt-1 font-display text-3xl font-semibold tracking-tight">{s.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{s.body}</p>
            <div className="mt-5 h-[340px]"><StepVisual index={i} /></div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ── AI grading + generator ─────────────────────── */

const DRAFTS = [
  { type: "Single choice", text: "Which traversal of a BST visits keys in sorted order?", marks: 1 },
  { type: "Multiple choice", text: "Which of these sorting algorithms are stable?", marks: 2 },
  { type: "Written answer", text: "Explain why a hash table needs a collision strategy.", marks: 5 },
];

export function Grading() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-120px" });
  const rubric = [{ label: "Conceptual accuracy", value: 80 }, { label: "Completeness", value: 90 }, { label: "Clarity", value: 70 }];

  return (
    <section id="grading" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-24 sm:py-32">
      <div className="grid items-center gap-14 lg:grid-cols-2">
        <Reveal>
          <Kicker>AI grading</Kicker>
          <h2 className="mt-3 font-display text-[clamp(34px,4.8vw,58px)] font-semibold leading-[1.03] tracking-[-0.03em]">Marks that come with a <span className="pencil-mark">because</span>.</h2>
          <p className="mt-5 text-lg leading-relaxed text-ink-2">
            The AI examiner compares each written answer with the educator&apos;s reference answer and splits the marks across accuracy, completeness and clarity. It quotes the candidate&apos;s own words to justify every mark, so the feedback can be checked, argued with, and overruled.
          </p>
          <ul className="mt-7 space-y-3">
            {["Phrases that earned marks are highlighted green", "Phrases that lost marks are underlined, with the reason", "An educator can change any mark and leave a note"].map((t) => (
              <li key={t} className="flex items-start gap-3 text-[15px] text-ink-2"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-pine-600 text-white"><Check className="h-3 w-3" strokeWidth={3.5} /></span>{t}</li>
            ))}
          </ul>
        </Reveal>

        <div ref={ref} className="relative">
          <motion.div initial={{ opacity: 0, y: 30, rotate: 1.5 }} animate={inView ? { opacity: 1, y: 0, rotate: 1.5 } : {}} transition={{ duration: 0.8, ease: EASE }} className="rounded-[28px] border border-line bg-surface p-6 shadow-[var(--shadow-lift)] sm:p-7">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">Q5 · written answer</span>
              <motion.span initial={{ scale: 0 }} animate={inView ? { scale: 1 } : {}} transition={{ delay: 1.9, type: "spring", stiffness: 300, damping: 14 }} className="-rotate-6 rounded-lg border-[3px] border-pine-600 px-3 py-1 font-mono text-lg font-bold text-pine-600">4/5</motion.span>
            </div>
            <p className="mt-4 text-[15px] leading-[2.05] text-ink">
              {[
                { t: "A hash table maps a huge key space onto a small array, so ", k: "plain" },
                { t: "two different keys can land in the same bucket", k: "earned", d: 0.3 },
                { t: ". ", k: "plain" },
                { t: "Separate chaining keeps a linked list in each bucket", k: "earned", d: 0.8 },
                { t: " so both entries stay retrievable. Lookups are ", k: "plain" },
                { t: "always constant time no matter what", k: "lost", d: 1.3 },
                { t: ".", k: "plain" },
              ].map((seg, i) =>
                seg.k === "plain" ? <span key={i}>{seg.t}</span> : (
                  <motion.mark
                    key={i}
                    initial={{ backgroundSize: "0% 100%" }} animate={inView ? { backgroundSize: "100% 100%" } : {}} transition={{ delay: seg.d, duration: 0.6, ease: EASE }}
                    className={cn("rounded bg-transparent bg-no-repeat px-0.5 text-ink", seg.k === "earned" ? "bg-[linear-gradient(var(--pine-200),var(--pine-200))]" : "bg-[linear-gradient(var(--signal-100),var(--signal-100))] underline decoration-signal-500 decoration-wavy underline-offset-4")}
                  >
                    {seg.t}
                  </motion.mark>
                ),
              )}
            </p>
            <div className="mt-5 space-y-3 border-t border-line pt-5">
              {rubric.map((r, i) => (
                <div key={r.label}>
                  <div className="mb-1 flex justify-between text-xs font-semibold text-ink-2"><span>{r.label}</span><span className="font-mono">{r.value}%</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-3">
                    <motion.div className="h-full rounded-full bg-pine-500" initial={{ width: 0 }} animate={inView ? { width: `${r.value}%` } : {}} transition={{ delay: 1.5 + i * 0.12, duration: 0.8, ease: EASE }} />
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={inView ? { opacity: 1, scale: 1 } : {}} transition={{ delay: 2.1, duration: 0.5 }} className="absolute -bottom-6 -left-3 max-w-[250px] rounded-2xl bg-ink p-4 text-sm text-white shadow-[var(--shadow-lift)] sm:-left-8">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-pencil-300">Why −1</p>
            <p className="mt-1 leading-snug">Lookup is O(1) on average. With many collisions it degrades to O(n).</p>
          </motion.div>
        </div>
      </div>

      {/* Generator */}
      <div className="mt-32 grid items-center gap-14 lg:grid-cols-2">
        <div className="relative order-2 lg:order-1">
          <div className="grid grid-cols-[130px_1fr] items-center gap-5 sm:grid-cols-[170px_1fr]">
            <Reveal>
              <div className="animate-float-soft relative rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-lift)]">
                <FileText className="h-6 w-6 text-signal-500" />
                <p className="mt-2 text-xs font-bold">unit-3-notes.pdf</p>
                <div className="mt-3 space-y-1.5">{[100, 86, 94, 70, 90, 60].map((w, i) => <span key={i} className="block h-1.5 rounded-full bg-surface-3" style={{ width: `${w}%` }} />)}</div>
                <span className="animate-scan absolute inset-x-2 top-2 h-[2px] rounded-full bg-pine-500 shadow-[0_0_12px_2px_rgb(26_138_97/0.5)]" style={{ "--scan": "118px" } as React.CSSProperties} />
              </div>
            </Reveal>
            <div className="space-y-3">
              {DRAFTS.map((d, i) => (
                <Reveal key={d.text} delay={0.15 + i * 0.14} y={16}>
                  <div className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-ink-2">{d.type}</span>
                      <span className="font-mono text-xs font-semibold text-ink-3">{d.marks} {d.marks === 1 ? "mark" : "marks"}</span>
                    </div>
                    <p className="mt-2 text-sm font-medium leading-snug">{d.text}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
        <Reveal className="order-1 lg:order-2">
          <Kicker>Question generator</Kicker>
          <h2 className="mt-3 font-display text-[clamp(34px,4.8vw,58px)] font-semibold leading-[1.03] tracking-[-0.03em]">Your notes in. A question paper out.</h2>
          <p className="mt-5 text-lg leading-relaxed text-ink-2">
            Upload a PDF or paste a chapter and say how many of each question type you want. The AI drafts them with answers, options and a difficulty rating. Nothing enters the question bank until an educator approves it.
          </p>
        </Reveal>
      </div>
    </section>
  );
}

/* ── Roles ──────────────────────────────────────── */

const ROLES = [
  {
    icon: GraduationCap, title: "Candidates", tone: "bg-pine-900 text-white", sub: "text-pine-200", chip: "bg-white/10 text-pencil-300",
    points: ["A hall-ticket profile with your photo and Face ID", "Answers save as you type; a dropped connection loses nothing", "Scorecards that show exactly where marks went"],
  },
  {
    icon: Presentation, title: "Educators", tone: "bg-surface text-ink border border-line", sub: "text-ink-2", chip: "bg-pine-50 text-pine-600",
    points: ["Courses, lessons, a question bank and timed papers", "An alert timeline with snapshots for every attempt", "Override any AI mark, clear or confirm any flag"],
  },
  {
    icon: ShieldCheck, title: "Administrators", tone: "bg-pencil-100 text-ink", sub: "text-ink-2", chip: "bg-surface text-pencil-700",
    points: ["Live counts of people, exams and open proctoring sessions", "Deactivate and restore accounts in one click", "An audit log of every administrative change"],
  },
];

export function Roles() {
  return (
    <section id="roles" className="scroll-mt-24 border-t border-line bg-surface-2/60 py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <Reveal className="max-w-2xl">
          <Kicker>Who it&apos;s for</Kicker>
          <h2 className="mt-3 font-display text-[clamp(34px,4.8vw,58px)] font-semibold leading-[1.03] tracking-[-0.03em]">One platform, three seats in the hall.</h2>
        </Reveal>
        <div className="mt-12 grid gap-5 lg:grid-cols-3">
          {ROLES.map((r, i) => (
            <Reveal key={r.title} delay={i * 0.1}>
              <motion.div whileHover={{ y: -8 }} transition={{ type: "spring", stiffness: 300, damping: 22 }} className={cn("h-full rounded-[28px] p-7 shadow-[var(--shadow-soft)]", r.tone)}>
                <span className={cn("grid h-12 w-12 place-items-center rounded-2xl", r.chip)}><r.icon className="h-6 w-6" /></span>
                <h3 className="mt-6 font-display text-3xl font-semibold tracking-tight">{r.title}</h3>
                <ul className="mt-5 space-y-3.5">
                  {r.points.map((p) => (
                    <li key={p} className={cn("flex gap-3 text-[15px] leading-relaxed", r.sub)}><Check className="mt-1 h-4 w-4 shrink-0" strokeWidth={3} /> {p}</li>
                  ))}
                </ul>
              </motion.div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── Closing CTA + footer ───────────────────────── */

export function Final() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const scale = useTransform(scrollYProgress, [0, 1], [0.86, 1]);
  const radius = useTransform(scrollYProgress, [0, 1], [56, 32]);

  return (
    <section ref={ref} className="px-3 py-20 sm:px-5 sm:py-28">
      <motion.div style={{ scale, borderRadius: radius }} className="relative mx-auto max-w-6xl overflow-hidden bg-pine-600 px-6 py-20 text-center text-white sm:py-28">
        <div className="absolute inset-0 opacity-[0.16] [background-image:radial-gradient(circle,#fff_1px,transparent_1.4px)] [background-size:22px_22px]" />
        <div className="absolute -left-6 top-10 hidden gap-2 opacity-25 sm:grid">
          {Array.from({ length: 6 }).map((_, r) => (
            <div key={r} className="flex gap-2">
              {Array.from({ length: 5 }).map((_, c) => <span key={c} className={cn("h-5 w-5 rounded-full border-2 border-white", (r * 2 + c) % 4 === 1 && "bg-white")} />)}
            </div>
          ))}
        </div>
        <div className="relative">
          <span className="mx-auto mb-6 flex w-fit items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.18em]"><ClipboardCheck className="h-3.5 w-3.5" /> Free to try</span>
          <h2 className="mx-auto max-w-3xl font-display text-[clamp(40px,6.4vw,84px)] font-semibold leading-[0.96] tracking-[-0.035em]">Run your next exam with nothing left to doubt.</h2>
          <p className="mx-auto mt-6 max-w-xl text-lg text-pine-100">Create an account, set up Face ID, and take the demo paper in under five minutes.</p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Button href="/signup" variant="pencil" size="lg" iconRight={<ArrowRight className="h-4 w-4" />}>Create your account</Button>
            <Button href="/login" size="lg" className="border border-white/30 bg-white/10 shadow-none hover:bg-white/20">Sign in</Button>
          </div>
        </div>
      </motion.div>

      <footer className="mx-auto mt-14 flex max-w-6xl flex-wrap items-center justify-between gap-4 px-2 text-sm text-ink-3">
        <Logo />
        <p className="flex items-center gap-2"><Users className="h-4 w-4" /> Built for candidates, educators and the people who vouch for both.</p>
      </footer>
    </section>
  );
}
