"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, ArrowRight, BadgeCheck, Camera, Check, CircleAlert, Clock, Eye, Maximize, MonitorSmartphone,
  ScanFace, ShieldAlert, ShieldCheck, Wifi, X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BubbleSpinner } from "@/components/ui/button";
import { CameraCapture, useCamera } from "@/components/camera";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Badge, Card, Kicker } from "@/components/ui/primitives";
import { api, assetUrl } from "@/lib/api";
import type { AttemptState, IdentityCheck, LearnerExam } from "@/lib/types";
import { cn, ZOOM } from "@/lib/utils";

type Step = "rules" | "system" | "identity" | "ready";
const MAX_IDENTITY_TRIES = 3;

const RULES = [
  { icon: Maximize, text: "The exam runs in fullscreen. Leaving it is recorded." },
  { icon: Eye, text: "Keep your face in view and look at the screen. Looking away lowers your trust score." },
  { icon: MonitorSmartphone, text: "Switching tabs or windows, and copy or paste, are recorded." },
  { icon: ScanFace, text: "Only you may be in the frame. A second face raises a critical alert." },
];

function Stepper({ steps, current }: { steps: { id: Step; label: string }[]; current: Step }) {
  const index = steps.findIndex((s) => s.id === current);
  return (
    <ol className="mb-7 flex items-center gap-2">
      {steps.map((s, i) => (
        <li key={s.id} className="flex flex-1 items-center gap-2 last:flex-none">
          <span
            className={cn(
              "grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 font-mono text-xs font-bold transition-colors duration-300",
              i < index ? "border-pine-600 bg-pine-600 text-white" : i === index ? "border-pine-600 bg-surface text-pine-700" : "border-line-2 bg-surface text-ink-3",
            )}
          >
            {i < index ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
          </span>
          <span className={cn("hidden text-sm font-semibold sm:block", i === index ? "text-ink" : "text-ink-3")}>{s.label}</span>
          {i < steps.length - 1 && (
            <span className="h-0.5 flex-1 overflow-hidden rounded bg-line">
              <motion.span className="block h-full bg-pine-600" initial={false} animate={{ width: i < index ? "100%" : "0%" }} transition={{ duration: 0.4 }} />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function SystemCheck({ onPass }: { onPass: () => void }) {
  const { attach, ready, error, start, stop } = useCamera();
  const [online] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const fullscreen = typeof document !== "undefined" && !!document.documentElement.requestFullscreen;

  useEffect(() => {
    start();
  }, [start]);

  const checks = [
    { icon: Camera, label: "Camera", ok: ready, pending: !ready && !error, detail: error ?? (ready ? "Working" : "Waiting for permission") },
    { icon: Maximize, label: "Fullscreen", ok: fullscreen, pending: false, detail: fullscreen ? "Supported" : "This browser can't go fullscreen. Use Chrome, Edge or Firefox on a computer." },
    { icon: Wifi, label: "Connection", ok: online, pending: false, detail: online ? "Online" : "You appear to be offline" },
  ];
  const allOk = checks.every((c) => c.ok);

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_260px]">
      <div className="space-y-2.5">
        {checks.map((c, i) => (
          <motion.div
            key={c.label}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.08 }}
            className="flex items-center gap-4 rounded-2xl border border-line bg-surface px-4 py-3.5"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2"><c.icon className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{c.label}</span>
              <span className={cn("block text-[13px]", c.ok || c.pending ? "text-ink-3" : "text-signal-700")}>{c.detail}</span>
            </span>
            {c.pending ? <BubbleSpinner className="text-ink-3" /> : c.ok ? (
              <span className="grid h-7 w-7 place-items-center rounded-full bg-pine-600 text-white"><Check className="h-4 w-4" strokeWidth={3} /></span>
            ) : (
              <span className="grid h-7 w-7 place-items-center rounded-full bg-signal-500 text-white"><X className="h-4 w-4" strokeWidth={3} /></span>
            )}
          </motion.div>
        ))}
        {error && <Button variant="outline" size="sm" onClick={() => start()}>Retry camera</Button>}
        <div className="pt-3">
          <Button disabled={!allOk} onClick={() => { stop(); onPass(); }} iconRight={<ArrowRight className="h-4 w-4" />}>
            Continue to identity check
          </Button>
        </div>
      </div>
      <div className="relative aspect-[4/3] overflow-hidden rounded-[20px] border border-line bg-ink md:aspect-auto md:h-full md:min-h-[200px]">
        <video ref={attach} muted playsInline className="h-full w-full -scale-x-100 object-cover" />
        <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-ink/70 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-white">
          <span className={cn("h-1.5 w-1.5 rounded-full", ready ? "animate-blink bg-signal-500" : "bg-white/40")} /> Preview
        </span>
      </div>
    </div>
  );
}

function IdentityStep({ exam, onDone }: { exam: LearnerExam; onDone: (result: IdentityCheck) => void }) {
  const [result, setResult] = useState<IdentityCheck | null>(null);
  const [tries, setTries] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const check = useMutation({
    mutationFn: (image_base64: string) => api.post<IdentityCheck>("/proctor/identity-check", { exam_id: exam.id, image_base64 }),
    onSuccess: (r) => {
      setError(null);
      setResult(r);
      if (r.status === "mismatch") setTries((t) => t + 1);
    },
    onError: (e) => setError(e.message),
  });

  if (result && result.status !== "mismatch") {
    const ok = result.status === "verified" || result.status === "enrolled";
    return (
      <motion.div {...ZOOM} className="mx-auto max-w-md text-center">
        <div className="relative mx-auto h-40 w-40">
          {result.photo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={assetUrl(result.photo_url)!} alt="Your check-in photo" className="h-full w-full rounded-[28px] object-cover ring-4 ring-surface shadow-[var(--shadow-lift)]" />
          )}
          <motion.span
            initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.25, type: "spring", stiffness: 300, damping: 16 }}
            className={cn("absolute -bottom-3 -right-3 grid h-12 w-12 place-items-center rounded-full text-white ring-4 ring-bg", ok ? "bg-pine-600" : "bg-pencil-500")}
          >
            {ok ? <BadgeCheck className="h-6 w-6" /> : <ShieldAlert className="h-6 w-6" />}
          </motion.span>
        </div>
        <h3 className="mt-7 font-display text-3xl font-semibold tracking-tight">
          {result.status === "verified" ? "It's you." : result.status === "enrolled" ? "Face ID saved." : "Photo recorded."}
        </h3>
        <p className="mt-2 text-ink-2">{result.message}</p>
        {result.score != null && <p className="mt-2 font-mono text-xs uppercase tracking-[0.18em] text-ink-3">Match {Math.round(result.score * 100)}%</p>}
        <div className="mt-6">
          <Button size="lg" onClick={() => onDone(result)} iconRight={<ArrowRight className="h-4 w-4" />}>Continue</Button>
        </div>
      </motion.div>
    );
  }

  const exhausted = tries >= MAX_IDENTITY_TRIES;
  return (
    <div>
      <AnimatePresence>
        {(error || result?.status === "mismatch") && (
          <motion.div {...ZOOM} className="mb-5 flex items-start gap-3 rounded-2xl border border-signal-100 bg-signal-50 p-4">
            <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-signal-500" />
            <div className="min-w-0 text-sm">
              <p className="font-semibold text-ink">{error ? "That photo couldn't be used" : "The photo didn't match your Face ID"}</p>
              <p className="text-ink-2">
                {error ?? (exhausted
                  ? "You've used all three tries. You can continue, and this attempt will be flagged for your educator to review by eye."
                  : `Remove glasses or masks, face the light, and try again. ${MAX_IDENTITY_TRIES - tries} ${MAX_IDENTITY_TRIES - tries === 1 ? "try" : "tries"} left.`)}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <CameraCapture onCapture={(shot) => check.mutate(shot)} busy={check.isPending} captureLabel={check.isPending ? "Matching your face" : tries ? "Try again" : "Verify it's me"} />
      {exhausted && result && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" onClick={() => onDone(result)}>Continue under review</Button>
        </div>
      )}
    </div>
  );
}

export default function ExamCheckIn() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>("rules");
  const [agreed, setAgreed] = useState(false);
  const [identity, setIdentity] = useState<IdentityCheck | null>(null);
  const exam = useQuery({ queryKey: ["learner-exam", id], queryFn: () => api.get<LearnerExam>(`/learner/exams/${id}`) });

  const begin = useMutation({
    mutationFn: () => api.post<AttemptState>(`/learner/exams/${id}/attempts`, { identity_token: identity?.identity_token ?? null }),
    onSuccess: async (attempt) => {
      queryClient.invalidateQueries({ queryKey: ["learner-exams"] });
      if (attempt.is_proctored) await document.documentElement.requestFullscreen?.().catch(() => {});
      router.push(`/exam/${attempt.attempt_id}`);
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Page width="max-w-4xl">
      <Link href="/learn/exams" className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Exams
      </Link>
      <QueryView query={exam}>
        {(e) => {
          const steps: { id: Step; label: string }[] = e.is_proctored
            ? [{ id: "rules", label: "Rules" }, { id: "system", label: "System check" }, { id: "identity", label: "Identity" }, { id: "ready", label: "Begin" }]
            : [{ id: "rules", label: "Rules" }, { id: "ready", label: "Begin" }];
          const blocked =
            e.in_progress_attempt_id ? null
            : e.status !== "active" || e.window === "closed" ? "This exam has closed."
            : e.window === "upcoming" ? "This exam hasn't opened yet."
            : e.attempts_left <= 0 ? "You've used all your attempts for this exam."
            : null;

          return (
            <>
              <Kicker>{e.course_title}</Kicker>
              <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl [overflow-wrap:anywhere]">{e.title}</h1>
              <div className="mt-4 flex flex-wrap gap-2">
                <Badge><Clock className="h-3 w-3" /> {e.duration_minutes} minutes</Badge>
                <Badge>{e.question_count} questions</Badge>
                <Badge>{e.total_marks ?? 0} marks</Badge>
                {e.passing_marks != null && <Badge>Pass at {e.passing_marks}</Badge>}
                {e.is_proctored && <Badge tone="pine"><ShieldCheck className="h-3 w-3" /> AI proctored</Badge>}
              </div>

              {e.in_progress_attempt_id ? (
                <Card className="mt-8 p-7 text-center">
                  <h2 className="font-display text-2xl font-semibold">You have an attempt in progress</h2>
                  <p className="mt-1 text-ink-2">The timer is still running. Pick up where you left off.</p>
                  <Button href={`/exam/${e.in_progress_attempt_id}`} variant="pencil" size="lg" className="mt-5">Resume exam</Button>
                </Card>
              ) : blocked ? (
                <Card className="mt-8 p-7 text-center">
                  <h2 className="font-display text-2xl font-semibold">{blocked}</h2>
                  {e.last_attempt_id && <Button href={`/learn/results/${e.last_attempt_id}`} variant="outline" className="mt-5">See your last result</Button>}
                </Card>
              ) : (
                <Card className="mt-8 p-6 sm:p-8">
                  <Stepper steps={steps} current={step} />
                  <AnimatePresence mode="wait">
                    <motion.div key={step} {...ZOOM} transition={{ duration: 0.3 }}>
                      {step === "rules" && (
                        <div>
                          <h2 className="font-display text-2xl font-semibold tracking-tight">Before you begin</h2>
                          {e.instructions && <p className="mt-2 whitespace-pre-line rounded-2xl bg-surface-2 p-4 text-[15px] leading-relaxed text-ink-2">{e.instructions}</p>}
                          <ul className="mt-5 space-y-3">
                            <li className="flex gap-3 text-[15px] text-ink-2"><Clock className="mt-0.5 h-5 w-5 shrink-0 text-pine-600" /> The timer starts when you press Begin and keeps running if you leave. Answers save as you go.</li>
                            {e.is_proctored && RULES.map((r) => (
                              <li key={r.text} className="flex gap-3 text-[15px] text-ink-2"><r.icon className="mt-0.5 h-5 w-5 shrink-0 text-pine-600" /> {r.text}</li>
                            ))}
                          </ul>
                          <label className="mt-6 flex items-start gap-3 rounded-2xl border border-line p-4">
                            <input type="checkbox" checked={agreed} onChange={(ev) => setAgreed(ev.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--pine-600)]" />
                            <span className="text-sm text-ink">I&apos;ve read the rules and will take this exam on my own{e.is_proctored ? ", and I agree to camera monitoring during the attempt" : ""}.</span>
                          </label>
                          <div className="mt-6">
                            <Button disabled={!agreed} onClick={() => setStep(e.is_proctored ? "system" : "ready")} iconRight={<ArrowRight className="h-4 w-4" />}>Continue</Button>
                          </div>
                        </div>
                      )}
                      {step === "system" && (
                        <div>
                          <h2 className="mb-4 font-display text-2xl font-semibold tracking-tight">System check</h2>
                          <SystemCheck onPass={() => setStep("identity")} />
                        </div>
                      )}
                      {step === "identity" && (
                        <div>
                          <h2 className="font-display text-2xl font-semibold tracking-tight">Confirm it&apos;s you</h2>
                          <p className="mb-5 mt-1 text-ink-2">We take one photo and match it with the Face ID on your profile.</p>
                          <IdentityStep exam={e} onDone={(r) => { setIdentity(r); setStep("ready"); }} />
                        </div>
                      )}
                      {step === "ready" && (
                        <div className="text-center">
                          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-pine-50 text-pine-600"><ShieldCheck className="h-8 w-8" /></span>
                          <h2 className="mt-5 font-display text-3xl font-semibold tracking-tight">You&apos;re cleared to begin.</h2>
                          <p className="mx-auto mt-2 max-w-md text-ink-2">
                            {e.duration_minutes} minutes on the clock for {e.question_count} questions.
                            {e.is_proctored ? " The exam opens in fullscreen with your camera on." : ""}
                          </p>
                          <Button size="lg" className="mt-7" loading={begin.isPending} onClick={() => begin.mutate()} iconRight={<ArrowRight className="h-4 w-4" />}>
                            {begin.isPending ? "Opening your paper" : "Begin exam"}
                          </Button>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </Card>
              )}
            </>
          );
        }}
      </QueryView>
    </Page>
  );
}
