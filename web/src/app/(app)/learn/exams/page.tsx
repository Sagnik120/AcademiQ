"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarClock, ClipboardCheck, Clock, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader, Tabs } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { LearnerExam } from "@/lib/types";
import { formatDate } from "@/lib/utils";

function availability(e: LearnerExam) {
  if (e.in_progress_attempt_id) return "resume" as const;
  if (e.status !== "active" || e.window === "closed") return "closed" as const;
  if (e.window === "upcoming") return "upcoming" as const;
  if (e.attempts_left <= 0) return "used" as const;
  return "open" as const;
}

export default function LearnerExams() {
  const [tab, setTab] = useState<"open" | "done">("open");
  const exams = useQuery({ queryKey: ["learner-exams"], queryFn: () => api.get<LearnerExam[]>("/learner/exams") });

  return (
    <Page>
      <PageHeader kicker="Exams" title="Your exam hall" sub="Exams from the courses you're enrolled in. Proctored exams start with a camera and identity check." />
      <QueryView query={exams} loader="cards">
        {(all) => {
          const open = all.filter((e) => ["open", "resume", "upcoming"].includes(availability(e)));
          const done = all.filter((e) => ["closed", "used"].includes(availability(e)));
          const list = tab === "open" ? open : done;
          return (
            <>
              <Tabs className="mb-6" value={tab} onChange={setTab} items={[{ value: "open", label: "Available", badge: open.length }, { value: "done", label: "Finished", badge: done.length }]} />
              {list.length === 0 ? (
                <EmptyState
                  icon={<ClipboardCheck className="h-5 w-5" />}
                  title={tab === "open" ? "No exams to take right now" : "Nothing finished yet"}
                  body={tab === "open" ? "Exams appear here once an educator publishes them in a course you've joined." : "Exams you've used all attempts on, or that have closed, are listed here."}
                  action={tab === "open" ? <Button href="/learn/courses" variant="outline">Browse courses</Button> : undefined}
                />
              ) : (
                <div className="grid gap-5 md:grid-cols-2">
                  {list.map((e) => {
                    const state = availability(e);
                    return (
                      <Card key={e.id} lift className="relative flex flex-col overflow-hidden p-6">
                        <div className="timing-track absolute inset-y-5 left-0 w-1 rounded-r opacity-70" />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge>{e.exam_type === "quiz" ? "Quiz" : "Test"}</Badge>
                          {e.is_proctored && <Badge tone="pine"><ShieldCheck className="h-3 w-3" /> Proctored</Badge>}
                          {state === "resume" && <Badge tone="pencil" dot>In progress</Badge>}
                          {state === "upcoming" && <Badge tone="sky" dot>Opens soon</Badge>}
                          {state === "closed" && <Badge dot>Closed</Badge>}
                        </div>
                        <h2 className="mt-3 font-display text-2xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">{e.title}</h2>
                        <p className="mt-0.5 text-sm text-ink-3">{e.course_title}</p>

                        <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
                          {[
                            { k: "Time", v: `${e.duration_minutes}m` },
                            { k: "Questions", v: e.question_count },
                            { k: "Marks", v: e.total_marks ?? "–" },
                          ].map((s) => (
                            <div key={s.k} className="rounded-xl bg-surface-2 py-2">
                              <dd className="font-mono text-base font-semibold text-ink">{s.v}</dd>
                              <dt className="text-[11px] text-ink-3">{s.k}</dt>
                            </div>
                          ))}
                        </dl>

                        <div className="mt-4 flex-1 space-y-1 text-[13px] text-ink-2">
                          <p className="flex items-center gap-2"><RotateCcw className="h-3.5 w-3.5 text-ink-3" /> {e.attempts_used} of {e.max_attempts} attempts used</p>
                          {e.best_percentage != null && <p className="flex items-center gap-2"><Clock className="h-3.5 w-3.5 text-ink-3" /> Best score {Math.round(e.best_percentage)}%</p>}
                          {e.scheduled_start && state === "upcoming" && <p className="flex items-center gap-2"><CalendarClock className="h-3.5 w-3.5 text-ink-3" /> Opens {formatDate(e.scheduled_start)}</p>}
                          {e.scheduled_end && state !== "upcoming" && <p className="flex items-center gap-2"><CalendarClock className="h-3.5 w-3.5 text-ink-3" /> Closes {formatDate(e.scheduled_end)}</p>}
                        </div>

                        <div className="mt-5 flex gap-2">
                          {state === "resume" && <Button href={`/exam/${e.in_progress_attempt_id}`} variant="pencil" className="flex-1" icon={<Play className="h-4 w-4" />}>Resume</Button>}
                          {state === "open" && <Button href={`/learn/exams/${e.id}`} className="flex-1" icon={<Play className="h-4 w-4" />}>{e.attempts_used ? "Retake" : "Start check-in"}</Button>}
                          {state === "upcoming" && <Button disabled variant="outline" className="flex-1">Not open yet</Button>}
                          {e.last_attempt_id && <Button href={`/learn/results/${e.last_attempt_id}`} variant="outline" className={state === "used" || state === "closed" ? "flex-1" : ""}>Last result</Button>}
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </>
          );
        }}
      </QueryView>
    </Page>
  );
}
