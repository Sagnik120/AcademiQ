"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpen, ClipboardCheck, Clock, Play, ScanFace, ShieldCheck, Trophy } from "lucide-react";
import Link from "next/link";
import { CourseCover, StatTile, StatusBadge, TrustBadge } from "@/components/bits";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, Kicker } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { AttemptSummary, Course, LearnerExam } from "@/lib/types";
import { rollNumber, timeAgo } from "@/lib/utils";
import { useAuth } from "@/providers/auth";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function LearnerHome() {
  const { user } = useAuth();
  const exams = useQuery({ queryKey: ["learner-exams"], queryFn: () => api.get<LearnerExam[]>("/learner/exams") });
  const attempts = useQuery({ queryKey: ["learner-attempts"], queryFn: () => api.get<AttemptSummary[]>("/learner/attempts") });
  const courses = useQuery({ queryKey: ["enrolled-courses"], queryFn: () => api.get<Course[]>("/courses/learner/enrolled") });

  const done = (attempts.data ?? []).filter((a) => a.status !== "in_progress");
  const scored = done.filter((a) => a.percentage != null);
  const trusted = done.filter((a) => a.final_trust_score != null);
  const avgScore = scored.length ? Math.round(scored.reduce((s, a) => s + a.percentage!, 0) / scored.length) : null;
  const avgTrust = trusted.length ? Math.round(trusted.reduce((s, a) => s + a.final_trust_score!, 0) / trusted.length) : null;

  const resumable = exams.data?.find((e) => e.in_progress_attempt_id);
  const open = (exams.data ?? []).filter((e) => e.status === "active" && e.window === "open" && e.attempts_left > 0 && !e.in_progress_attempt_id);
  const next = resumable ?? open[0];

  return (
    <Page>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Kicker>{rollNumber(user?.id)}</Kicker>
          <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">
            {greeting()}, <span className="pencil-mark">{user?.first_name}</span>.
          </h1>
        </div>
        <Button href="/learn/courses" variant="outline" icon={<BookOpen className="h-4 w-4" />}>Browse courses</Button>
      </div>

      {user && !user.id_photo_url && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-pencil-300 bg-pencil-50 p-5">
          <div className="flex items-start gap-3">
            <ScanFace className="mt-0.5 h-5 w-5 shrink-0 text-pencil-700" />
            <div>
              <p className="font-semibold text-ink">Set up Face ID before your first proctored exam</p>
              <p className="text-sm text-ink-2">It takes one photo. Check-in is then matched against it automatically.</p>
            </div>
          </div>
          <Button href="/profile" variant="ink" size="sm">Set up now</Button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        {/* Up next */}
        <div className="relative overflow-hidden rounded-[28px] bg-pine-900 p-7 text-white shadow-[var(--shadow-lift)]">
          <div className="absolute inset-0 opacity-[0.13] [background-image:radial-gradient(circle,#fff_1px,transparent_1.4px)] [background-size:20px_20px]" />
          <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-pine-500/40 blur-3xl" />
          <div className="relative">
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-pencil-300">{resumable ? "In progress" : "Up next"}</p>
            {exams.isPending ? (
              <div className="mt-4 space-y-3">
                <div className="h-8 w-2/3 animate-pulse rounded-lg bg-white/15" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-white/10" />
              </div>
            ) : next ? (
              <>
                <h2 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">{next.title}</h2>
                <p className="mt-1 text-pine-200">{next.course_title}</p>
                <div className="mt-5 flex flex-wrap gap-2 text-[13px]">
                  <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1"><Clock className="h-3.5 w-3.5" /> {next.duration_minutes} min</span>
                  <span className="rounded-full bg-white/10 px-3 py-1">{next.question_count} questions</span>
                  {next.is_proctored && <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1"><ShieldCheck className="h-3.5 w-3.5" /> Proctored</span>}
                </div>
                <div className="mt-7">
                  <Button
                    href={resumable ? `/exam/${resumable.in_progress_attempt_id}` : `/learn/exams/${next.id}`}
                    variant="pencil"
                    size="lg"
                    icon={<Play className="h-4 w-4" />}
                  >
                    {resumable ? "Resume exam" : "Start check-in"}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight">No exams waiting.</h2>
                <p className="mt-1 max-w-sm text-pine-200">When an educator publishes an exam in one of your courses, it shows up here.</p>
                <div className="mt-7">
                  <Button href="/learn/courses" variant="pencil">Find a course</Button>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <StatTile label="Exams taken" value={done.length} icon={<ClipboardCheck className="h-4 w-4" />} />
          <StatTile label="Avg score" value={avgScore != null ? `${avgScore}%` : "–"} icon={<Trophy className="h-4 w-4" />} tone="pencil" />
          <StatTile label="Avg trust" value={avgTrust ?? "–"} sub="out of 100" icon={<ShieldCheck className="h-4 w-4" />} tone={avgTrust != null && avgTrust < 60 ? "signal" : "pine"} />
          <StatTile label="Courses" value={courses.data?.length ?? "–"} icon={<BookOpen className="h-4 w-4" />} tone="sky" />
        </div>
      </div>

      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-2xl font-semibold tracking-tight">Your courses</h2>
          <Link href="/learn/courses" className="flex items-center gap-1 text-sm font-semibold text-pine-600 hover:text-pine-700">All courses <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
        <QueryView query={courses} loader="cards">
          {(list) =>
            list.length === 0 ? (
              <EmptyState icon={<BookOpen className="h-5 w-5" />} title="You haven't joined a course yet" body="Enrol in a course to see its lessons and exams." action={<Button href="/learn/courses">Browse courses</Button>} />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {list.slice(0, 3).map((c) => (
                  <Link key={c.id} href={`/learn/courses/${c.id}`}>
                    <Card lift className="overflow-hidden">
                      <CourseCover id={c.id} title={c.title} url={c.thumbnail_url} className="h-28" />
                      <div className="p-4">
                        <p className="font-display text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{c.title}</p>
                        <p className="mt-0.5 text-sm text-ink-3">{c.educator_name} · {c.lesson_count} lessons</p>
                      </div>
                    </Card>
                  </Link>
                ))}
              </div>
            )
          }
        </QueryView>
      </section>

      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-2xl font-semibold tracking-tight">Recent results</h2>
          <Link href="/learn/results" className="flex items-center gap-1 text-sm font-semibold text-pine-600 hover:text-pine-700">All results <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
        <QueryView query={attempts} loader="rows">
          {(list) =>
            list.length === 0 ? (
              <EmptyState icon={<Trophy className="h-5 w-5" />} title="No results yet" body="Your scorecards appear here after you submit an exam." />
            ) : (
              <div className="grid gap-2.5">
                {list.slice(0, 4).map((a) => (
                  <Link
                    key={a.attempt_id}
                    href={a.status === "in_progress" ? `/exam/${a.attempt_id}` : `/learn/results/${a.attempt_id}`}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface px-4 py-3 transition-colors hover:border-line-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink">{a.exam_title}</p>
                      <p className="text-xs text-ink-3">Attempt {a.attempt_number} · {timeAgo(a.started_at)}</p>
                    </div>
                    {a.is_flagged && <Badge tone="signal" dot>Flagged</Badge>}
                    {a.is_proctored && <TrustBadge score={a.final_trust_score} />}
                    {a.status === "in_progress" ? <StatusBadge status="in_progress" /> : (
                      <span className="w-14 text-right font-mono text-sm font-semibold text-ink">{a.percentage != null ? `${Math.round(a.percentage)}%` : "–"}</span>
                    )}
                  </Link>
                ))}
              </div>
            )
          }
        </QueryView>
      </section>
    </Page>
  );
}
