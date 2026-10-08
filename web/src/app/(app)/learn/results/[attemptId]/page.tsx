"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock, EyeOff, RotateCcw, ShieldAlert, ShieldCheck, Target } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CountUp, TrustRing } from "@/components/bits";
import { PencilLoader } from "@/components/brand/loaders";
import { ResponseReview } from "@/components/exam/review";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Kicker, Ring } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { AttemptResult } from "@/lib/types";
import { cn, formatDate, formatDuration } from "@/lib/utils";

export default function ResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const result = useQuery({
    queryKey: ["result", attemptId],
    queryFn: () => api.get<AttemptResult>(`/learner/attempts/${attemptId}/result`),
    // Poll while the AI examiner is still marking written answers
    refetchInterval: (q) => (q.state.data?.grading_pending ? 4000 : false),
  });

  return (
    <Page width="max-w-4xl">
      <Link href="/learn/results" className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Results
      </Link>
      <QueryView query={result} label="Fetching your scorecard">
        {(r) => {
          const pct = r.percentage ?? 0;
          const verdict = r.is_passed === true ? "pass" : r.is_passed === false ? "fail" : "none";
          return (
            <>
              <section className="relative overflow-hidden rounded-[28px] border border-line bg-surface p-6 shadow-[var(--shadow-lift)] sm:p-9">
                <div className="dot-grid absolute inset-0 opacity-50" />
                <div className="timing-track absolute inset-y-8 right-4 hidden w-1.5 opacity-70 sm:block" />
                <div className="relative grid items-center gap-8 md:grid-cols-[auto_1fr]">
                  {r.results_released ? (
                    <Ring value={pct} size={190} stroke={15} color={verdict === "fail" ? "var(--signal-500)" : "var(--pine-500)"}>
                      <div className="text-center">
                        <p className="font-display text-[54px] font-semibold leading-none tracking-tight">
                          <CountUp to={pct} />
                          <span className="text-2xl text-ink-3">%</span>
                        </p>
                        <p className="mt-1 font-mono text-xs text-ink-3">{r.total_marks_obtained ?? 0} / {r.total_marks ?? 0}</p>
                      </div>
                    </Ring>
                  ) : (
                    <div className="grid h-[190px] w-[190px] place-items-center rounded-full border-2 border-dashed border-line-2 text-center">
                      <div><EyeOff className="mx-auto h-7 w-7 text-ink-3" /><p className="mt-2 px-6 text-xs text-ink-3">Scores are released by your educator</p></div>
                    </div>
                  )}
                  <div className="min-w-0">
                    <Kicker>Scorecard · attempt {r.attempt_number}</Kicker>
                    <h1 className="mt-2 font-display text-4xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">{r.exam_title}</h1>
                    <p className="mt-1 text-sm text-ink-3">Submitted {formatDate(r.submitted_at)}{r.status === "timed_out" ? " · time ran out" : ""}</p>

                    {r.results_released && verdict !== "none" && (
                      <motion.div
                        initial={{ scale: 2.2, opacity: 0, rotate: -18 }}
                        animate={{ scale: 1, opacity: 1, rotate: -6 }}
                        transition={{ delay: 0.9, type: "spring", stiffness: 260, damping: 15 }}
                        className={cn(
                          "mt-5 inline-block rounded-xl border-[3px] px-4 py-1.5 font-mono text-lg font-bold uppercase tracking-[0.2em]",
                          verdict === "pass" ? "border-pine-600 text-pine-600" : "border-signal-500 text-signal-500",
                        )}
                      >
                        {verdict === "pass" ? "Passed" : "Not passed"}
                      </motion.div>
                    )}

                    <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
                      <div className="flex items-center gap-2.5">
                        <Clock className="h-5 w-5 text-ink-3" />
                        <div><dt className="text-xs text-ink-3">Time taken</dt><dd className="font-mono text-sm font-semibold">{formatDuration(r.time_taken_seconds)}</dd></div>
                      </div>
                      {r.passing_marks != null && (
                        <div className="flex items-center gap-2.5">
                          <Target className="h-5 w-5 text-ink-3" />
                          <div><dt className="text-xs text-ink-3">Pass mark</dt><dd className="font-mono text-sm font-semibold">{r.passing_marks} / {r.total_marks}</dd></div>
                        </div>
                      )}
                      {r.is_proctored && (
                        <div className="flex items-center gap-2.5">
                          <TrustRing score={r.final_trust_score} size={40} stroke={4} />
                          <div><dt className="text-xs text-ink-3">Trust score</dt><dd className="text-sm font-semibold">{r.is_flagged ? "Flagged for review" : "No concerns"}</dd></div>
                        </div>
                      )}
                    </dl>
                  </div>
                </div>
              </section>

              {r.grading_pending && (
                <div className="mt-5 flex flex-wrap items-center gap-5 rounded-[22px] border border-pencil-300 bg-pencil-50 p-5">
                  <PencilLoader className="max-w-[120px]" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">Written answers are being graded</p>
                    <p className="text-sm text-ink-2">Your score so far counts objective questions only. This page updates on its own once the AI examiner or your educator has marked them.</p>
                  </div>
                </div>
              )}

              {r.is_proctored && r.is_flagged && (
                <div className="mt-5 flex items-start gap-3 rounded-[22px] border border-signal-100 bg-signal-50 p-5">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-signal-500" />
                  <div>
                    <p className="font-semibold text-ink">This attempt was flagged for review</p>
                    <p className="text-sm text-ink-2">A flag is not a penalty. Your educator will look at the recorded alerts and snapshots before deciding anything.</p>
                  </div>
                </div>
              )}
              {r.is_proctored && !r.is_flagged && (
                <p className="mt-5 flex items-center gap-2 text-sm text-ink-2"><ShieldCheck className="h-4 w-4 text-pine-600" /> Proctoring found nothing that needs review.</p>
              )}

              {r.responses && r.responses.length > 0 && (
                <section className="mt-9">
                  <h2 className="mb-4 font-display text-2xl font-semibold tracking-tight">{r.results_released ? "Question by question" : "Your answers"}</h2>
                  <div className="grid gap-4">
                    {r.responses.map((resp, i) => <ResponseReview key={resp.question_id} r={resp} index={i} />)}
                  </div>
                </section>
              )}

              <div className="mt-8 flex flex-wrap gap-3">
                <Button href="/learn/exams" variant="outline" icon={<RotateCcw className="h-4 w-4" />}>Back to exams</Button>
                <Button href="/learn" variant="ghost">Go to overview</Button>
              </div>
            </>
          );
        }}
      </QueryView>
    </Page>
  );
}
