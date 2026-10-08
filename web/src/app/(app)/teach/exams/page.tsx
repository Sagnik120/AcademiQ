"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Clock, Plus, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/bits";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, Input, Label, Modal, PageHeader, Select, Switch, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { Course, Exam } from "@/lib/types";

const blank = { course_id: "", title: "", description: "", instructions: "", exam_type: "test", duration_minutes: "30", passing_marks: "", max_attempts: "1", is_proctored: true, shuffle_questions: false, shuffle_options: true, show_result_immediately: true };

export default function EducatorExams() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const exams = useQuery({ queryKey: ["my-exams"], queryFn: () => api.get<Exam[]>("/educator/exams") });
  const courses = useQuery({ queryKey: ["my-courses"], queryFn: () => api.get<Course[]>("/courses/educator/my-courses") });

  const create = useMutation({
    mutationFn: () =>
      api.post<Exam>("/educator/exams", {
        ...form,
        description: form.description || null, instructions: form.instructions || null,
        duration_minutes: Number(form.duration_minutes), max_attempts: Number(form.max_attempts) || 1,
        passing_marks: form.passing_marks === "" ? null : Number(form.passing_marks),
      }),
    onSuccess: (e) => {
      queryClient.invalidateQueries({ queryKey: ["my-exams"] });
      toast.success("Exam created. Now add questions.");
      router.push(`/teach/exams/${e.id}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const noCourses = courses.data?.length === 0;
  const newButton = <Button onClick={() => { setForm({ ...blank, course_id: courses.data?.[0]?.id ?? "" }); setOpen(true); }} icon={<Plus className="h-4 w-4" />}>New exam</Button>;

  return (
    <Page>
      <PageHeader kicker="Exams" title="Papers you've set" sub="Build a paper from your question bank, then publish it to the learners of a course." actions={newButton} />
      <QueryView query={exams} loader="cards">
        {(list) =>
          list.length === 0 ? (
            <EmptyState icon={<ClipboardCheck className="h-5 w-5" />} title="Set your first exam" body="Choose a course, add questions from your bank, and publish." action={newButton} />
          ) : (
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {list.map((e) => (
                <Link key={e.id} href={`/teach/exams/${e.id}`}>
                  <Card lift className="relative h-full overflow-hidden p-5">
                    <div className="timing-track absolute inset-y-5 left-0 w-1 rounded-r opacity-70" />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={e.status} />
                      {e.is_proctored && <Badge tone="pine"><ShieldCheck className="h-3 w-3" /> Proctored</Badge>}
                    </div>
                    <p className="mt-3 font-display text-xl font-semibold leading-snug tracking-tight [overflow-wrap:anywhere]">{e.title}</p>
                    <p className="text-sm text-ink-3">{e.course_title}</p>
                    <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-ink-3">
                      <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> {e.duration_minutes} min</span>
                      <span>{e.question_count} questions</span>
                      <span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> {e.attempt_count} attempts</span>
                    </p>
                  </Card>
                </Link>
              ))}
            </div>
          )
        }
      </QueryView>

      <Modal open={open} onClose={() => setOpen(false)} title="New exam" size="lg">
        {noCourses ? (
          <div className="py-4 text-center">
            <p className="text-ink-2">An exam belongs to a course. Create a course first.</p>
            <Button href="/teach/courses" className="mt-4">Go to courses</Button>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.title.trim()) return void toast.error("Give the exam a title.");
              if (!form.course_id) return void toast.error("Choose a course.");
              if (!(Number(form.duration_minutes) >= 1)) return void toast.error("Duration must be at least 1 minute.");
              create.mutate();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><Label htmlFor="t">Title</Label><Input id="t" autoFocus placeholder="e.g. Mid-term: Unit 1 and 2" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div>
                <Label htmlFor="c">Course</Label>
                <Select id="c" value={form.course_id} onChange={(e) => setForm({ ...form, course_id: e.target.value })}>
                  {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </Select>
              </div>
              <div>
                <Label htmlFor="ty">Type</Label>
                <Select id="ty" value={form.exam_type} onChange={(e) => setForm({ ...form, exam_type: e.target.value })}><option value="test">Test</option><option value="quiz">Quiz</option></Select>
              </div>
              <div><Label htmlFor="d">Duration (minutes)</Label><Input id="d" type="number" min="1" value={form.duration_minutes} onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="p" hint="Optional">Pass marks</Label><Input id="p" type="number" min="0" step="0.5" value={form.passing_marks} onChange={(e) => setForm({ ...form, passing_marks: e.target.value })} /></div>
                <div><Label htmlFor="m">Attempts</Label><Input id="m" type="number" min="1" value={form.max_attempts} onChange={(e) => setForm({ ...form, max_attempts: e.target.value })} /></div>
              </div>
              <div className="sm:col-span-2"><Label htmlFor="i" hint="Shown before the exam starts">Instructions</Label><Textarea id="i" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} /></div>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Switch checked={form.is_proctored} onChange={(v) => setForm({ ...form, is_proctored: v })} label="AI proctoring" description="Face check-in, camera monitoring, fullscreen lock." />
              <Switch checked={form.show_result_immediately} onChange={(v) => setForm({ ...form, show_result_immediately: v })} label="Show results at once" description="Off: learners see scores only after you release them." />
              <Switch checked={form.shuffle_questions} onChange={(v) => setForm({ ...form, shuffle_questions: v })} label="Shuffle questions" />
              <Switch checked={form.shuffle_options} onChange={(v) => setForm({ ...form, shuffle_options: v })} label="Shuffle options" />
            </div>
            <Button type="submit" className="w-full" loading={create.isPending}>Create exam</Button>
          </form>
        )}
      </Modal>
    </Page>
  );
}
