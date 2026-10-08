"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Trophy } from "lucide-react";
import Link from "next/link";
import { StatusBadge, TrustBadge } from "@/components/bits";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, PageHeader, Ring } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { AttemptSummary } from "@/lib/types";
import { formatDate, formatDuration } from "@/lib/utils";

export default function Results() {
  const attempts = useQuery({ queryKey: ["learner-attempts"], queryFn: () => api.get<AttemptSummary[]>("/learner/attempts") });
  return (
    <Page width="max-w-5xl">
      <PageHeader kicker="Results" title="Your scorecards" sub="Every attempt, with its score, time and proctoring trust score." />
      <QueryView query={attempts} loader="rows">
        {(list) =>
          list.length === 0 ? (
            <EmptyState icon={<Trophy className="h-5 w-5" />} title="No attempts yet" body="Take an exam and your scorecard lands here." action={<Button href="/learn/exams">Go to exams</Button>} />
          ) : (
            <div className="grid gap-3">
              {list.map((a) => {
                const live = a.status === "in_progress";
                return (
                  <Link
                    key={a.attempt_id}
                    href={live ? `/exam/${a.attempt_id}` : `/learn/results/${a.attempt_id}`}
                    className="group flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[22px] border border-line bg-surface p-4 shadow-[var(--shadow-soft)] transition-[border-color,transform] hover:-translate-y-0.5 hover:border-line-2 sm:p-5"
                  >
                    <Ring value={a.percentage ?? 0} size={62} stroke={6} color={a.is_passed === false ? "var(--signal-500)" : "var(--pine-500)"}>
                      <span className="font-mono text-sm font-semibold">{a.percentage != null ? Math.round(a.percentage) : "–"}</span>
                    </Ring>
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="truncate font-display text-xl font-semibold tracking-tight">{a.exam_title}</p>
                      <p className="text-[13px] text-ink-3">Attempt {a.attempt_number} · {formatDate(a.started_at)} · {formatDuration(a.time_taken_seconds)}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {live ? <StatusBadge status="in_progress" /> : a.is_passed === true ? <Badge tone="pine" dot>Passed</Badge> : a.is_passed === false ? <Badge tone="signal" dot>Not passed</Badge> : <StatusBadge status={a.status} />}
                      {a.is_proctored && <TrustBadge score={a.final_trust_score} />}
                      {a.is_flagged && <Badge tone="signal">Flagged</Badge>}
                    </div>
                    <ChevronRight className="h-5 w-5 text-ink-3 transition-transform group-hover:translate-x-1" />
                  </Link>
                );
              })}
            </div>
          )
        }
      </QueryView>
    </Page>
  );
}
