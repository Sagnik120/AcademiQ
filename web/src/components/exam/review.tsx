"use client";

import { Check, MessageSquareQuote, Minus, Sparkles, UserPen, X } from "lucide-react";
import { TYPE_LABEL } from "@/components/bits";
import { PencilLoader } from "@/components/brand/loaders";
import { Badge } from "@/components/ui/primitives";
import type { Citation, ResultResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

type Segment = { text: string; kind: "plain" | "earned" | "lost"; reason?: string; marks?: number };

/** Splits an answer into plain and highlighted runs using the phrases the grader quoted. */
function highlight(text: string, earned: Citation[], lost: Citation[]): Segment[] {
  const lower = text.toLowerCase();
  const spans: { start: number; end: number; kind: "earned" | "lost"; reason: string; marks: number }[] = [];
  const place = (items: Citation[], kind: "earned" | "lost") => {
    for (const c of items) {
      const phrase = c.text?.trim();
      if (!phrase) continue;
      const start = lower.indexOf(phrase.toLowerCase());
      if (start === -1) continue;
      const end = start + phrase.length;
      if (spans.some((s) => start < s.end && end > s.start)) continue;
      spans.push({ start, end, kind, reason: c.reason, marks: c.marks });
    }
  };
  place(earned, "earned");
  place(lost, "lost");
  spans.sort((a, b) => a.start - b.start);

  const out: Segment[] = [];
  let cursor = 0;
  for (const s of spans) {
    if (s.start > cursor) out.push({ text: text.slice(cursor, s.start), kind: "plain" });
    out.push({ text: text.slice(s.start, s.end), kind: s.kind, reason: s.reason, marks: s.marks });
    cursor = s.end;
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor), kind: "plain" });
  return out;
}

export function ResponseReview({ r, index, footer }: { r: ResultResponse; index: number; footer?: React.ReactNode }) {
  const pending = r.grade_status === "pending" && !r.is_skipped;
  const marks = r.marks_obtained;
  const full = marks != null && marks >= r.max_marks;
  const zero = marks == null || marks <= 0;
  const earned = r.llm_citation_highlights?.earned_marks ?? [];
  const lost = r.llm_citation_highlights?.lost_marks ?? [];
  const selected = new Set(r.selected_option_ids);
  const revealed = r.options?.some((o) => o.is_correct != null);

  return (
    <article className="rounded-[22px] border border-line bg-surface p-5 shadow-[var(--shadow-soft)] sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 border-ink font-mono text-sm font-bold">{index + 1}</span>
          <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-3">{TYPE_LABEL[r.question_type]}</span>
          {r.is_skipped && <Badge>Not answered</Badge>}
          {r.grade_status === "reviewed" && <Badge tone="sky"><UserPen className="h-3 w-3" /> Marked by educator</Badge>}
        </div>
        {pending ? (
          <Badge tone="pencil" dot>Awaiting grading</Badge>
        ) : marks != null ? (
          <span className={cn("rounded-full px-3 py-1 font-mono text-sm font-bold", full ? "bg-pine-50 text-pine-700" : zero ? "bg-signal-50 text-signal-700" : "bg-pencil-50 text-pencil-700")}>
            {marks} / {r.max_marks}
          </span>
        ) : (
          <span className="rounded-full bg-surface-2 px-3 py-1 font-mono text-sm font-bold text-ink-3">– / {r.max_marks}</span>
        )}
      </header>

      <h3 className="mt-4 whitespace-pre-line font-display text-xl font-medium leading-snug tracking-tight [overflow-wrap:anywhere]">{r.question_text}</h3>

      {r.options && (
        <ul className="mt-4 grid gap-2">
          {r.options.map((o, i) => {
            const picked = selected.has(o.id);
            const correct = o.is_correct === true;
            return (
              <li
                key={o.id}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-[15px]",
                  revealed && correct ? "border-pine-200 bg-pine-50" : picked && revealed ? "border-signal-100 bg-signal-50" : picked ? "border-line-2 bg-surface-2" : "border-line",
                )}
              >
                <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 font-mono text-xs font-bold", picked ? "border-ink bg-ink text-white" : "border-line-2 text-ink-3")}>
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{o.option_text}</span>
                {revealed && correct && <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-pine-700"><Check className="h-4 w-4" strokeWidth={3} /> Correct</span>}
                {revealed && picked && !correct && <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-signal-700"><X className="h-4 w-4" strokeWidth={3} /> Your pick</span>}
              </li>
            );
          })}
        </ul>
      )}

      {r.question_type === "text" && (
        <div className="mt-4">
          <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-3">Answer</p>
          {r.text_response?.trim() ? (
            <p className="whitespace-pre-line rounded-2xl bg-surface-2 p-4 text-[15px] leading-[1.9] text-ink [overflow-wrap:anywhere]">
              {highlight(r.text_response, earned, lost).map((s, i) =>
                s.kind === "plain" ? (
                  <span key={i}>{s.text}</span>
                ) : (
                  <mark
                    key={i}
                    title={`${s.reason}${s.marks ? ` (${s.kind === "earned" ? "+" : "−"}${Math.abs(s.marks)})` : ""}`}
                    className={cn("cursor-help rounded px-0.5 py-0.5 text-ink", s.kind === "earned" ? "bg-pine-200/80" : "bg-signal-100 decoration-signal-500 underline decoration-wavy underline-offset-4")}
                  >
                    {s.text}
                  </mark>
                ),
              )}
            </p>
          ) : (
            <p className="flex items-center gap-2 rounded-2xl bg-surface-2 p-4 text-sm text-ink-3"><Minus className="h-4 w-4" /> No answer written.</p>
          )}

          {pending && (
            <div className="mt-4 flex items-center gap-4 rounded-2xl border border-pencil-100 bg-pencil-50 p-4">
              <PencilLoader className="max-w-[90px]" />
              <p className="text-sm text-ink-2">Waiting to be graded. The AI examiner marks it first; if it can&apos;t, your educator does.</p>
            </div>
          )}

          {r.llm_feedback && (
            <div className="mt-4 rounded-2xl border border-pine-100 bg-pine-50/60 p-4">
              <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-pine-700"><Sparkles className="h-3.5 w-3.5" /> Examiner feedback</p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{r.llm_feedback}</p>
              {(earned.length > 0 || lost.length > 0) && (
                <ul className="mt-3 grid gap-1.5">
                  {earned.map((c, i) => (
                    <li key={`e${i}`} className="flex gap-2 text-sm text-ink-2"><span className="mt-0.5 font-mono text-xs font-bold text-pine-700">+{c.marks}</span><span className="[overflow-wrap:anywhere]">{c.reason}</span></li>
                  ))}
                  {lost.map((c, i) => (
                    <li key={`l${i}`} className="flex gap-2 text-sm text-ink-2"><span className="mt-0.5 font-mono text-xs font-bold text-signal-700">−{Math.abs(c.marks)}</span><span className="[overflow-wrap:anywhere]">{c.reason}</span></li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {r.manual_override_reason && (
            <p className="mt-3 flex gap-2 rounded-2xl bg-sky-50 p-4 text-sm text-ink-2"><UserPen className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" /> <span><b className="text-ink">Educator note:</b> {r.manual_override_reason}</span></p>
          )}
        </div>
      )}

      {r.explanation && (
        <p className="mt-4 flex gap-2 rounded-2xl bg-surface-2 p-4 text-sm leading-relaxed text-ink-2">
          <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" /> <span><b className="text-ink">Why:</b> {r.explanation}</span>
        </p>
      )}
      {footer}
    </article>
  );
}
