"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, Clock, Lock, Plus, Rocket, ShieldCheck, Square, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/avatar";
import { StatusBadge, TrustBadge, TYPE_LABEL } from "@/components/bits";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Difficulty } from "@/components/question-card";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, Kicker, Modal, Switch, Tabs } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { EducatorAttempt, Exam, ExamQuestion, Question } from "@/lib/types";
import { cn, formatDuration, timeAgo } from "@/lib/utils";

const IDENTITY: Record<string, { label: string; tone: "pine" | "signal" | "pencil" | "neutral" }> = {
  verified: { label: "ID verified", tone: "pine" },
  enrolled: { label: "ID first enrolled", tone: "pencil" },
  mismatch: { label: "ID mismatch", tone: "signal" },
  unavailable: { label: "ID unchecked", tone: "neutral" },
};

export default function ExamDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"paper" | "attempts" | "settings">("paper");
  const [picker, setPicker] = useState(false);

  const exam = useQuery({ queryKey: ["exam", id], queryFn: () => api.get<Exam>(`/educator/exams/${id}`) });
  const paper = useQuery({ queryKey: ["exam-questions", id], queryFn: () => api.get<ExamQuestion[]>(`/educator/exams/${id}/questions`) });
  const bank = useQuery({ queryKey: ["questions"], queryFn: () => api.get<Question[]>("/educator/questions/"), enabled: picker });
  const attempts = useQuery({
    queryKey: ["exam-attempts", id],
    queryFn: () => api.get<{ attempts: EducatorAttempt[] }>(`/educator/exams/${id}/attempts`),
    enabled: tab === "attempts",
    refetchInterval: tab === "attempts" ? 10_000 : false,
  });

  const refresh = () => {
    for (const key of ["exam", "exam-questions", "my-exams"]) queryClient.invalidateQueries({ queryKey: [key] });
  };
  const fail = (e: Error) => toast.error(e.message);

  const add = useMutation({ mutationFn: (questionId: string) => api.post(`/educator/exams/${id}/questions`, { question_id: questionId, order_index: paper.data?.length ?? 0 }), onSuccess: refresh, onError: fail });
  const removeQ = useMutation({ mutationFn: (questionId: string) => api.delete(`/educator/exams/${id}/questions/${questionId}`), onSuccess: refresh, onError: fail });
  const publish = useMutation({ mutationFn: () => api.post(`/educator/exams/${id}/publish`), onSuccess: () => { refresh(); toast.success("Exam is live for enrolled learners."); }, onError: fail });
  const close = useMutation({ mutationFn: () => api.post(`/educator/exams/${id}/close`), onSuccess: () => { refresh(); toast.success("Exam closed. No new attempts."); }, onError: fail });
  const patch = useMutation({ mutationFn: (body: Partial<Exam>) => api.patch(`/educator/exams/${id}`, body), onSuccess: refresh, onError: fail });
  const remove = useMutation({ mutationFn: () => api.delete(`/educator/exams/${id}`), onSuccess: () => { refresh(); router.replace("/teach/exams"); }, onError: fail });

  return (
    <Page>
      <Link href="/teach/exams" className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Exams
      </Link>
      <QueryView query={exam}>
        {(e) => {
          const questions = paper.data ?? [];
          const total = questions.reduce((s, q) => s + (q.marks_override ?? q.marks ?? 0), 0);
          const locked = e.attempt_count > 0;
          const inPaper = new Set(questions.map((q) => q.question_id));
          return (
            <>
              <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><Kicker>{e.course_title}</Kicker><StatusBadge status={e.status} />{e.is_proctored && <Badge tone="pine"><ShieldCheck className="h-3 w-3" /> Proctored</Badge>}</div>
                  <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl [overflow-wrap:anywhere]">{e.title}</h1>
                  <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-2">
                    <span className="flex items-center gap-1.5"><Clock className="h-4 w-4 text-ink-3" /> {e.duration_minutes} min</span>
                    <span>{questions.length} questions · {total} marks</span>
                    {e.passing_marks != null && <span>Pass at {e.passing_marks}</span>}
                    <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-ink-3" /> {e.attempt_count} attempts</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {e.status === "draft" && <Button onClick={() => publish.mutate()} loading={publish.isPending} disabled={questions.length === 0} icon={<Rocket className="h-4 w-4" />}>Publish</Button>}
                  {e.status === "active" && <Button variant="outline" onClick={() => window.confirm("Close this exam? Learners won't be able to start new attempts.") && close.mutate()} loading={close.isPending} icon={<Square className="h-4 w-4" />}>Close exam</Button>}
                  {e.status === "completed" && <Button onClick={() => publish.mutate()} loading={publish.isPending} icon={<Rocket className="h-4 w-4" />}>Reopen</Button>}
                </div>
              </div>

              <Tabs className="mb-6" value={tab} onChange={setTab} items={[{ value: "paper", label: "Question paper", badge: questions.length }, { value: "attempts", label: "Attempts", badge: e.attempt_count }, { value: "settings", label: "Settings" }]} />

              {tab === "paper" && (
                <>
                  {locked && (
                    <p className="mb-4 flex items-center gap-2 rounded-2xl border border-pencil-100 bg-pencil-50 px-4 py-3 text-sm text-ink-2"><Lock className="h-4 w-4 shrink-0 text-pencil-700" /> Learners have attempted this exam, so the paper is locked to keep scores comparable.</p>
                  )}
                  <QueryView query={paper} loader="rows">
                    {(list) =>
                      list.length === 0 ? (
                        <EmptyState title="This paper has no questions yet" body="Add questions from your bank. You need at least one to publish." action={<Button onClick={() => setPicker(true)} icon={<Plus className="h-4 w-4" />}>Add questions</Button>} />
                      ) : (
                        <div className="grid gap-2.5">
                          {list.map((q, i) => (
                            <div key={q.id} className="flex items-start gap-4 rounded-2xl border border-line bg-surface px-4 py-3.5">
                              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-ink font-mono text-xs font-bold">{i + 1}</span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[15px] font-medium leading-relaxed [overflow-wrap:anywhere]">{q.question_text}</p>
                                <p className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-ink-3">
                                  <span>{q.question_type ? TYPE_LABEL[q.question_type] : ""}</span>
                                  <span className="font-mono font-semibold text-ink-2">{q.marks_override ?? q.marks} marks</span>
                                  <Difficulty level={q.difficulty_level} />
                                </p>
                              </div>
                              {!locked && (
                                <button aria-label="Remove from paper" onClick={() => removeQ.mutate(q.question_id)} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-signal-50 hover:text-signal-700"><Trash2 className="h-4 w-4" /></button>
                              )}
                            </div>
                          ))}
                          {!locked && <Button variant="outline" className="mt-2 w-fit" onClick={() => setPicker(true)} icon={<Plus className="h-4 w-4" />}>Add questions</Button>}
                        </div>
                      )
                    }
                  </QueryView>
                </>
              )}

              {tab === "attempts" && (
                <QueryView query={attempts} loader="rows">
                  {({ attempts: list }) =>
                    list.length === 0 ? (
                      <EmptyState icon={<Users className="h-5 w-5" />} title="No attempts yet" body={e.status === "draft" ? "Publish the exam so learners can take it." : "Attempts show up here as learners start the exam."} />
                    ) : (
                      <div className="grid gap-2.5">
                        {list.map((a) => {
                          const idInfo = a.identity_status ? IDENTITY[a.identity_status] : null;
                          return (
                            <Link
                              key={a.attempt_id} href={`/teach/exams/${id}/attempts/${a.attempt_id}`}
                              className={cn("group flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border bg-surface px-4 py-3 transition-colors hover:border-line-2", a.is_flagged ? "border-signal-100" : "border-line")}
                            >
                              <Avatar url={a.learner_avatar_url} name={a.learner_name} size={40} />
                              <div className="min-w-0 flex-1 basis-44">
                                <p className="truncate font-semibold">{a.learner_name}</p>
                                <p className="truncate text-xs text-ink-3">Attempt {a.attempt_number} · {timeAgo(a.started_at)} · {formatDuration(a.time_taken_seconds)}</p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {a.is_flagged && <Badge tone="signal" dot>Flagged</Badge>}
                                {idInfo && <Badge tone={idInfo.tone}>{idInfo.label}</Badge>}
                                {a.pending_grading > 0 && <Badge tone="pencil">{a.pending_grading} to grade</Badge>}
                                {a.alert_count > 0 && <Badge>{a.alert_count} alerts</Badge>}
                                {e.is_proctored && <TrustBadge score={a.final_trust_score} />}
                              </div>
                              {a.status === "in_progress" ? <StatusBadge status="in_progress" /> : <span className="w-12 text-right font-mono text-sm font-semibold">{a.percentage != null ? `${Math.round(a.percentage)}%` : "–"}</span>}
                              <ChevronRight className="h-4 w-4 text-ink-3 transition-transform group-hover:translate-x-1" />
                            </Link>
                          );
                        })}
                      </div>
                    )
                  }
                </QueryView>
              )}

              {tab === "settings" && (
                <div className="max-w-2xl space-y-2.5">
                  <Switch checked={e.is_proctored} disabled={locked} onChange={(v) => patch.mutate({ is_proctored: v })} label="AI proctoring" description="Face check-in before the exam, camera monitoring and fullscreen lock during it." />
                  <Switch checked={e.show_result_immediately} onChange={(v) => patch.mutate({ show_result_immediately: v })} label="Show results to learners" description="Turn off to hold scores back until you're ready to release them." />
                  <Switch checked={e.shuffle_questions} disabled={locked} onChange={(v) => patch.mutate({ shuffle_questions: v })} label="Shuffle question order" description="Each learner gets the questions in a different order." />
                  <Switch checked={e.shuffle_options} disabled={locked} onChange={(v) => patch.mutate({ shuffle_options: v })} label="Shuffle options" />
                  <Card className="mt-6 border-signal-100 p-5">
                    <p className="font-semibold">Delete this exam</p>
                    <p className="mt-0.5 text-sm text-ink-2">Learners lose access to it. Recorded attempts are kept.</p>
                    <Button variant="danger" size="sm" className="mt-3" loading={remove.isPending} onClick={() => window.confirm("Delete this exam?") && remove.mutate()} icon={<Trash2 className="h-3.5 w-3.5" />}>Delete exam</Button>
                  </Card>
                </div>
              )}

              <Modal open={picker} onClose={() => setPicker(false)} title="Add from your question bank" size="lg">
                <QueryView query={bank} loader="pencil">
                  {(all) => {
                    const available = all.filter((q) => !inPaper.has(q.id));
                    return available.length === 0 ? (
                      <div className="py-6 text-center">
                        <p className="text-ink-2">{all.length ? "Every question in your bank is already on this paper." : "Your question bank is empty."}</p>
                        <div className="mt-4 flex justify-center gap-2"><Button href="/teach/questions" variant="outline">Write a question</Button><Button href="/teach/generate">Generate with AI</Button></div>
                      </div>
                    ) : (
                      <div className="grid max-h-[60dvh] gap-2 overflow-y-auto pr-1">
                        {available.map((q) => (
                          <div key={q.id} className="flex items-start gap-3 rounded-2xl border border-line px-4 py-3">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium leading-relaxed [overflow-wrap:anywhere]">{q.question_text}</p>
                              <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-ink-3"><span>{TYPE_LABEL[q.question_type]}</span><span className="font-mono font-semibold text-ink-2">{q.marks} marks</span><Difficulty level={q.difficulty_level} /></p>
                            </div>
                            <Button size="sm" variant="soft" loading={add.isPending && add.variables === q.id} onClick={() => add.mutate(q.id)} icon={<Plus className="h-3.5 w-3.5" />}>Add</Button>
                          </div>
                        ))}
                      </div>
                    );
                  }}
                </QueryView>
              </Modal>
            </>
          );
        }}
      </QueryView>
    </Page>
  );
}
