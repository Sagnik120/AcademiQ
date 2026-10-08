"use client";

import { RotateCcw, UserMinus, UserPlus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Reveal } from "@/components/bits";
import { ScanLoader } from "@/components/brand/loaders";
import { Button } from "@/components/ui/button";
import { Kicker, Ring } from "@/components/ui/primitives";
import { ALERT_LABEL, cn, trustTone } from "@/lib/utils";
import type { Pose } from "./avatar-scene";

const AvatarScene = dynamic(() => import("./avatar-scene"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center"><ScanLoader label="Loading the candidate" /></div>,
});

// The same thresholds and deductions the proctoring service applies to real frames
const DEDUCTION: Record<string, number> = { head_turn_mild: 2, head_turn_severe: 5, head_down: 2, absent: 8, multiple_face: 10 };
const COOLDOWN_MS = 3000;
const COLOR = { pine: "var(--pine-500)", pencil: "var(--pencil-500)", signal: "var(--signal-500)" };

function classify(pose: Pose, present: boolean, companion: boolean): string | null {
  if (!present) return "absent";
  if (companion) return "multiple_face";
  if (Math.abs(pose.yaw) > 30) return "head_turn_severe";
  if (Math.abs(pose.yaw) > 15) return "head_turn_mild";
  if (pose.pitch < -20) return "head_down";
  return null;
}

const noop = () => () => {};
let webglSupport: boolean | null = null;
function hasWebGL() {
  if (webglSupport === null) {
    try {
      const canvas = document.createElement("canvas");
      webglSupport = !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
    } catch {
      webglSupport = false;
    }
  }
  return webglSupport;
}

type LogEntry = { id: number; type: string; at: number };

export function ProctorDemo() {
  const stage = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const [pose, setPose] = useState<Pose>({ yaw: 0, pitch: 0 });
  const [present, setPresent] = useState(true);
  const [companion, setCompanion] = useState(false);
  const [trust, setTrust] = useState(100);
  const [log, setLog] = useState<LogEntry[]>([]);
  const webgl = useSyncExternalStore(noop, hasWebGL, () => true);
  const lastFired = useRef<Record<string, number>>({});
  const started = useRef(0);
  const seq = useRef(0);

  useEffect(() => {
    started.current = Date.now();
  }, []);

  const state = classify(pose, present, companion);

  // Fire an alert when a state appears, then at most once per cooldown while it lasts
  useEffect(() => {
    if (!state) return;
    const fire = () => {
      const now = Date.now();
      if (now - (lastFired.current[state] ?? 0) < COOLDOWN_MS) return;
      lastFired.current[state] = now;
      setTrust((t) => Math.max(0, t - DEDUCTION[state]));
      setLog((l) => [{ id: ++seq.current, type: state, at: Math.round((now - started.current) / 1000) }, ...l].slice(0, 5));
    };
    fire();
    const t = setInterval(fire, 500);
    return () => clearInterval(t);
  }, [state]);

  const onMove = useCallback((e: React.PointerEvent) => {
    const r = stage.current!.getBoundingClientRect();
    pointer.current = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1 };
  }, []);

  const reset = () => {
    setTrust(100);
    setLog([]);
    setPresent(true);
    setCompanion(false);
    lastFired.current = {};
    started.current = Date.now();
  };

  const tone = trustTone(trust);
  const alerting = !!state;

  return (
    <section id="proctor" className="relative scroll-mt-24 overflow-hidden bg-pine-900 py-24 text-white sm:py-32">
      <div className="absolute inset-0 opacity-[0.12] [background-image:radial-gradient(circle,#fff_1px,transparent_1.4px)] [background-size:22px_22px]" />
      <div className="absolute left-1/2 top-0 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-pine-500/25 blur-[130px]" />

      <div className="relative mx-auto max-w-6xl px-5">
        <Reveal className="max-w-2xl">
          <Kicker className="text-pencil-300">Live proctor · try it</Kicker>
          <h2 className="mt-3 font-display text-[clamp(38px,5.4vw,66px)] font-semibold leading-[1.0] tracking-[-0.03em]">
            Move your pointer. <span className="text-pencil-300">The proctor follows the head.</span>
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-pine-200">
            This candidate looks wherever you point. Steer them away from the screen, walk them out of frame, or bring in a friend. The trust score reacts with the same rules the real exam uses.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-5 lg:grid-cols-[1fr_340px]">
          {/* Camera stage */}
          <Reveal>
            <div
              ref={stage}
              onPointerMove={onMove}
              onPointerLeave={() => (pointer.current = { x: 0, y: 0 })}
              className={cn(
                "relative aspect-[4/3] touch-none overflow-hidden rounded-[28px] border-2 bg-gradient-to-b from-pine-700 to-pine-900 transition-colors duration-300 sm:aspect-[16/10]",
                alerting ? "border-signal-500" : "border-pine-600",
              )}
            >
              {webgl ? (
                <AvatarScene pointer={pointer} present={present} companion={companion} onPose={setPose} />
              ) : (
                <div className="grid h-full place-items-center px-8 text-center text-pine-200">3D preview needs WebGL, which this browser has switched off.</div>
              )}

              {/* Viewfinder */}
              {["left-4 top-4 border-l-[3px] border-t-[3px] rounded-tl-xl", "right-4 top-4 border-r-[3px] border-t-[3px] rounded-tr-xl", "left-4 bottom-4 border-l-[3px] border-b-[3px] rounded-bl-xl", "right-4 bottom-4 border-r-[3px] border-b-[3px] rounded-br-xl"].map((c) => (
                <span key={c} className={cn("pointer-events-none absolute h-9 w-9 transition-colors duration-300", alerting ? "border-signal-500" : "border-pencil-300", c)} />
              ))}
              <span className="pointer-events-none absolute left-6 top-6 flex items-center gap-1.5 rounded-full bg-ink/60 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em]">
                <span className="animate-blink h-1.5 w-1.5 rounded-full bg-signal-500" /> Live
              </span>
              <div className="pointer-events-none absolute right-6 top-6 rounded-xl bg-ink/60 px-3 py-2 font-mono text-[11px] leading-relaxed">
                <p>YAW <span className={cn("ml-2 inline-block w-12 text-right font-semibold tabular-nums", Math.abs(pose.yaw) > 15 && "text-pencil-300")}>{pose.yaw.toFixed(0)}°</span></p>
                <p>PITCH <span className={cn("ml-2 inline-block w-10 text-right font-semibold tabular-nums", pose.pitch < -20 && "text-pencil-300")}>{pose.pitch.toFixed(0)}°</span></p>
              </div>

              <AnimatePresence>
                {state && (
                  <motion.div
                    key={state}
                    initial={{ opacity: 0, y: 14, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }}
                    className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center"
                  >
                    <span className="rounded-full bg-signal-500 px-4 py-2 text-sm font-semibold shadow-lg">{ALERT_LABEL[state]}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant={present ? "outline" : "pencil"} onClick={() => setPresent((p) => !p)} icon={<UserMinus className="h-4 w-4" />}>{present ? "Leave the frame" : "Come back"}</Button>
              <Button variant={companion ? "pencil" : "outline"} onClick={() => setCompanion((c) => !c)} icon={<UserPlus className="h-4 w-4" />}>{companion ? "Send friend away" : "Bring a friend"}</Button>
              <Button variant="ghost" className="text-pine-200 hover:bg-white/10 hover:text-white" onClick={reset} icon={<RotateCcw className="h-4 w-4" />}>Reset</Button>
            </div>
          </Reveal>

          {/* Readout */}
          <Reveal delay={0.1} className="flex flex-col gap-5">
            <div className="rounded-[24px] border border-white/15 bg-white/[0.07] p-6 backdrop-blur">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-pine-200">Trust score</p>
              <div className="mt-4 flex items-center gap-5">
                <Ring value={trust} size={104} stroke={10} color={COLOR[tone]} track="rgb(255 255 255 / 0.14)">
                  <span className="font-mono text-3xl font-semibold tabular-nums">{trust}</span>
                </Ring>
                <div>
                  <p className="font-display text-2xl font-semibold leading-tight">{trust < 60 ? "Flagged for review" : trust < 80 ? "Getting risky" : "Looks clean"}</p>
                  <p className="mt-1 text-sm text-pine-200">Below 60, the attempt is flagged and the educator is notified.</p>
                </div>
              </div>
            </div>

            <div className="flex-1 rounded-[24px] border border-white/15 bg-white/[0.07] p-6 backdrop-blur">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-pine-200">Alert log</p>
              <ul className="mt-3 space-y-2">
                {log.length === 0 && <li className="py-6 text-center text-sm text-pine-200">Nothing recorded. Try looking away.</li>}
                <AnimatePresence initial={false}>
                  {log.map((entry) => (
                    <motion.li
                      key={entry.id} layout
                      initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                      className="flex items-center justify-between gap-3 rounded-xl bg-white/10 px-3 py-2 text-sm"
                    >
                      <span className="min-w-0 truncate font-medium">{ALERT_LABEL[entry.type]}</span>
                      <span className="shrink-0 font-mono text-xs text-pencil-300">−{DEDUCTION[entry.type]} · {entry.at}s</span>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
