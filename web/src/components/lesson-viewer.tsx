"use client";

import { ExternalLink, FileText, Link2, Lock, PlayCircle } from "lucide-react";
import { assetUrl } from "@/lib/api";
import { Button } from "@/components/ui/button";
import type { Lesson } from "@/lib/types";

export const LESSON_ICON = { video: PlayCircle, document: FileText, link: Link2 } as const;

function youtubeId(url: string) {
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
  return m?.[1] ?? null;
}

export function LessonViewer({ lesson }: { lesson: Lesson | null }) {
  if (!lesson) {
    return (
      <div className="dot-grid grid aspect-video place-items-center rounded-[22px] border border-dashed border-line-2 bg-surface/60 text-center">
        <p className="px-6 text-sm text-ink-3">Pick a lesson from the outline to start.</p>
      </div>
    );
  }
  if (lesson.is_locked || !lesson.content_url) {
    return (
      <div className="grid aspect-video place-items-center rounded-[22px] bg-pine-900 text-center text-white">
        <div className="px-6">
          <Lock className="mx-auto h-8 w-8 text-pencil-300" />
          <p className="mt-3 font-display text-2xl font-semibold">Enrol to unlock this lesson</p>
          <p className="mt-1 text-sm text-pine-200">Lessons marked “Preview” are open to everyone.</p>
        </div>
      </div>
    );
  }

  const url = assetUrl(lesson.content_url)!;
  const yt = youtubeId(url);
  if (yt) {
    return (
      <div className="aspect-video overflow-hidden rounded-[22px] border border-line bg-ink shadow-[var(--shadow-lift)]">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${yt}`}
          title={lesson.title}
          className="h-full w-full"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
    );
  }
  if (lesson.content_type === "video" && /\.(mp4|webm|mov)(\?|$)/i.test(url)) {
    return <video src={url} controls className="aspect-video w-full rounded-[22px] border border-line bg-ink shadow-[var(--shadow-lift)]" />;
  }
  if (/\.pdf(\?|$)/i.test(url)) {
    return <iframe src={url} title={lesson.title} className="h-[70dvh] w-full rounded-[22px] border border-line bg-surface shadow-[var(--shadow-soft)]" />;
  }
  const Icon = LESSON_ICON[lesson.content_type];
  return (
    <div className="grid aspect-video place-items-center rounded-[22px] border border-line bg-surface text-center shadow-[var(--shadow-soft)]">
      <div className="px-6">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-pine-50 text-pine-600"><Icon className="h-6 w-6" /></span>
        <p className="mt-4 font-display text-2xl font-semibold [overflow-wrap:anywhere]">{lesson.title}</p>
        <p className="mt-1 max-w-sm text-sm text-ink-3 [overflow-wrap:anywhere]">{url}</p>
        <a href={url} target="_blank" rel="noreferrer" className="mt-5 inline-block">
          <Button iconRight={<ExternalLink className="h-4 w-4" />}>Open resource</Button>
        </a>
      </div>
    </div>
  );
}
