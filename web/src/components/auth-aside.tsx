"use client";

import { motion } from "motion/react";
import { ScanFace, ShieldCheck, Sparkles } from "lucide-react";
import { Ring } from "@/components/ui/primitives";
import { EASE } from "@/lib/utils";

const POINTS = [
  { icon: ScanFace, title: "Face-verified check-in", body: "Your live photo is matched with the one on file before the timer starts." },
  { icon: ShieldCheck, title: "A trust score, not a verdict", body: "Every alert is logged with a snapshot so a human makes the final call." },
  { icon: Sparkles, title: "Written answers, graded with reasons", body: "AI marks long answers and quotes the exact phrases that earned or lost marks." },
];

export function AuthAside() {
  return (
    <aside className="relative hidden overflow-hidden bg-pine-900 lg:block">
      <div className="absolute inset-0 opacity-[0.16] [background-image:radial-gradient(circle,#fff_1px,transparent_1.4px)] [background-size:22px_22px]" />
      <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-pine-500/30 blur-3xl" />
      <div className="relative flex h-full flex-col justify-between p-12">
        <motion.div
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, ease: EASE, delay: 0.1 }}
          className="w-fit rounded-[24px] border border-white/15 bg-white/10 p-5 backdrop-blur"
        >
          <div className="flex items-center gap-4">
            <Ring value={96} size={76} stroke={7} color="var(--pencil-300)" track="rgb(255 255 255 / 0.16)">
              <span className="font-mono text-lg font-semibold text-white">96</span>
            </Ring>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-pine-200">Trust score</p>
              <p className="font-display text-xl font-semibold text-white">Session looks clean</p>
              <p className="text-sm text-pine-200">1 alert · 42 min · face matched</p>
            </div>
          </div>
        </motion.div>

        <div>
          <h2 className="font-display text-[44px] font-semibold leading-[1.05] tracking-tight text-white">
            Exams that are fair to <span className="text-pencil-300">every</span> candidate.
          </h2>
          <ul className="mt-9 space-y-5">
            {POINTS.map((p, i) => (
              <motion.li
                key={p.title}
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.5, ease: EASE, delay: 0.25 + i * 0.1 }}
                className="flex gap-4"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 text-pencil-300">
                  <p.icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block font-semibold text-white">{p.title}</span>
                  <span className="block text-sm leading-relaxed text-pine-200">{p.body}</span>
                </span>
              </motion.li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}
