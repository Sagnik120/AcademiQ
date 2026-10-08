"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ClipboardCheck, Clock, Lock, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/avatar";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { LESSON_ICON, LessonViewer } from "@/components/lesson-viewer";
import { Button } from "@/components/ui/button";
import { Badge, Card, Kicker } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { LearnerExam, Lesson, Outline } from "@/lib/types";
import { cn, formatDuration } from "@/lib/utils";

export default function CourseDetail() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);
  const outline = useQuery({ queryKey: ["outline", id], queryFn: () => api.get<Outline>(`/courses/${id}/outline`) });
  const exams = useQuery({ queryKey: ["learner-exams"], queryFn: () => api.get<LearnerExam[]>("/learner/exams") });

  const enrol = useMutation({
    mutationFn: () => api.post(`/courses/${id}/enroll`),
    onSuccess: () => {
      toast.success("You're enrolled. All lessons are unlocked.");
      for (const key of ["outline", "courses", "enrolled-courses", "learner-exams"]) queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Page>
      <Link href="/learn/courses" className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Courses
      </Link>
      <QueryView query={outline}>
        {(data) => {
          const lessons = data.sections.flatMap((s) => s.contents);
          const active: Lesson | null = lessons.find((l) => l.id === activeId) ?? lessons.find((l) => !l.is_locked) ?? lessons[0] ?? null;
          const courseExams = (exams.data ?? []).filter((e) => e.course_id === id);
          return (
            <>
              <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0 max-w-3xl">
                  <Kicker>Course</Kicker>
                  <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl [overflow-wrap:anywhere]">{data.course.title}</h1>
                  {data.course.description && <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{data.course.description}</p>}
                  <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-2">
                    <span className="flex items-center gap-2"><Avatar url={data.course.educator_avatar_url} name={data.course.educator_name ?? ""} size={26} /> {data.course.educator_name}</span>
                    <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-ink-3" /> {data.course.total_enrollments} enrolled</span>
                    <span>{lessons.length} lessons</span>
                  </div>
                </div>
                {data.is_enrolled ? (
                  <Badge tone="pine" className="px-3 py-1.5 text-sm"><Check className="h-4 w-4" /> Enrolled</Badge>
                ) : (
                  <Button size="lg" loading={enrol.isPending} onClick={() => enrol.mutate()}>Enrol in this course</Button>
                )}
              </div>

              <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
                <div className="min-w-0">
                  <LessonViewer lesson={active} />
                  {active && <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">{active.title}</h2>}

                  {data.is_enrolled && courseExams.length > 0 && (
                    <div className="mt-8">
                      <h3 className="mb-3 font-display text-xl font-semibold">Exams in this course</h3>
                      <div className="grid gap-2.5">
                        {courseExams.map((e) => (
                          <Link key={e.id} href={`/learn/exams/${e.id}`} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 transition-colors hover:border-pine-300">
                            <span className="grid h-10 w-10 place-items-center rounded-xl bg-pine-50 text-pine-600"><ClipboardCheck className="h-5 w-5" /></span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold">{e.title}</span>
                              <span className="flex items-center gap-2 text-xs text-ink-3"><Clock className="h-3 w-3" /> {e.duration_minutes} min · {e.question_count} questions</span>
                            </span>
                            {e.is_proctored && <Badge tone="pine"><ShieldCheck className="h-3 w-3" /> Proctored</Badge>}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <Card className="h-fit p-3 lg:sticky lg:top-24">
                  <p className="px-3 pb-1 pt-2 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">Outline</p>
                  {data.sections.length === 0 && <p className="px-3 py-6 text-sm text-ink-3">The educator hasn&apos;t added lessons yet.</p>}
                  {data.sections.map((s, si) => (
                    <div key={s.id} className="mt-2">
                      <p className="px-3 py-1.5 text-[13px] font-bold text-ink">{si + 1}. {s.title}</p>
                      {s.contents.map((l) => {
                        const Icon = l.is_locked ? Lock : LESSON_ICON[l.content_type];
                        const isActive = active?.id === l.id;
                        return (
                          <button
                            key={l.id}
                            onClick={() => setActiveId(l.id)}
                            className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors", isActive ? "bg-pine-50" : "hover:bg-surface-2")}
                          >
                            <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-pine-600" : "text-ink-3")} />
                            <span className="min-w-0 flex-1">
                              <span className={cn("block truncate text-sm font-medium", isActive ? "text-pine-700" : "text-ink")}>{l.title}</span>
                              {l.duration_seconds ? <span className="text-xs text-ink-3">{formatDuration(l.duration_seconds)}</span> : null}
                            </span>
                            {l.is_preview && !data.is_enrolled && <Badge tone="pencil">Preview</Badge>}
                          </button>
                        );
                      })}
                      {s.contents.length === 0 && <p className="px-3 py-2 text-xs text-ink-3">No lessons in this section.</p>}
                    </div>
                  ))}
                </Card>
              </div>
            </>
          );
        }}
      </QueryView>
    </Page>
  );
}
