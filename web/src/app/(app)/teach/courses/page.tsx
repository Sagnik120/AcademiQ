"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { CourseCover, StatusBadge } from "@/components/bits";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, Input, Label, Modal, PageHeader, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { Course } from "@/lib/types";

export default function EducatorCourses() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", description: "" });
  const courses = useQuery({ queryKey: ["my-courses"], queryFn: () => api.get<Course[]>("/courses/educator/my-courses") });

  const create = useMutation({
    mutationFn: () => api.post<Course>("/courses/educator/courses", { title: form.title, description: form.description || null }),
    onSuccess: (c) => {
      queryClient.invalidateQueries({ queryKey: ["my-courses"] });
      toast.success("Course created. Add lessons, then publish.");
      router.push(`/teach/courses/${c.id}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const newButton = <Button onClick={() => setOpen(true)} icon={<Plus className="h-4 w-4" />}>New course</Button>;

  return (
    <Page>
      <PageHeader kicker="Courses" title="Your courses" sub="A course holds lessons and the exams that test them. Learners see it once it's published." actions={newButton} />
      <QueryView query={courses} loader="cards">
        {(list) =>
          list.length === 0 ? (
            <EmptyState icon={<BookOpen className="h-5 w-5" />} title="Create your first course" body="Exams belong to a course, so this is the place to start." action={newButton} />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((c) => (
                <Link key={c.id} href={`/teach/courses/${c.id}`}>
                  <Card lift className="h-full overflow-hidden">
                    <CourseCover id={c.id} title={c.title} url={c.thumbnail_url} className="h-32" />
                    <div className="p-5">
                      <StatusBadge status={c.status} />
                      <p className="mt-2.5 font-display text-xl font-semibold leading-snug tracking-tight [overflow-wrap:anywhere]">{c.title}</p>
                      <p className="mt-1 line-clamp-2 text-sm text-ink-2">{c.description || "No description yet."}</p>
                      <p className="mt-4 flex items-center gap-4 border-t border-line pt-3 text-xs text-ink-3">
                        <span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> {c.total_enrollments} enrolled</span>
                        <span>{c.lesson_count} lessons</span>
                      </p>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )
        }
      </QueryView>

      <Modal open={open} onClose={() => setOpen(false)} title="New course">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!form.title.trim()) return void toast.error("Give the course a title.");
            create.mutate();
          }}
        >
          <div>
            <Label htmlFor="title">Title</Label>
            <Input id="title" autoFocus placeholder="e.g. Operating Systems, Semester 4" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="desc" hint="Optional">What learners will get from it</Label>
            <Textarea id="desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <Button type="submit" className="w-full" loading={create.isPending}>Create course</Button>
        </form>
      </Modal>
    </Page>
  );
}
