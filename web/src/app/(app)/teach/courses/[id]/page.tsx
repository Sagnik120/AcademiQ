"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FileUp, ImageUp, Plus, Rocket, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/avatar";
import { CourseCover, StatusBadge } from "@/components/bits";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { LESSON_ICON } from "@/components/lesson-viewer";
import { Button } from "@/components/ui/button";
import { Badge, Card, Input, Kicker, Label, Modal, Select, Switch, Tabs } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { Lesson, Outline, Section } from "@/lib/types";
import { timeAgo } from "@/lib/utils";

type Learner = { id: string; name: string; email: string; avatar_url: string | null; enrolled_at: string };

export default function CourseBuilder() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"content" | "learners">("content");
  const [sectionTitle, setSectionTitle] = useState("");
  const [lessonFor, setLessonFor] = useState<Section | null>(null);
  const [lesson, setLesson] = useState({ title: "", content_type: "video" as Lesson["content_type"], content_url: "", is_preview: false });
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const thumbRef = useRef<HTMLInputElement>(null);

  const outline = useQuery({ queryKey: ["outline", id], queryFn: () => api.get<Outline>(`/courses/${id}/outline`) });
  const learners = useQuery({ queryKey: ["course-learners", id], queryFn: () => api.get<Learner[]>(`/courses/educator/courses/${id}/learners`), enabled: tab === "learners" });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["outline", id] });
    queryClient.invalidateQueries({ queryKey: ["my-courses"] });
  };
  const fail = (e: Error) => toast.error(e.message);

  const addSection = useMutation({
    mutationFn: (order: number) => api.post(`/courses/educator/courses/${id}/sections`, { title: sectionTitle.trim(), order_index: order }),
    onSuccess: () => { setSectionTitle(""); refresh(); },
    onError: fail,
  });
  const addLesson = useMutation({
    mutationFn: () => api.post(`/courses/educator/courses/${id}/sections/${lessonFor!.id}/content`, {
      title: lesson.title.trim(), content_type: lesson.content_type, content_url: lesson.content_url.trim(),
      order_index: lessonFor!.contents.length, is_preview: lesson.is_preview,
    }),
    onSuccess: () => { setLessonFor(null); setLesson({ title: "", content_type: "video", content_url: "", is_preview: false }); refresh(); toast.success("Lesson added"); },
    onError: fail,
  });
  const removeLesson = useMutation({ mutationFn: (lessonId: string) => api.delete(`/courses/educator/courses/${id}/content/${lessonId}`), onSuccess: refresh, onError: fail });
  const removeSection = useMutation({ mutationFn: (sectionId: string) => api.delete(`/courses/educator/courses/${id}/sections/${sectionId}`), onSuccess: refresh, onError: fail });
  const publish = useMutation({
    mutationFn: () => api.post(`/courses/educator/courses/${id}/publish`),
    onSuccess: () => { refresh(); toast.success("Published. Learners can now find and join this course."); },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/courses/educator/courses/${id}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["my-courses"] }); toast.success("Course deleted"); router.replace("/teach/courses"); },
    onError: fail,
  });

  const upload = async (file: File, folder: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("folder", folder);
    return api.upload<{ url: string }>("/storage/upload", form);
  };

  return (
    <Page>
      <Link href="/teach/courses" className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Courses
      </Link>
      <QueryView query={outline}>
        {(data) => {
          const lessonCount = data.sections.reduce((n, s) => n + s.contents.length, 0);
          return (
            <>
              <div className="mb-7 grid gap-6 md:grid-cols-[240px_1fr]">
                <button onClick={() => thumbRef.current?.click()} className="group relative overflow-hidden rounded-[22px]" aria-label="Change cover image">
                  <CourseCover id={data.course.id} title={data.course.title} url={data.course.thumbnail_url} className="aspect-video w-full" />
                  <span className="absolute inset-0 grid place-items-center bg-ink/50 text-sm font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                    <span className="flex items-center gap-2"><ImageUp className="h-4 w-4" /> Change cover</span>
                  </span>
                </button>
                <input
                  ref={thumbRef} type="file" accept="image/*" hidden
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    try {
                      const { url } = await upload(file, "thumbnails");
                      await api.patch(`/courses/educator/courses/${id}`, { thumbnail_url: url });
                      refresh();
                    } catch (err) { fail(err as Error); }
                  }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2"><Kicker>Course builder</Kicker><StatusBadge status={data.course.status} /></div>
                  <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight [overflow-wrap:anywhere]">{data.course.title}</h1>
                  <p className="mt-1.5 text-ink-2">{data.course.description || "No description."}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {data.course.status !== "published" && (
                      <Button onClick={() => publish.mutate()} loading={publish.isPending} disabled={lessonCount === 0} icon={<Rocket className="h-4 w-4" />}>Publish course</Button>
                    )}
                    <Button href="/teach/exams" variant="outline">Set an exam for it</Button>
                    <Button variant="ghost" className="text-signal-700 hover:bg-signal-50 hover:text-signal-700" loading={remove.isPending} onClick={() => window.confirm("Delete this course? Learners will lose access.") && remove.mutate()} icon={<Trash2 className="h-4 w-4" />}>Delete</Button>
                  </div>
                  {data.course.status !== "published" && lessonCount === 0 && <p className="mt-2 text-xs text-ink-3">Add at least one lesson to publish.</p>}
                </div>
              </div>

              <Tabs className="mb-6" value={tab} onChange={setTab} items={[{ value: "content", label: "Lessons", badge: lessonCount }, { value: "learners", label: "Learners", badge: data.course.total_enrollments }]} />

              {tab === "content" && (
                <div className="space-y-4">
                  {data.sections.map((s, si) => (
                    <Card key={s.id} className="p-5">
                      <div className="flex items-center justify-between gap-3">
                        <h2 className="min-w-0 font-display text-xl font-semibold [overflow-wrap:anywhere]"><span className="mr-2 font-mono text-sm text-ink-3">{String(si + 1).padStart(2, "0")}</span>{s.title}</h2>
                        <div className="flex shrink-0 gap-1">
                          <Button size="sm" variant="soft" onClick={() => setLessonFor(s)} icon={<Plus className="h-3.5 w-3.5" />}>Lesson</Button>
                          <Button size="icon" variant="ghost" aria-label="Delete section" className="h-9 w-9 text-ink-3 hover:text-signal-700" onClick={() => window.confirm(`Delete "${s.title}" and its lessons?`) && removeSection.mutate(s.id)}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </div>
                      <div className="mt-3 grid gap-2">
                        {s.contents.length === 0 && <p className="rounded-xl border border-dashed border-line-2 px-4 py-5 text-center text-sm text-ink-3">No lessons yet.</p>}
                        {s.contents.map((l) => {
                          const Icon = LESSON_ICON[l.content_type];
                          return (
                            <div key={l.id} className="flex items-center gap-3 rounded-xl border border-line px-3.5 py-2.5">
                              <Icon className="h-4 w-4 shrink-0 text-pine-600" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold">{l.title}</p>
                                <p className="truncate text-xs text-ink-3">{l.content_url}</p>
                              </div>
                              {l.is_preview && <Badge tone="pencil">Free preview</Badge>}
                              <button aria-label={`Delete ${l.title}`} onClick={() => removeLesson.mutate(l.id)} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-signal-50 hover:text-signal-700"><Trash2 className="h-4 w-4" /></button>
                            </div>
                          );
                        })}
                      </div>
                    </Card>
                  ))}
                  <form
                    className="flex gap-2 rounded-[22px] border border-dashed border-line-2 bg-surface/60 p-4"
                    onSubmit={(e) => { e.preventDefault(); if (sectionTitle.trim()) addSection.mutate(data.sections.length); }}
                  >
                    <Input placeholder="New section title, e.g. Unit 1: Processes" value={sectionTitle} onChange={(e) => setSectionTitle(e.target.value)} aria-label="New section title" />
                    <Button type="submit" variant="ink" disabled={!sectionTitle.trim()} loading={addSection.isPending} icon={<Plus className="h-4 w-4" />}>Add section</Button>
                  </form>
                </div>
              )}

              {tab === "learners" && (
                <QueryView query={learners} loader="rows">
                  {(list) =>
                    list.length === 0 ? (
                      <p className="rounded-[22px] border border-dashed border-line-2 px-6 py-12 text-center text-ink-3"><Users className="mx-auto mb-3 h-6 w-6" />No one has enrolled yet.</p>
                    ) : (
                      <div className="grid gap-2.5">
                        {list.map((l) => (
                          <div key={l.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
                            <Avatar url={l.avatar_url} name={l.name} size={38} />
                            <div className="min-w-0 flex-1"><p className="truncate font-semibold">{l.name}</p><p className="truncate text-xs text-ink-3">{l.email}</p></div>
                            <span className="text-xs text-ink-3">Joined {timeAgo(l.enrolled_at)}</span>
                          </div>
                        ))}
                      </div>
                    )
                  }
                </QueryView>
              )}
            </>
          );
        }}
      </QueryView>

      <Modal open={!!lessonFor} onClose={() => setLessonFor(null)} title="Add a lesson" description={lessonFor ? `In “${lessonFor.title}”` : undefined}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!lesson.title.trim()) return void toast.error("Give the lesson a title.");
            if (!lesson.content_url.trim()) return void toast.error("Add a link or upload a file.");
            addLesson.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-[1fr_150px]">
            <div><Label htmlFor="lt">Title</Label><Input id="lt" autoFocus value={lesson.title} onChange={(e) => setLesson({ ...lesson, title: e.target.value })} /></div>
            <div>
              <Label htmlFor="lty">Type</Label>
              <Select id="lty" value={lesson.content_type} onChange={(e) => setLesson({ ...lesson, content_type: e.target.value as Lesson["content_type"] })}>
                <option value="video">Video</option><option value="document">Document</option><option value="link">Link</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="lu" hint="YouTube, PDF or any URL">Link</Label>
            <div className="flex gap-2">
              <Input id="lu" placeholder="https://" value={lesson.content_url} onChange={(e) => setLesson({ ...lesson, content_url: e.target.value })} />
              <Button type="button" variant="outline" loading={uploading} onClick={() => fileRef.current?.click()} icon={<FileUp className="h-4 w-4" />}>Upload</Button>
            </div>
            <input
              ref={fileRef} type="file" hidden accept=".pdf,.mp4,.webm,.mov,.png,.jpg,.jpeg,.ppt,.pptx,.doc,.docx"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setUploading(true);
                try {
                  const { url } = await upload(file, "lessons");
                  setLesson((l) => ({ ...l, content_url: url, title: l.title || file.name.replace(/\.[^.]+$/, "") }));
                  toast.success("File uploaded");
                } catch (err) { fail(err as Error); } finally { setUploading(false); }
              }}
            />
          </div>
          <Switch checked={lesson.is_preview} onChange={(v) => setLesson({ ...lesson, is_preview: v })} label="Free preview" description="Anyone can open this lesson before enrolling." />
          <Button type="submit" className="w-full" loading={addLesson.isPending}>Add lesson</Button>
        </form>
      </Modal>
    </Page>
  );
}
