"use client";

import { useQuery } from "@tanstack/react-query";
import { BookOpen, ClipboardCheck, FileQuestion, Flag, PenLine, Plus, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { StatTile, StatusBadge, TrustBadge } from "@/components/bits";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, Kicker } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { EducatorOverview } from "@/lib/types";
import { timeAgo } from "@/lib/utils";
import { useAuth } from "@/providers/auth";

const ACTIONS = [
  { href: "/teach/generate", icon: Sparkles, title: "Generate questions", body: "Turn notes or a PDF into a reviewed question set." },
  { href: "/teach/exams", icon: ClipboardCheck, title: "Set an exam", body: "Pick questions, set the timer, switch on proctoring." },
  { href: "/teach/courses", icon: BookOpen, title: "Build a course", body: "Add sections and lessons, then publish." },
];

export default function EducatorHome() {
  const { user } = useAuth();
  const overview = useQuery({ queryKey: ["educator-overview"], queryFn: () => api.get<EducatorOverview>("/educator/overview") });

  return (
    <Page>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Kicker>Educator studio</Kicker>
          <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">
            Hello, <span className="pencil-mark">{user?.first_name}</span>.
          </h1>
        </div>
        <Button href="/teach/exams" icon={<Plus className="h-4 w-4" />}>New exam</Button>
      </div>

      <QueryView query={overview}>
        {(o) => (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatTile label="Learners" value={o.learners} icon={<Users className="h-4 w-4" />} sub={`across ${o.courses} ${o.courses === 1 ? "course" : "courses"}`} />
              <StatTile label="Attempts" value={o.attempts} icon={<ClipboardCheck className="h-4 w-4" />} tone="sky" sub={o.average_percentage != null ? `avg score ${o.average_percentage}%` : "no scores yet"} />
              <StatTile label="Flagged" value={o.flagged_attempts} icon={<Flag className="h-4 w-4" />} tone={o.flagged_attempts ? "signal" : "pine"} sub="need a human look" />
              <StatTile label="To grade" value={o.pending_grading} icon={<PenLine className="h-4 w-4" />} tone={o.pending_grading ? "pencil" : "pine"} sub="written answers waiting" />
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {ACTIONS.map((a) => (
                <Link key={a.href} href={a.href}>
                  <Card lift className="h-full p-5">
                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-pine-50 text-pine-600"><a.icon className="h-5 w-5" /></span>
                    <p className="mt-4 font-display text-xl font-semibold tracking-tight">{a.title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-ink-2">{a.body}</p>
                  </Card>
                </Link>
              ))}
            </div>

            <section className="mt-10">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-2xl font-semibold tracking-tight">Latest attempts</h2>
                <span className="flex items-center gap-1.5 text-sm text-ink-3"><FileQuestion className="h-4 w-4" /> {o.questions} questions in your bank</span>
              </div>
              {o.recent_attempts.length === 0 ? (
                <EmptyState icon={<ClipboardCheck className="h-5 w-5" />} title="No attempts yet" body="Once learners take your exams, their attempts appear here with scores and trust scores." />
              ) : (
                <div className="grid gap-2.5">
                  {o.recent_attempts.map((a) => (
                    <Link key={a.attempt_id} href={`/teach/exams/${a.exam_id}/attempts/${a.attempt_id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface px-4 py-3 transition-colors hover:border-line-2">
                      <Avatar url={a.learner_avatar_url} name={a.learner_name} size={38} />
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="truncate font-semibold">{a.learner_name}</p>
                        <p className="truncate text-xs text-ink-3">{a.exam_title} · {timeAgo(a.started_at)}</p>
                      </div>
                      {a.is_flagged && <Badge tone="signal" dot>Flagged</Badge>}
                      <TrustBadge score={a.final_trust_score} />
                      {a.status === "in_progress" ? <StatusBadge status="in_progress" /> : <span className="w-12 text-right font-mono text-sm font-semibold">{a.percentage != null ? `${Math.round(a.percentage)}%` : "–"}</span>}
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </QueryView>
    </Page>
  );
}
