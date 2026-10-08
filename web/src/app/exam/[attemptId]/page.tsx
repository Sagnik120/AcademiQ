"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, ArrowRight, Bookmark, Check, CircleAlert, CloudOff, Maximize, Send, ShieldCheck, TriangleAlert, VideoOff,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { TrustRing, TYPE_LABEL } from "@/components/bits";
import { PageLoading } from "@/components/brand/loaders";
import { Mark } from "@/components/brand/logo";
import { useProctor } from "@/components/exam/use-proctor";
import { useRequireAuth } from "@/components/layout/app-shell";
import { LoadError } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Modal, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { AttemptQuestion, AttemptResult, AttemptState } from "@/lib/types";
import { ALERT_LABEL, clock, cn, EASE } from "@/lib/utils";

type Answer = { selected: string[]; text: string };
type SaveState = "saved" | "saving" | "error";

function isAnswered(a: Answer | undefined) {
  return !!a && (a.selected.length > 0 || a.text.trim().length > 0);
}

function ExamRoom({ state }: { state: AttemptState }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const attemptId = state.attempt_id;
  const questions = state.questions;

  const [answers, setAnswers] = useState<Record<string, Answer>>(() => {
    const init: Record<string, Answer> = {};
    for (const r of state.saved_responses) init[r.question_id] = { selected: r.selected_option_ids, text: r.text_response ?? "" };
    return init;
  });
  const [index, setIndex] = useState(0);
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [save, setSave] = useState<SaveState>("saved");
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // The deadline is fixed when the paper loads, so the clock can't drift with re-renders
  const [deadline] = useState(() => Date.now() + state.remaining_seconds * 1000);
  const [left, setLeft] = useState(state.remaining_seconds);
  const submitted = useRef(false);
  const pending = useRef(new Map<string, Answer>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const retry = useRef<(questionId: string) => void>(() => {});

  const { attach, camReady, camError, startCamera, trust, alerts, flagged, faceCount, lastEvent, fullscreen, shutdown } = useProctor(attemptId, state.is_proctored);

  const flush = useCallback(
    async (questionId: string) => {
      const answer = pending.current.get(questionId);
      if (!answer) return;
      pending.current.delete(questionId);
      setSave("saving");
      try {
        await api.post(`/learner/attempts/${attemptId}/respond`, {
          question_id: questionId,
          selected_option_ids: answer.selected.length ? answer.selected : null,
          text_response: answer.text || null,
          is_skipped: !isAnswered(answer),
        });
        if (pending.current.size === 0) setSave("saved");
      } catch {
        // Keep the newest answer queued and retry, so nothing typed is ever lost
        if (!pending.current.has(questionId)) pending.current.set(questionId, answer);
        setSave("error");
        if (!submitted.current) timers.current.set(questionId, setTimeout(() => retry.current(questionId), 4000));
      }
    },
    [attemptId],
  );
  useEffect(() => {
    retry.current = flush;
  }, [flush]);

  const update = useCallback(
    (questionId: string, next: Answer, debounce: number) => {
      setAnswers((a) => ({ ...a, [questionId]: next }));
      pending.current.set(questionId, next);
      setSave("saving");
      clearTimeout(timers.current.get(questionId));
      timers.current.set(questionId, setTimeout(() => flush(questionId), debounce));
    },
    [flush],
  );

  const submit = useCallback(
    async (auto = false) => {
      if (submitted.current) return;
      submitted.current = true;
      setSubmitting(true);
      for (const t of timers.current.values()) clearTimeout(t);
      await Promise.all([...pending.current.keys()].map((id) => flush(id)));
      try {
        await api.post<AttemptResult>(`/learner/attempts/${attemptId}/submit`);
      } catch (err) {
        // "Already submitted" means the server closed it at the deadline: still a success for the candidate
        if (!(err instanceof Error && /already submitted/i.test(err.message))) {
          submitted.current = false;
          setSubmitting(false);
          toast.error(err instanceof Error ? err.message : "Could not submit. Try again.");
          return;
        }
      }
      shutdown();
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      for (const key of ["learner-exams", "learner-attempts"]) queryClient.invalidateQueries({ queryKey: [key] });
      toast.success(auto ? "Time's up. Your answers were submitted." : "Exam submitted.");
      router.replace(`/learn/results/${attemptId}`);
    },
    [attemptId, flush, queryClient, router, shutdown],
  );

  useEffect(() => {
    const tick = setInterval(() => {
      const remaining = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining <= 0) submit(true);
    }, 500);
    return () => clearInterval(tick);
  }, [submit, deadline]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!submitted.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  // Alerts surface as a toast so the candidate knows what was noticed and can correct it
  useEffect(() => {
    if (!lastEvent) return;
    toast.warning(ALERT_LABEL[lastEvent.type] ?? "Unusual activity noticed", {
      description: "This was recorded and lowers your trust score.",
      id: `alert-${lastEvent.id}`,
    });
  }, [lastEvent]);

  const q: AttemptQuestion = questions[index];
  const answer = answers[q.id] ?? { selected: [], text: "" };
  const answeredCount = useMemo(() => questions.filter((x) => isAnswered(answers[x.id])).length, [questions, answers]);
  const low = left <= 60;
  const cameraDown = state.is_proctored && !camReady && !!camError;

  const choose = (optionId: string) => {
    const selected =
      q.question_type === "mcq"
        ? answer.selected[0] === optionId ? [] : [optionId]
        : answer.selected.includes(optionId) ? answer.selected.filter((x) => x !== optionId) : [...answer.selected, optionId];
    update(q.id, { ...answer, selected }, 250);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-bg" data-exam>
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Mark className="h-8 w-8 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-semibold leading-tight">{state.exam_title}</p>
            <p className="flex items-center gap-1.5 text-xs text-ink-3">
              {save === "saved" && <><Check className="h-3 w-3 text-pine-600" /> All answers saved</>}
              {save === "saving" && <span className="animate-blink">Saving…</span>}
              {save === "error" && <span className="flex items-center gap-1 font-semibold text-signal-700"><CloudOff className="h-3 w-3" /> Offline. Retrying, keep going.</span>}
            </p>
          </div>
          <div
            className={cn(
              "flex items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-xl font-semibold tabular-nums transition-colors",
              low ? "animate-pulse-ring-signal border-signal-500 bg-signal-50 text-signal-700" : "border-line bg-surface-2 text-ink",
            )}
            role="timer"
            aria-label={`Time left ${clock(left)}`}
          >
            {clock(left)}
          </div>
          <Button variant="ink" onClick={() => setConfirm(true)} icon={<Send className="h-4 w-4" />} className="hidden sm:inline-flex">Submit</Button>
        </div>
        <div className="h-1 bg-surface-3">
          <motion.div className="h-full bg-pine-500" animate={{ width: `${(answeredCount / questions.length) * 100}%` }} transition={{ duration: 0.4, ease: EASE }} />
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[1fr_300px]">
        {/* Question */}
        <main className="min-w-0">
          <AnimatePresence mode="wait">
            <motion.div
              key={q.id}
              initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }}
              transition={{ duration: 0.25, ease: EASE }}
              className="rounded-[26px] border border-line bg-surface p-6 shadow-[var(--shadow-soft)] sm:p-8"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink-3">
                  Question {index + 1} of {questions.length} · {TYPE_LABEL[q.question_type]}
                </p>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-pine-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-pine-700">
                    {q.marks} {q.marks === 1 ? "mark" : "marks"}
                  </span>
                  {q.negative_marks > 0 && <span className="rounded-full bg-signal-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-signal-700">−{q.negative_marks} if wrong</span>}
                </div>
              </div>
              <h2 className="mt-4 whitespace-pre-line font-display text-2xl font-medium leading-snug tracking-tight text-ink sm:text-[28px] [overflow-wrap:anywhere]">{q.question_text}</h2>

              {q.options && (
                <div className="mt-7 grid gap-3" role={q.question_type === "mcq" ? "radiogroup" : "group"}>
                  {q.question_type === "msq" && <p className="text-sm text-ink-3">Select every option that applies.</p>}
                  {q.options.map((o, i) => {
                    const on = answer.selected.includes(o.id);
                    return (
                      <button
                        key={o.id}
                        role={q.question_type === "mcq" ? "radio" : "checkbox"}
                        aria-checked={on}
                        onClick={() => choose(o.id)}
                        className={cn(
                          "group flex items-center gap-4 rounded-2xl border-2 px-4 py-3.5 text-left transition-[border-color,background-color,transform] duration-200 active:scale-[0.99]",
                          on ? "border-pine-600 bg-pine-50" : "border-line bg-surface hover:border-line-2",
                        )}
                      >
                        <span className={cn(
                          "relative grid h-9 w-9 shrink-0 place-items-center border-2 font-mono text-sm font-bold transition-colors",
                          q.question_type === "mcq" ? "rounded-full" : "rounded-lg",
                          on ? "border-ink bg-ink text-white" : "border-line-2 text-ink-3 group-hover:border-ink-3",
                        )}>
                          {String.fromCharCode(65 + i)}
                        </span>
                        <span className="min-w-0 flex-1 text-[15px] leading-relaxed text-ink [overflow-wrap:anywhere]">{o.option_text}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {q.question_type === "text" && (
                <div className="mt-6">
                  <Textarea
                    value={answer.text}
                    onChange={(e) => update(q.id, { ...answer, text: e.target.value }, 900)}
                    placeholder="Write your answer here. It saves as you type."
                    className="min-h-[260px] text-[15px]"
                    spellCheck={false}
                    aria-label="Your answer"
                  />
                  <p className="mt-2 text-right font-mono text-xs text-ink-3">{answer.text.trim() ? answer.text.trim().split(/\s+/).length : 0} words</p>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-5 flex items-center justify-between gap-3">
            <Button variant="outline" disabled={index === 0} onClick={() => setIndex((i) => i - 1)} icon={<ArrowLeft className="h-4 w-4" />}>Previous</Button>
            <Button
              variant="ghost"
              onClick={() => setMarked((m) => { const n = new Set(m); if (n.has(q.id)) n.delete(q.id); else n.add(q.id); return n; })}
              icon={<Bookmark className={cn("h-4 w-4", marked.has(q.id) && "fill-pencil-500 text-pencil-500")} />}
            >
              {marked.has(q.id) ? "Marked" : "Mark for review"}
            </Button>
            {index < questions.length - 1 ? (
              <Button onClick={() => setIndex((i) => i + 1)} iconRight={<ArrowRight className="h-4 w-4" />}>Next</Button>
            ) : (
              <Button variant="ink" onClick={() => setConfirm(true)} icon={<Send className="h-4 w-4" />}>Submit</Button>
            )}
          </div>
        </main>

        {/* Side: proctor HUD + palette */}
        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          {state.is_proctored && (
            <div className="overflow-hidden rounded-[22px] border border-line bg-surface shadow-[var(--shadow-soft)]">
              <div className="relative aspect-[4/3] bg-ink">
                <video ref={attach} muted playsInline className="h-full w-full -scale-x-100 object-cover" />
                <span className="absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full bg-ink/70 px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-white">
                  <span className="animate-blink h-1.5 w-1.5 rounded-full bg-signal-500" /> Rec
                </span>
                {camReady && faceCount !== 1 && faceCount != null && (
                  <span className="absolute inset-x-2.5 bottom-2.5 rounded-lg bg-signal-500 px-2.5 py-1.5 text-center text-xs font-semibold text-white">
                    {faceCount === 0 ? "Face not visible" : "More than one face"}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 p-4">
                <TrustRing score={trust} size={58} stroke={6} />
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-3">Trust score</p>
                  <p className="text-sm font-semibold text-ink">{flagged ? "Flagged for review" : trust >= 80 ? "Looking good" : "Stay focused"}</p>
                  <p className="text-xs text-ink-3">{alerts} {alerts === 1 ? "alert" : "alerts"} recorded</p>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-[22px] border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
            <div className="mb-3 flex items-center justify-between">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-3">Answer sheet</p>
              <p className="font-mono text-xs font-semibold text-ink">{answeredCount}/{questions.length}</p>
            </div>
            <div className="grid grid-cols-6 gap-2 lg:grid-cols-5">
              {questions.map((x, i) => {
                const done = isAnswered(answers[x.id]);
                return (
                  <button
                    key={x.id}
                    onClick={() => setIndex(i)}
                    aria-label={`Question ${i + 1}${done ? ", answered" : ""}${marked.has(x.id) ? ", marked for review" : ""}`}
                    aria-current={i === index}
                    className={cn(
                      "relative grid aspect-square place-items-center rounded-full border-2 font-mono text-xs font-bold transition-colors",
                      done ? "border-ink bg-ink text-white" : "border-line-2 text-ink-3 hover:border-ink-3",
                      i === index && "ring-2 ring-pine-500 ring-offset-2 ring-offset-surface",
                    )}
                  >
                    {i + 1}
                    {marked.has(x.id) && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-pencil-500 ring-2 ring-surface" />}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-3">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-ink" /> Answered</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2 border-line-2" /> Blank</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-pencil-500" /> Review</span>
            </div>
          </div>
        </aside>
      </div>

      {/* Blocking overlays for proctored exams */}
      <AnimatePresence>
        {state.is_proctored && !submitting && (cameraDown || !fullscreen) && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] grid place-items-center bg-pine-900/95 p-6 text-center text-white backdrop-blur">
            <motion.div initial={{ scale: 0.92 }} animate={{ scale: 1 }} exit={{ scale: 0.94 }} className="max-w-md">
              {cameraDown ? (
                <>
                  <VideoOff className="mx-auto h-11 w-11 text-pencil-300" />
                  <h2 className="mt-5 font-display text-3xl font-semibold">Camera is off</h2>
                  <p className="mt-2 text-pine-200">{camError} The timer is still running.</p>
                  <Button variant="pencil" size="lg" className="mt-7" onClick={() => startCamera()}>Turn camera on</Button>
                </>
              ) : (
                <>
                  <Maximize className="mx-auto h-11 w-11 text-pencil-300" />
                  <h2 className="mt-5 font-display text-3xl font-semibold">Return to fullscreen</h2>
                  <p className="mt-2 text-pine-200">This exam must stay in fullscreen. Leaving it was recorded. The timer is still running.</p>
                  <Button variant="pencil" size="lg" className="mt-7" onClick={() => document.documentElement.requestFullscreen?.().catch(() => toast.error("Fullscreen was blocked by the browser."))}>
                    Back to the exam
                  </Button>
                </>
              )}
              <p className="mt-6 font-mono text-2xl font-semibold tabular-nums text-white">{clock(left)}</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Modal open={confirm} onClose={() => !submitting && setConfirm(false)} title="Submit your exam?" dismissable={!submitting} size="sm">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            { k: "Answered", v: answeredCount, tone: "text-pine-700" },
            { k: "Blank", v: questions.length - answeredCount, tone: questions.length - answeredCount ? "text-signal-700" : "text-ink" },
            { k: "For review", v: marked.size, tone: "text-pencil-700" },
          ].map((s) => (
            <div key={s.k} className="rounded-2xl bg-surface-2 py-3">
              <p className={cn("font-display text-3xl font-semibold", s.tone)}>{s.v}</p>
              <p className="text-xs text-ink-3">{s.k}</p>
            </div>
          ))}
        </div>
        {questions.length - answeredCount > 0 && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-pencil-50 p-3 text-sm text-ink-2">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-pencil-700" />
            {questions.length - answeredCount} {questions.length - answeredCount === 1 ? "question is" : "questions are"} still blank. Blank answers score zero.
          </p>
        )}
        <p className="mt-4 text-sm text-ink-2">You can&apos;t change answers after submitting. {clock(left)} remains.</p>
        <div className="mt-5 flex gap-2">
          <Button variant="outline" className="flex-1" disabled={submitting} onClick={() => setConfirm(false)}>Keep working</Button>
          <Button variant="ink" className="flex-1" loading={submitting} onClick={() => submit(false)}>{submitting ? "Submitting" : "Submit now"}</Button>
        </div>
      </Modal>

      {state.is_proctored && (
        <p className="pb-4 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">
          <ShieldCheck className="mr-1 inline h-3 w-3" /> Proctored session · frames are analysed, not stored, unless an alert fires
        </p>
      )}
    </div>
  );
}

export default function ExamPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { ready } = useRequireAuth(["learner"]);
  const router = useRouter();
  // Loaded once: refetching mid-exam would reset the candidate's in-memory answers
  const query = useQuery({
    queryKey: ["attempt", attemptId],
    queryFn: () => api.get<AttemptState>(`/learner/attempts/${attemptId}`),
    enabled: ready,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnReconnect: false,
  });

  const finished = query.data && query.data.status !== "in_progress";
  useEffect(() => {
    if (finished) router.replace(`/learn/results/${attemptId}`);
  }, [finished, router, attemptId]);

  if (query.error) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20">
        <LoadError error={query.error} retry={query.refetch} />
        <Button href="/learn/exams" variant="outline" className="mt-4" icon={<CircleAlert className="h-4 w-4" />}>Back to exams</Button>
      </div>
    );
  }
  if (!ready || !query.data || finished) return <PageLoading label="Opening your paper" />;
  if (query.data.questions.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20">
        <LoadError error={new Error("This exam has no questions. Tell your educator.")} />
      </div>
    );
  }
  return <ExamRoom state={query.data} />;
}
