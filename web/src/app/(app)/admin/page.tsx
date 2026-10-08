"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, BookOpen, ClipboardCheck, Flag, GraduationCap, Presentation, ShieldCheck, Users } from "lucide-react";
import { CountUp, StatTile } from "@/components/bits";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Card, PageHeader, ProgressBar } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { PlatformStats } from "@/lib/types";

export default function AdminHome() {
  const stats = useQuery({ queryKey: ["admin-stats"], queryFn: () => api.get<PlatformStats>("/admin/stats"), refetchInterval: 15_000 });
  return (
    <Page>
      <PageHeader kicker="Administration" title="Platform at a glance" sub="Live counts across accounts, courses, exams and proctoring." actions={<Button href="/admin/users" variant="outline" icon={<Users className="h-4 w-4" />}>Manage people</Button>} />
      <QueryView query={stats}>
        {(s) => {
          const people = Math.max(1, s.total_users);
          const mix = [
            { label: "Candidates", value: s.total_learners, icon: GraduationCap, tone: "pine" as const },
            { label: "Educators", value: s.total_educators, icon: Presentation, tone: "pencil" as const },
            { label: "Admins", value: s.total_admins, icon: ShieldCheck, tone: "signal" as const },
          ];
          return (
            <>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <StatTile label="People" value={<CountUp to={s.total_users} />} icon={<Users className="h-4 w-4" />} />
                <StatTile label="Courses" value={<CountUp to={s.total_courses} />} icon={<BookOpen className="h-4 w-4" />} tone="sky" />
                <StatTile label="Exams" value={<CountUp to={s.total_exams} />} icon={<ClipboardCheck className="h-4 w-4" />} tone="pencil" />
                <StatTile label="Attempts" value={<CountUp to={s.total_exam_attempts} />} icon={<Activity className="h-4 w-4" />} />
              </div>
              <div className="mt-5 grid gap-5 lg:grid-cols-2">
                <Card className="p-6">
                  <h2 className="font-display text-xl font-semibold">Who&apos;s on the platform</h2>
                  <div className="mt-5 space-y-5">
                    {mix.map((m) => (
                      <div key={m.label}>
                        <div className="mb-1.5 flex items-center justify-between text-sm">
                          <span className="flex items-center gap-2 font-semibold"><m.icon className="h-4 w-4 text-ink-3" /> {m.label}</span>
                          <span className="font-mono font-semibold">{m.value} <span className="text-ink-3">· {Math.round((m.value / people) * 100)}%</span></span>
                        </div>
                        <ProgressBar value={(m.value / people) * 100} tone={m.tone} />
                      </div>
                    ))}
                  </div>
                </Card>
                <Card className="p-6">
                  <h2 className="font-display text-xl font-semibold">Proctoring</h2>
                  <div className="mt-5 grid grid-cols-2 gap-4">
                    <div className="rounded-2xl bg-pine-50 p-5">
                      <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-pine-700"><span className="animate-pulse-ring h-2 w-2 rounded-full bg-pine-500" /> Sessions open</p>
                      <p className="mt-2 font-display text-5xl font-semibold tracking-tight"><CountUp to={s.active_proctor_sessions} /></p>
                    </div>
                    <div className="rounded-2xl bg-signal-50 p-5">
                      <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-signal-700"><Flag className="h-3 w-3" /> Flagged</p>
                      <p className="mt-2 font-display text-5xl font-semibold tracking-tight"><CountUp to={s.flagged_proctor_sessions} /></p>
                    </div>
                  </div>
                  <p className="mt-4 text-sm text-ink-3">A session is flagged when its trust score drops below 60. Educators review each one.</p>
                </Card>
              </div>
            </>
          );
        }}
      </QueryView>
    </Page>
  );
}
