"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileQuestion, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { QuestionCard } from "@/components/question-card";
import { Button } from "@/components/ui/button";
import { EmptyState, Input, Label, Modal, PageHeader, Select, Tabs, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { Course, Question, QuestionType } from "@/lib/types";
import { cn } from "@/lib/utils";

type Draft = {
  question_type: QuestionType; question_text: string; marks: string; negative_marks: string; difficulty_level: string;
  course_id: string; explanation: string; reference_answer: string; options: { option_text: string; is_correct: boolean }[];
};

const blank = (): Draft => ({
  question_type: "mcq", question_text: "", marks: "1", negative_marks: "0", difficulty_level: "3", course_id: "", explanation: "", reference_answer: "",
  options: [{ option_text: "", is_correct: true }, { option_text: "", is_correct: false }, { option_text: "", is_correct: false }, { option_text: "", is_correct: false }],
});

function validate(d: Draft): string | null {
  if (!d.question_text.trim()) return "Write the question.";
  if (!(Number(d.marks) > 0)) return "Marks must be more than zero.";
  if (d.question_type === "text") return d.reference_answer.trim() ? null : "Add a reference answer so the AI examiner knows what a good answer contains.";
  const filled = d.options.filter((o) => o.option_text.trim());
  if (filled.length < 2) return "Add at least two options.";
  const correct = filled.filter((o) => o.is_correct).length;
  if (d.question_type === "mcq" && correct !== 1) return "Mark exactly one option as correct.";
  if (d.question_type === "msq" && correct < 2) return "Mark at least two options as correct.";
  return null;
}

export default function QuestionBank() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"all" | QuestionType>("all");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(blank);
  const questions = useQuery({ queryKey: ["questions"], queryFn: () => api.get<Question[]>("/educator/questions/") });
  const courses = useQuery({ queryKey: ["my-courses"], queryFn: () => api.get<Course[]>("/courses/educator/my-courses") });

  const create = useMutation({
    mutationFn: () => {
      const objective = draft.question_type !== "text";
      return api.post("/educator/questions/", {
        question_type: draft.question_type, question_text: draft.question_text.trim(),
        marks: Number(draft.marks), negative_marks: objective ? Number(draft.negative_marks) || 0 : 0,
        difficulty_level: Number(draft.difficulty_level), course_id: draft.course_id || null,
        explanation: draft.explanation.trim() || null,
        options: objective ? draft.options.filter((o) => o.option_text.trim()).map((o, i) => ({ ...o, option_text: o.option_text.trim(), order_index: i })) : null,
        reference_answer: objective ? null : draft.reference_answer.trim(),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["questions"] });
      setOpen(false);
      setDraft(blank());
      toast.success("Question added to your bank");
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/educator/questions/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["questions"] }),
    onError: (e) => toast.error(e.message),
  });

  const counts = useMemo(() => {
    const c = { all: 0, mcq: 0, msq: 0, text: 0 };
    for (const q of questions.data ?? []) { c.all++; c[q.question_type]++; }
    return c;
  }, [questions.data]);

  const setOption = (i: number, patch: Partial<Draft["options"][number]>) =>
    setDraft((d) => ({
      ...d,
      options: d.options.map((o, j) => {
        if (j === i) return { ...o, ...patch };
        // Single choice: picking one answer clears the others
        return patch.is_correct && d.question_type === "mcq" ? { ...o, is_correct: false } : o;
      }),
    }));

  const actions = (
    <>
      <Button href="/teach/generate" variant="outline" icon={<Sparkles className="h-4 w-4" />}>Generate with AI</Button>
      <Button onClick={() => setOpen(true)} icon={<Plus className="h-4 w-4" />}>New question</Button>
    </>
  );

  return (
    <Page>
      <PageHeader kicker="Question bank" title="Every question you own" sub="Write them yourself or approve AI drafts. Exams are assembled from this bank." actions={actions} />
      <Tabs
        className="mb-6" value={filter} onChange={setFilter}
        items={[{ value: "all", label: "All", badge: counts.all }, { value: "mcq", label: "Single choice", badge: counts.mcq }, { value: "msq", label: "Multiple choice", badge: counts.msq }, { value: "text", label: "Written", badge: counts.text }]}
      />
      <QueryView query={questions} loader="rows">
        {(all) => {
          const list = filter === "all" ? all : all.filter((q) => q.question_type === filter);
          return list.length === 0 ? (
            <EmptyState icon={<FileQuestion className="h-5 w-5" />} title={all.length ? "No questions of this type" : "Your bank is empty"} body="Add a question by hand, or let the AI generator draft a set from your notes." action={<div className="flex gap-2">{actions}</div>} />
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {list.map((q) => (
                <QuestionCard
                  key={q.id} type={q.question_type} text={q.question_text} marks={q.marks} difficulty={q.difficulty_level}
                  options={q.options} reference={q.reference_answer?.reference_text} explanation={q.explanation} ai={q.is_ai_generated}
                  actions={
                    <button aria-label="Delete question" onClick={() => window.confirm("Delete this question from your bank?") && remove.mutate(q.id)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-signal-50 hover:text-signal-700">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  }
                />
              ))}
            </div>
          );
        }}
      </QueryView>

      <Modal open={open} onClose={() => setOpen(false)} title="New question" size="lg">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const problem = validate(draft);
            if (problem) return void toast.error(problem);
            create.mutate();
          }}
        >
          <Tabs
            value={draft.question_type}
            onChange={(t) => setDraft((d) => ({ ...d, question_type: t, options: t === "mcq" ? d.options.map((o, i) => ({ ...o, is_correct: i === Math.max(0, d.options.findIndex((x) => x.is_correct)) })) : d.options }))}
            items={[{ value: "mcq", label: "Single choice" }, { value: "msq", label: "Multiple choice" }, { value: "text", label: "Written answer" }]}
          />
          <div>
            <Label htmlFor="qt">Question</Label>
            <Textarea id="qt" autoFocus value={draft.question_text} onChange={(e) => setDraft({ ...draft, question_text: e.target.value })} />
          </div>

          {draft.question_type !== "text" ? (
            <div>
              <Label hint={draft.question_type === "mcq" ? "Tap the letter of the one correct option" : "Tap the letters of every correct option"}>Options</Label>
              <div className="grid gap-2">
                {draft.options.map((o, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <button
                      type="button" aria-label={`Mark option ${String.fromCharCode(65 + i)} as correct`} aria-pressed={o.is_correct}
                      onClick={() => setOption(i, { is_correct: draft.question_type === "mcq" ? true : !o.is_correct })}
                      className={cn("grid h-11 w-11 shrink-0 place-items-center border-2 font-mono text-sm font-bold transition-colors", draft.question_type === "mcq" ? "rounded-full" : "rounded-xl", o.is_correct ? "border-pine-600 bg-pine-600 text-white" : "border-line-2 text-ink-3 hover:border-ink-3")}
                    >
                      {String.fromCharCode(65 + i)}
                    </button>
                    <Input placeholder={`Option ${String.fromCharCode(65 + i)}`} value={o.option_text} onChange={(e) => setOption(i, { option_text: e.target.value })} />
                    {draft.options.length > 2 && (
                      <button type="button" aria-label="Remove option" onClick={() => setDraft((d) => ({ ...d, options: d.options.filter((_, j) => j !== i) }))} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-surface-2"><X className="h-4 w-4" /></button>
                    )}
                  </div>
                ))}
              </div>
              {draft.options.length < 6 && (
                <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setDraft((d) => ({ ...d, options: [...d.options, { option_text: "", is_correct: false }] }))} icon={<Plus className="h-3.5 w-3.5" />}>Add option</Button>
              )}
            </div>
          ) : (
            <div>
              <Label htmlFor="ref" hint="The AI examiner grades against this">Reference answer</Label>
              <Textarea id="ref" className="min-h-32" value={draft.reference_answer} onChange={(e) => setDraft({ ...draft, reference_answer: e.target.value })} />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div><Label htmlFor="mk">Marks</Label><Input id="mk" type="number" min="0.5" step="0.5" value={draft.marks} onChange={(e) => setDraft({ ...draft, marks: e.target.value })} /></div>
            {draft.question_type !== "text" && <div><Label htmlFor="ng">Negative</Label><Input id="ng" type="number" min="0" step="0.25" value={draft.negative_marks} onChange={(e) => setDraft({ ...draft, negative_marks: e.target.value })} /></div>}
            <div>
              <Label htmlFor="df">Difficulty</Label>
              <Select id="df" value={draft.difficulty_level} onChange={(e) => setDraft({ ...draft, difficulty_level: e.target.value })}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} of 5</option>)}
              </Select>
            </div>
            <div className={draft.question_type === "text" ? "col-span-2" : ""}>
              <Label htmlFor="cs">Course</Label>
              <Select id="cs" value={draft.course_id} onChange={(e) => setDraft({ ...draft, course_id: e.target.value })}>
                <option value="">Any</option>
                {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="ex" hint="Optional, shown after the exam">Explanation</Label>
            <Input id="ex" value={draft.explanation} onChange={(e) => setDraft({ ...draft, explanation: e.target.value })} />
          </div>
          <Button type="submit" className="w-full" loading={create.isPending}>Add to bank</Button>
        </form>
      </Modal>
    </Page>
  );
}
