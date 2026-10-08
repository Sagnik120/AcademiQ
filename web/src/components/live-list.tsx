"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Radio, Square, Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, Input, Label, Modal, PageHeader, Select } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { Course, LiveSession } from "@/lib/types";
import { timeAgo } from "@/lib/utils";

export function LiveList({ host }: { host: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", course_id: "" });
  const sessions = useQuery({ queryKey: ["live-sessions"], queryFn: () => api.get<LiveSession[]>("/live/sessions?active_only=true"), refetchInterval: 10_000 });
  const courses = useQuery({ queryKey: ["my-courses"], queryFn: () => api.get<Course[]>("/courses/educator/my-courses"), enabled: host });

  const create = useMutation({
    mutationFn: () => api.post<LiveSession>("/live/sessions", { title: form.title.trim(), course_id: form.course_id || null }),
    onSuccess: (s) => {
      queryClient.invalidateQueries({ queryKey: ["live-sessions"] });
      router.push(`/live/${s.room_id}`);
    },
    onError: (e) => toast.error(e.message),
  });
  const end = useMutation({
    mutationFn: (room: string) => api.patch(`/live/sessions/${room}/end`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["live-sessions"] }),
    onError: (e) => toast.error(e.message),
  });

  const startButton = host ? <Button onClick={() => setOpen(true)} icon={<Plus className="h-4 w-4" />}>Start a class</Button> : undefined;

  return (
    <Page>
      <PageHeader
        kicker="Live classes" title={host ? "Teach face to face" : "Join a live class"}
        sub={host ? "Open a room for a course. Enrolled learners see it and can join with camera and chat." : "Rooms opened by your educators appear here while they're live."}
        actions={startButton}
      />
      <QueryView query={sessions} loader="cards">
        {(list) =>
          list.length === 0 ? (
            <EmptyState icon={<Video className="h-5 w-5" />} title="No class is live right now" body={host ? "Start one and your learners can join in a click." : "This page refreshes on its own. Check back when your educator starts a class."} action={startButton} />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((s) => (
                <Card key={s.id} lift className="p-5">
                  <span className="inline-flex items-center gap-2 rounded-full bg-signal-50 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-signal-700">
                    <span className="animate-pulse-ring-signal h-2 w-2 rounded-full bg-signal-500" /> Live
                  </span>
                  <p className="mt-3 font-display text-xl font-semibold leading-snug tracking-tight [overflow-wrap:anywhere]">{s.title}</p>
                  <p className="mt-0.5 text-sm text-ink-3">{s.course_title ?? "Open room"} · {s.host_name}</p>
                  <p className="mt-1 text-xs text-ink-3">Started {timeAgo(s.created_at)}</p>
                  <div className="mt-4 flex gap-2">
                    <Button href={`/live/${s.room_id}`} className="flex-1" icon={<Radio className="h-4 w-4" />}>{host ? "Enter room" : "Join"}</Button>
                    {host && <Button variant="outline" size="icon" aria-label="End class" className="h-11 w-11" loading={end.isPending && end.variables === s.room_id} onClick={() => window.confirm("End this class for everyone?") && end.mutate(s.room_id)}><Square className="h-4 w-4" /></Button>}
                  </div>
                </Card>
              ))}
            </div>
          )
        }
      </QueryView>

      <Modal open={open} onClose={() => setOpen(false)} title="Start a live class" size="sm">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (form.title.trim().length < 3) return void toast.error("Give the class a title of at least 3 characters.");
            create.mutate();
          }}
        >
          <div><Label htmlFor="lt">Title</Label><Input id="lt" autoFocus placeholder="e.g. Doubt clearing: Unit 2" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div>
            <Label htmlFor="lc" hint="Who can see it">Course</Label>
            <Select id="lc" value={form.course_id} onChange={(e) => setForm({ ...form, course_id: e.target.value })}>
              <option value="">Open to everyone</option>
              {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </Select>
          </div>
          <Button type="submit" className="w-full" loading={create.isPending}>Go live</Button>
        </form>
      </Modal>
    </Page>
  );
}
