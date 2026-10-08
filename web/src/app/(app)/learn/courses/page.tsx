"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, Search, Users } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/avatar";
import { CourseCover } from "@/components/bits";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, Input, PageHeader, Tabs } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { Course } from "@/lib/types";

export default function LearnerCourses() {
  const [tab, setTab] = useState<"mine" | "browse">("mine");
  const [q, setQ] = useState("");
  const queryClient = useQueryClient();
  const all = useQuery({ queryKey: ["courses"], queryFn: () => api.get<Course[]>("/courses/?limit=100") });

  const enrol = useMutation({
    mutationFn: (id: string) => api.post(`/courses/${id}/enroll`),
    onSuccess: () => {
      toast.success("Enrolled. The course is in My courses.");
      for (const key of ["courses", "enrolled-courses", "learner-exams"]) queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => toast.error(e.message),
  });

  const mine = useMemo(() => (all.data ?? []).filter((c) => c.is_enrolled), [all.data]);
  const list = useMemo(() => {
    const source = tab === "mine" ? mine : (all.data ?? []);
    const needle = q.trim().toLowerCase();
    return needle ? source.filter((c) => `${c.title} ${c.description ?? ""} ${c.educator_name ?? ""}`.toLowerCase().includes(needle)) : source;
  }, [tab, mine, all.data, q]);

  return (
    <Page>
      <PageHeader kicker="Courses" title="Learn, then prove it" sub="Each course carries its own lessons and exams. Enrol to unlock both." />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[{ value: "mine", label: "My courses", badge: mine.length }, { value: "browse", label: "Browse all", badge: all.data?.length ?? 0 }]}
        />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
          <Input className="pl-10" placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search courses" />
        </div>
      </div>

      <QueryView query={all} loader="cards">
        {() =>
          list.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-5 w-5" />}
              title={q ? "No courses match that search" : tab === "mine" ? "You haven't joined a course yet" : "No courses are published yet"}
              body={tab === "mine" && !q ? "Browse the catalogue and enrol to get started." : undefined}
              action={tab === "mine" && !q ? <Button onClick={() => setTab("browse")}>Browse all courses</Button> : undefined}
            />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((c) => (
                <Card key={c.id} lift className="flex flex-col overflow-hidden">
                  <Link href={`/learn/courses/${c.id}`} className="block">
                    <CourseCover id={c.id} title={c.title} url={c.thumbnail_url} className="h-36" />
                  </Link>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {c.is_enrolled && <Badge tone="pine"><Check className="h-3 w-3" /> Enrolled</Badge>}
                      <Badge>{c.is_paid ? `${c.currency} ${c.price}` : "Free"}</Badge>
                    </div>
                    <Link href={`/learn/courses/${c.id}`} className="font-display text-xl font-semibold leading-snug tracking-tight hover:text-pine-700 [overflow-wrap:anywhere]">
                      {c.title}
                    </Link>
                    <p className="mt-1.5 line-clamp-2 flex-1 text-sm leading-relaxed text-ink-2">{c.description || "No description yet."}</p>
                    <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
                      <span className="flex min-w-0 items-center gap-2">
                        <Avatar url={c.educator_avatar_url} name={c.educator_name ?? "Educator"} size={28} />
                        <span className="truncate text-[13px] font-medium text-ink-2">{c.educator_name}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-xs text-ink-3"><Users className="h-3.5 w-3.5" /> {c.total_enrollments}</span>
                    </div>
                    <div className="mt-4">
                      {c.is_enrolled ? (
                        <Button href={`/learn/courses/${c.id}`} variant="soft" className="w-full">Open course</Button>
                      ) : (
                        <Button className="w-full" loading={enrol.isPending && enrol.variables === c.id} onClick={() => enrol.mutate(c.id)}>Enrol</Button>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )
        }
      </QueryView>
    </Page>
  );
}
