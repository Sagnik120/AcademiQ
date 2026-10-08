"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCheck, FileText, FileUp, RotateCcw, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { BubbleSheetLoader } from "@/components/brand/loaders";
import { Page } from "@/components/layout/app-shell";
import { QuestionCard } from "@/components/question-card";
import { Button } from "@/components/ui/button";
import { Card, Label, PageHeader, Select, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { Course, GeneratedQuestion, GenerationJob } from "@/lib/types";
import { cn, ZOOM } from "@/lib/utils";

const STAGES = ["Reading your material", "Picking out the key ideas", "Drafting questions", "Checking answers and marks"];

function Counter({ label, value, onChange, max }: { label: string; value: number; onChange: (v: number) => void; max: number }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <p className="text-xs font-semibold text-ink-2">{label}</p>
      <div className="mt-2 flex items-center justify-between">
        <button type="button" aria-label={`Fewer ${label}`} onClick={() => onChange(Math.max(0, value - 1))} className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2 font-bold text-ink-2 hover:bg-surface-3">−</button>
        <span className="font-mono text-xl font-semibold">{value}</span>
        <button type="button" aria-label={`More ${label}`} onClick={() => onChange(Math.min(max, value + 1))} className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2 font-bold text-ink-2 hover:bg-surface-3">+</button>
      </div>
    </div>
  );
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]);
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

export default function Generate() {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [content, setContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [counts, setCounts] = useState({ mcq: 4, msq: 2, text: 1 });
  const [difficulty, setDifficulty] = useState("intermediate");
  const [courseId, setCourseId] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [stage, setStage] = useState(0);

  const courses = useQuery({ queryKey: ["my-courses"], queryFn: () => api.get<Course[]>("/courses/educator/my-courses") });
  const job = useQuery({
    queryKey: ["generation-job", jobId],
    queryFn: () => api.get<GenerationJob>(`/genai/generation-jobs/${jobId}`),
    enabled: !!jobId,
    refetchInterval: (q) => (q.state.data?.status === "completed" || q.state.data?.status === "failed" ? false : 2500),
  });
  const done = job.data?.status === "completed";
  const inFlight = !!jobId && !done && job.data?.status !== "failed" && !job.error;

  // The service reports no progress, so the checklist advances on a timer while the job runs
  useEffect(() => {
    if (!inFlight) return;
    const t = setInterval(() => setStage((s) => Math.min(STAGES.length - 1, s + 1)), 3500);
    return () => clearInterval(t);
  }, [inFlight]);
  const drafts = useQuery({
    queryKey: ["generated", jobId],
    queryFn: () => api.get<GeneratedQuestion[]>(`/genai/generation-jobs/${jobId}/questions`),
    enabled: !!jobId && done,
  });

  const start = useMutation({
    mutationFn: async () =>
      api.post<GenerationJob>("/genai/generate-questions", {
        content: file ? null : content.trim(),
        file_bytes_base64: file ? await fileToBase64(file) : null,
        source_file_name: file?.name ?? null,
        course_id: courseId || null,
        mcq_count: counts.mcq, msq_count: counts.msq, text_count: counts.text,
        difficulty_hint: difficulty,
      }),
    onSuccess: (j) => { setStage(0); setJobId(j.job_id); },
    onError: (e) => toast.error(e.message),
  });

  const approve = useMutation({
    mutationFn: (questionId: string) => api.post(`/genai/generation-jobs/${jobId}/questions/${questionId}/approve`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["generated", jobId] });
      queryClient.invalidateQueries({ queryKey: ["questions"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const [approvingAll, setApprovingAll] = useState(false);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  const total = counts.mcq + counts.msq + counts.text;
  const working = inFlight;
  const failed = job.data?.status === "failed" || !!job.error;
  const visible = (drafts.data ?? []).filter((d) => !dismissed.has(d.id));
  const remaining = visible.filter((d) => !d.is_approved);

  const reset = () => { setJobId(null); setDismissed(new Set()); setStage(0); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!file && content.trim().length < 80) return void toast.error("Paste at least a paragraph of material, or upload a PDF.");
    if (total === 0) return void toast.error("Ask for at least one question.");
    start.mutate();
  };

  return (
    <Page width="max-w-5xl">
      <PageHeader kicker="AI generator" title="Material in, question paper out" sub="Paste notes or upload a PDF. The AI drafts questions with answers; nothing reaches your bank until you approve it." />

      <AnimatePresence mode="wait">
        {!jobId && (
          <motion.form key="form" {...ZOOM} onSubmit={submit} className="grid gap-5 lg:grid-cols-[1fr_320px]">
            <Card className="p-5">
              <Label htmlFor="src" hint={file ? undefined : `${content.trim().length} characters`}>Source material</Label>
              {file ? (
                <div className="flex items-center gap-3 rounded-2xl border border-pine-200 bg-pine-50 p-4">
                  <FileText className="h-6 w-6 shrink-0 text-pine-600" />
                  <div className="min-w-0 flex-1"><p className="truncate font-semibold">{file.name}</p><p className="text-xs text-ink-3">{(file.size / 1024 / 1024).toFixed(2)} MB</p></div>
                  <button type="button" aria-label="Remove file" onClick={() => setFile(null)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-surface"><X className="h-4 w-4" /></button>
                </div>
              ) : (
                <Textarea id="src" className="min-h-[300px]" placeholder="Paste lecture notes, a chapter, or a syllabus section…" value={content} onChange={(e) => setContent(e.target.value)} />
              )}
              <div className="mt-3 flex items-center gap-3">
                <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} icon={<FileUp className="h-3.5 w-3.5" />}>{file ? "Choose another PDF" : "Upload a PDF instead"}</Button>
                <input
                  ref={fileRef} type="file" accept="application/pdf" hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    if (f.size > 15 * 1024 * 1024) return void toast.error("Choose a PDF under 15 MB.");
                    setFile(f);
                  }}
                />
              </div>
            </Card>

            <div className="space-y-4">
              <Card className="p-5">
                <p className="mb-3 text-[13px] font-semibold">How many questions</p>
                <div className="grid grid-cols-3 gap-2">
                  <Counter label="Single" value={counts.mcq} max={20} onChange={(v) => setCounts({ ...counts, mcq: v })} />
                  <Counter label="Multiple" value={counts.msq} max={20} onChange={(v) => setCounts({ ...counts, msq: v })} />
                  <Counter label="Written" value={counts.text} max={10} onChange={(v) => setCounts({ ...counts, text: v })} />
                </div>
                <div className="mt-4">
                  <Label htmlFor="dif">Difficulty</Label>
                  <Select id="dif" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                    <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
                  </Select>
                </div>
                <div className="mt-4">
                  <Label htmlFor="crs" hint="Optional">File under course</Label>
                  <Select id="crs" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                    <option value="">No course</option>
                    {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                  </Select>
                </div>
              </Card>
              <Button type="submit" size="lg" className="w-full" loading={start.isPending} icon={<Sparkles className="h-4 w-4" />}>Draft {total} {total === 1 ? "question" : "questions"}</Button>
            </div>
          </motion.form>
        )}

        {working && (
          <motion.div key="working" {...ZOOM} className="grid place-items-center rounded-[28px] border border-line bg-surface px-6 py-16 text-center shadow-[var(--shadow-soft)]">
            <BubbleSheetLoader rows={4} />
            <h2 className="mt-8 font-display text-3xl font-semibold tracking-tight">The AI is setting your paper</h2>
            <ul className="mt-6 space-y-2 text-left">
              {STAGES.map((s, i) => (
                <li key={s} className={cn("flex items-center gap-3 text-sm transition-colors", i < stage ? "text-pine-700" : i === stage ? "font-semibold text-ink" : "text-ink-3")}>
                  <span className={cn("grid h-5 w-5 place-items-center rounded-full border-2", i < stage ? "border-pine-600 bg-pine-600 text-white" : i === stage ? "animate-pulse-ring border-pine-600" : "border-line-2")}>
                    {i < stage && <Check className="h-3 w-3" strokeWidth={3.5} />}
                  </span>
                  {s}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-xs text-ink-3">Usually 10 to 40 seconds. You can stay on this page.</p>
          </motion.div>
        )}

        {failed && (
          <motion.div key="failed" {...ZOOM} className="rounded-[28px] border border-signal-100 bg-signal-50 p-8 text-center">
            <h2 className="font-display text-2xl font-semibold">Generation didn&apos;t finish</h2>
            <p className="mx-auto mt-2 max-w-lg text-ink-2 [overflow-wrap:anywhere]">{job.data?.error_message || (job.error as Error | null)?.message || "The AI service did not respond."}</p>
            <Button className="mt-5" variant="ink" onClick={reset} icon={<RotateCcw className="h-4 w-4" />}>Edit and try again</Button>
          </motion.div>
        )}

        {done && (
          <motion.div key="review" {...ZOOM}>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-pine-100 bg-pine-50 p-5">
              <div>
                <p className="font-display text-xl font-semibold">{job.data?.total_generated} drafts ready for review</p>
                <p className="text-sm text-ink-2">Approve the ones you&apos;d put in front of a class. {remaining.length} still to decide.</p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={reset} icon={<RotateCcw className="h-4 w-4" />}>New batch</Button>
                <Button
                  disabled={remaining.length === 0} loading={approvingAll} icon={<CheckCheck className="h-4 w-4" />}
                  onClick={async () => {
                    setApprovingAll(true);
                    try {
                      for (const d of remaining) await api.post(`/genai/generation-jobs/${jobId}/questions/${d.id}/approve`);
                      toast.success(`${remaining.length} questions added to your bank`);
                    } catch (e) { toast.error((e as Error).message); }
                    setApprovingAll(false);
                    queryClient.invalidateQueries({ queryKey: ["generated", jobId] });
                    queryClient.invalidateQueries({ queryKey: ["questions"] });
                  }}
                >
                  Approve all
                </Button>
              </div>
            </div>
            <div className="grid gap-4">
              {visible.map((d) => (
                <QuestionCard
                  key={d.id} type={d.question_type} text={d.question_text} marks={d.marks} difficulty={d.difficulty_level}
                  options={d.options} reference={d.reference_answer} explanation={d.explanation}
                  className={d.is_approved ? "border-pine-200 bg-pine-50/40" : undefined}
                  actions={
                    d.is_approved ? (
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-pine-700"><Check className="h-4 w-4" strokeWidth={3} /> In your bank</span>
                    ) : (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => setDismissed((s) => new Set(s).add(d.id))}>Discard</Button>
                        <Button size="sm" loading={approve.isPending && approve.variables === d.id} onClick={() => approve.mutate(d.id)} icon={<Check className="h-3.5 w-3.5" />}>Approve</Button>
                      </>
                    )
                  }
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Page>
  );
}
