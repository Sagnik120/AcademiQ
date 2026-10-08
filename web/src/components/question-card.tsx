"use client";

import { Check, Sparkles } from "lucide-react";
import { TYPE_LABEL } from "@/components/bits";
import { Badge } from "@/components/ui/primitives";
import type { QuestionType } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  type: QuestionType;
  text: string;
  marks: number;
  difficulty?: number | null;
  options?: { option_text: string; is_correct: boolean }[] | null;
  reference?: string | null;
  explanation?: string | null;
  ai?: boolean;
  actions?: React.ReactNode;
  className?: string;
};

export function Difficulty({ level }: { level: number | null | undefined }) {
  if (!level) return null;
  return (
    <span className="flex items-center gap-0.5" title={`Difficulty ${level} of 5`} aria-label={`Difficulty ${level} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={cn("h-1.5 w-3.5 rounded-full", n <= level ? "bg-pencil-500" : "bg-surface-3")} />
      ))}
    </span>
  );
}

export function QuestionCard({ type, text, marks, difficulty, options, reference, explanation, ai, actions, className }: Props) {
  return (
    <article className={cn("rounded-[22px] border border-line bg-surface p-5 shadow-[var(--shadow-soft)]", className)}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={type === "text" ? "sky" : "neutral"}>{TYPE_LABEL[type]}</Badge>
          <span className="font-mono text-xs font-semibold text-ink-2">{marks} {marks === 1 ? "mark" : "marks"}</span>
          <Difficulty level={difficulty} />
          {ai && <Badge tone="pencil"><Sparkles className="h-3 w-3" /> AI drafted</Badge>}
        </div>
        {actions && <div className="flex items-center gap-1.5">{actions}</div>}
      </header>
      <p className="mt-3 whitespace-pre-line text-[15px] font-medium leading-relaxed text-ink [overflow-wrap:anywhere]">{text}</p>
      {options && options.length > 0 && (
        <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
          {options.map((o, i) => (
            <li key={i} className={cn("flex items-start gap-2.5 rounded-xl border px-3 py-2 text-sm", o.is_correct ? "border-pine-200 bg-pine-50 text-ink" : "border-line text-ink-2")}>
              <span className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border font-mono text-[10px] font-bold", o.is_correct ? "border-pine-600 bg-pine-600 text-white" : "border-line-2 text-ink-3")}>
                {o.is_correct ? <Check className="h-3 w-3" strokeWidth={3.5} /> : String.fromCharCode(65 + i)}
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{o.option_text}</span>
            </li>
          ))}
        </ul>
      )}
      {reference && (
        <div className="mt-3 rounded-xl bg-surface-2 p-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-3">Reference answer</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{reference}</p>
        </div>
      )}
      {explanation && <p className="mt-3 text-sm text-ink-3 [overflow-wrap:anywhere]"><b className="text-ink-2">Explanation:</b> {explanation}</p>}
    </article>
  );
}
