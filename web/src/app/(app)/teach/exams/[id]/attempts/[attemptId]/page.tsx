"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BadgeCheck, Flag, FlagOff, ImageOff, PenLine, RotateCcw, ScanFace, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/avatar";
import { StatusBadge, TrustRing } from "@/components/bits";
import { ResponseReview } from "@/components/exam/review";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Badge, Card, Input, Kicker, Label, Modal, Tabs, Textarea, type Tone } from "@/components/ui/primitives";
import { api, assetUrl } from "@/lib/api";
import type { AttemptReview, ResultResponse } from "@/lib/types";
import { ALERT_LABEL, clock, cn, formatDate, formatDuration } from "@/lib/utils";

const SEVERITY: Record<string, Tone> = { low: "neutral", medium: "pencil", high: "signal", critical: "signal" };

const IDENTITY_COPY: Record<string, { title: string; body: string; tone: "pine" | "signal" | "pencil" }> = {
  verified: { title: "Identity verified", body: "The check-in photo matched the Face ID on file.", tone: "pine" },
  mismatch: { title: "Identity did not match", body: "The check-in photo did not match the Face ID on file. Compare the two photos yourself.", tone: "signal" },
  enrolled: { title: "First check-in", body: "No Face ID existed, so this check-in photo was enrolled. Confirm it shows the right person.", tone: "pencil" },
  unavailable: { title: "Not checked automatically", body: "Face matching was offline. The photo was stored for you to check by eye.", tone: "pencil" },
};

function Photo({ url, label }: { url: string | null | undefined; label: string }) {
  const src = assetUrl(url);
  return (
    <figure className="min-w-0 flex-1">
      <div className="aspect-square overflow-hidden rounded-2xl bg-surface-2 ring-1 ring-ink/10">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={label} className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full place-items-center text-ink-3"><ImageOff className="h-6 w-6" /></div>
        )}
      </div>
      <figcaption className="mt-1.5 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-ink-3">{label}</figcaption>
    </figure>
  );
}

export default function AttemptReviewPage() {
  const { id, attemptId } = useParams<{ id: string; attemptId: string }>();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"integrity" | "answers">("integrity");
  const [shot, setShot] = useState<string | null>(null);
  const [grading, setGrading] = useState<ResultResponse | null>(null);
  const [marks, setMarks] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState<string | null>(null);

  const review = useQuery({ queryKey: ["attempt-review", attemptId], queryFn: () => api.get<AttemptReview>(`/educator/attempts/${attemptId}`) });
  const refresh = () => {
    for (const key of ["attempt-review", "exam-attempts", "educator-overview"]) queryClient.invalidateQueries({ queryKey: [key] });
  };
  const fail = (e: Error) => toast.error(e.message);

  const override = useMutation({
    mutationFn: () => api.post(`/educator/attempts/${attemptId}/responses/${grading!.question_id}/override`, { marks: Number(marks), reason: reason.trim() || null }),
    onSuccess: () => { setGrading(null); refresh(); toast.success("Marks saved. The learner's total was updated."); },
    onError: fail,
  });
  const flag = useMutation({
    mutationFn: (body: { is_flagged: boolean; notes: string | null }) => api.post(`/educator/attempts/${attemptId}/flag`, body),
    onSuccess: () => { refresh(); toast.success("Review saved"); },
    onError: fail,
  });
  const regrade = useMutation({
    mutationFn: () => api.post(`/educator/attempts/${attemptId}/regrade`),
    onSuccess: () => { toast.success("AI grading restarted. Refresh in a few seconds."); setTimeout(refresh, 6000); },
    onError: fail,
  });

  return (
    <Page width="max-w-5xl">
      <Link href={`/teach/exams/${id}`} className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Back to exam
      </Link>
      <QueryView query={review}>
        {(r) => {
          const pending = r.responses.filter((x) => x.grade_status === "pending" && !x.is_skipped).length;
          const identity = r.identity.status ? IDENTITY_COPY[r.identity.status] : null;
          const noteValue = notes ?? r.proctor_notes ?? "";
          return (
            <>
              <div className="mb-7 flex flex-wrap items-center gap-5">
                <Avatar url={r.learner?.avatar_url} name={r.learner?.name ?? ""} size={72} rounded="rounded-[20px]" />
                <div className="min-w-0 flex-1">
                  <Kicker>{r.exam_title} · attempt {r.attempt_number}</Kicker>
                  <h1 className="mt-1 font-display text-4xl font-semibold tracking-tight [overflow-wrap:anywhere]">{r.learner?.name}</h1>
                  <p className="text-sm text-ink-3">{r.learner?.email} · {formatDate(r.started_at)} · {formatDuration(r.time_taken_seconds)}</p>
                </div>
                <div className="flex items-center gap-5">
                  <div className="text-right">
                    <p className="font-display text-4xl font-semibold tracking-tight">{r.total_marks_obtained ?? "–"}<span className="text-xl text-ink-3"> / {r.total_marks ?? "–"}</span></p>
                    <div className="mt-1 flex justify-end gap-1.5">
                      <StatusBadge status={r.status} />
                      {r.is_passed === true && <Badge tone="pine">Passed</Badge>}
                      {r.is_passed === false && <Badge tone="signal">Not passed</Badge>}
                    </div>
                  </div>
                  {r.is_proctored && <TrustRing score={r.final_trust_score ?? (r.alerts.length ? null : 100)} size={78} />}
                </div>
              </div>

              <Tabs className="mb-6" value={tab} onChange={setTab} items={[{ value: "integrity", label: "Integrity", badge: r.alerts.length }, { value: "answers", label: "Answers", badge: pending ? `${pending} to grade` : r.responses.length }]} />

              {tab === "integrity" && (
                <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
                  <div className="space-y-5">
                    <Card className="p-5">
                      <p className="flex items-center gap-2 font-display text-lg font-semibold"><ScanFace className="h-5 w-5 text-pine-600" /> Identity check</p>
                      {!r.is_proctored ? (
                        <p className="mt-2 text-sm text-ink-3">This exam was not proctored, so no identity check ran.</p>
                      ) : (
                        <>
                          <div className="mt-4 flex gap-3">
                            <Photo url={r.learner?.id_photo_url} label="On file" />
                            <Photo url={r.identity.photo_url} label="At check-in" />
                          </div>
                          {identity && (
                            <div className={cn("mt-4 rounded-2xl p-3.5", identity.tone === "pine" ? "bg-pine-50" : identity.tone === "signal" ? "bg-signal-50" : "bg-pencil-50")}>
                              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                                {identity.tone === "pine" ? <BadgeCheck className="h-4 w-4 text-pine-600" /> : <ShieldAlert className={cn("h-4 w-4", identity.tone === "signal" ? "text-signal-500" : "text-pencil-700")} />}
                                {identity.title}
                              </p>
                              <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">{identity.body}</p>
                              {r.identity.match_score != null && <p className="mt-1.5 font-mono text-xs text-ink-3">Similarity {Math.round(r.identity.match_score * 100)}% · threshold 36%</p>}
                            </div>
                          )}
                        </>
                      )}
                    </Card>

                    <Card className={cn("p-5", r.is_flagged && "border-signal-100")}>
                      <p className="flex items-center gap-2 font-display text-lg font-semibold">
                        {r.is_flagged ? <Flag className="h-5 w-5 text-signal-500" /> : <ShieldCheck className="h-5 w-5 text-pine-600" />} Your verdict
                      </p>
                      <p className="mt-1 text-sm text-ink-2">{r.is_flagged ? "This attempt is flagged. Clear it if the evidence looks fine." : "Not flagged. Flag it if something needs follow-up."}</p>
                      <Label htmlFor="notes" hint="Private">Notes</Label>
                      <Textarea id="notes" className="min-h-20" value={noteValue} onChange={(e) => setNotes(e.target.value)} placeholder="What you saw, what you decided" />
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button size="sm" variant={r.is_flagged ? "soft" : "danger"} loading={flag.isPending} onClick={() => flag.mutate({ is_flagged: !r.is_flagged, notes: noteValue })} icon={r.is_flagged ? <FlagOff className="h-3.5 w-3.5" /> : <Flag className="h-3.5 w-3.5" />}>
                          {r.is_flagged ? "Clear flag" : "Flag attempt"}
                        </Button>
                        <Button size="sm" variant="outline" disabled={noteValue === (r.proctor_notes ?? "")} onClick={() => flag.mutate({ is_flagged: r.is_flagged, notes: noteValue })}>Save notes</Button>
                      </div>
                    </Card>
                  </div>

                  <Card className="p-5">
                    <p className="font-display text-lg font-semibold">Alert timeline</p>
                    <p className="text-sm text-ink-3">Each alert, when it fired, and the frame that triggered it.</p>
                    {r.alerts.length === 0 ? (
                      <div className="mt-6 grid place-items-center rounded-2xl border border-dashed border-line-2 py-12 text-center">
                        <ShieldCheck className="h-7 w-7 text-pine-600" />
                        <p className="mt-2 font-semibold">{r.is_proctored ? "No alerts recorded" : "Proctoring was off"}</p>
                        <p className="text-sm text-ink-3">{r.is_proctored ? "The candidate stayed in view and in the exam window." : "Turn on AI proctoring in the exam settings."}</p>
                      </div>
                    ) : (
                      <ol className="relative mt-5 space-y-3 before:absolute before:bottom-2 before:left-[27px] before:top-2 before:w-px before:bg-line-2">
                        {r.alerts.map((a) => (
                          <li key={a.id} className="relative flex items-center gap-4">
                            <span className="z-10 w-14 shrink-0 rounded-lg bg-surface py-1 text-center font-mono text-xs font-semibold text-ink-2 ring-1 ring-line">{a.offset_seconds != null ? clock(a.offset_seconds) : "–"}</span>
                            <div className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl border border-line px-3.5 py-2.5">
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold">{ALERT_LABEL[a.alert_type] ?? a.alert_type}</p>
                                <p className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                                  <Badge tone={SEVERITY[a.severity] ?? "neutral"}>{a.severity}</Badge>
                                  <span className="font-mono">−{a.trust_deduction} trust</span>
                                </p>
                              </div>
                              {a.snapshot_url && (
                                <button onClick={() => setShot(assetUrl(a.snapshot_url))} aria-label="Enlarge snapshot" className="h-12 w-16 shrink-0 overflow-hidden rounded-lg ring-1 ring-ink/10 transition-transform hover:scale-105">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={assetUrl(a.snapshot_url)!} alt="" className="h-full w-full object-cover" />
                                </button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </Card>
                </div>
              )}

              {tab === "answers" && (
                <>
                  {pending > 0 && (
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-pencil-300 bg-pencil-50 p-4">
                      <p className="text-sm text-ink-2"><b className="text-ink">{pending} written {pending === 1 ? "answer is" : "answers are"} ungraded.</b> Mark them yourself, or send them to the AI examiner again.</p>
                      <Button size="sm" variant="ink" loading={regrade.isPending} onClick={() => regrade.mutate()} icon={<RotateCcw className="h-3.5 w-3.5" />}>Retry AI grading</Button>
                    </div>
                  )}
                  <div className="grid gap-4">
                    {r.responses.map((resp, i) => (
                      <ResponseReview
                        key={resp.question_id} r={resp} index={i}
                        footer={
                          <div className="mt-4 border-t border-line pt-3">
                            <Button size="sm" variant="ghost" onClick={() => { setGrading(resp); setMarks(String(resp.marks_obtained ?? "")); setReason(resp.manual_override_reason ?? ""); }} icon={<PenLine className="h-3.5 w-3.5" />}>
                              {resp.grade_status === "pending" ? "Grade this answer" : "Change marks"}
                            </Button>
                          </div>
                        }
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          );
        }}
      </QueryView>

      <Modal open={!!shot} onClose={() => setShot(null)} title="Snapshot at alert" size="lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {shot && <img src={shot} alt="Frame captured when the alert fired" className="w-full rounded-2xl" />}
      </Modal>

      <Modal open={!!grading} onClose={() => setGrading(null)} title="Set marks" size="sm">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(marks);
            if (marks === "" || Number.isNaN(n) || n < 0 || n > (grading?.max_marks ?? 0)) return void toast.error(`Enter marks between 0 and ${grading?.max_marks}.`);
            override.mutate();
          }}
        >
          <div>
            <Label htmlFor="mk" hint={`out of ${grading?.max_marks}`}>Marks</Label>
            <Input id="mk" type="number" min="0" max={grading?.max_marks} step="0.25" autoFocus value={marks} onChange={(e) => setMarks(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="rs" hint="The learner sees this">Reason</Label>
            <Textarea id="rs" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <Button type="submit" className="w-full" loading={override.isPending}>Save marks</Button>
        </form>
      </Modal>
    </Page>
  );
}
