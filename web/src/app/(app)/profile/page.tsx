"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { BadgeCheck, Camera, ImageUp, KeyRound, ScanFace, ShieldAlert, Sparkles } from "lucide-react";
import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarGlyph, AVATARS, presetOf } from "@/components/avatar";
import { PageLoading } from "@/components/brand/loaders";
import { Mark } from "@/components/brand/logo";
import { CameraCapture } from "@/components/camera";
import { Page } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Badge, Card, FieldError, Input, Kicker, Label, Modal, PasswordInput, Textarea } from "@/components/ui/primitives";
import { api, assetUrl } from "@/lib/api";
import type { AttemptSummary, EducatorOverview, User } from "@/lib/types";
import { cn, formatDate, rollNumber, SPRING } from "@/lib/utils";
import { useAuth } from "@/providers/auth";

const ROLE_TITLE = { learner: "Candidate", educator: "Educator", admin: "Administrator" } as const;

/** Pseudo-barcode derived from the roll number, so each card looks individually issued. */
function Barcode({ seed }: { seed: string }) {
  const bars = Array.from(seed.replace(/\W/g, "").repeat(4).slice(0, 34)).map((ch, i) => ((ch.charCodeAt(0) + i * 7) % 4) + 1);
  return (
    <div className="flex h-9 items-stretch gap-[2px]" aria-hidden>
      {bars.map((w, i) => (
        <span key={i} className="bg-ink" style={{ width: w, opacity: i % 5 === 0 ? 0.55 : 1 }} />
      ))}
    </div>
  );
}

/** The candidate's hall ticket. Tilts toward the pointer like a card held in the hand. */
function IdCard({ user, stats }: { user: User; stats: { label: string; value: string }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rotateX = useSpring(useTransform(my, [0, 1], [9, -9]), { stiffness: 220, damping: 22 });
  const rotateY = useSpring(useTransform(mx, [0, 1], [-11, 11]), { stiffness: 220, damping: 22 });
  const sheenX = useTransform(mx, [0, 1], ["0%", "100%"]);
  const name = `${user.first_name} ${user.last_name}`;
  const roll = rollNumber(user.id);

  return (
    <div style={{ perspective: 1200 }} className="mx-auto w-full max-w-[400px]">
      <motion.div
        ref={ref}
        onPointerMove={(e) => {
          const r = ref.current!.getBoundingClientRect();
          mx.set((e.clientX - r.left) / r.width);
          my.set((e.clientY - r.top) / r.height);
        }}
        onPointerLeave={() => {
          mx.set(0.5);
          my.set(0.5);
        }}
        initial={{ opacity: 0, scale: 0.9, rotateX: 18 }}
        animate={{ opacity: 1, scale: 1, rotateX: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
        className="relative overflow-hidden rounded-[28px] border border-line bg-surface shadow-[var(--shadow-lift)]"
      >
        {/* Lanyard slot */}
        <div className="absolute left-1/2 top-3 z-10 h-2 w-14 -translate-x-1/2 rounded-full bg-bg shadow-[inset_0_1px_2px_rgb(14_31_25/0.2)]" />

        <div className="relative bg-pine-900 px-6 pb-16 pt-9">
          <div className="absolute inset-0 opacity-[0.14] [background-image:radial-gradient(circle,#fff_1px,transparent_1.4px)] [background-size:18px_18px]" />
          <div className="relative flex items-center justify-between">
            <span className="flex items-center gap-2">
              <Mark className="h-7 w-7" />
              <span className="font-display text-lg font-bold text-white">AcademiQ</span>
            </span>
            <span className="rounded-full border border-white/20 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.18em] text-pencil-300">
              {ROLE_TITLE[user.role]}
            </span>
          </div>
          <p className="relative mt-5 font-mono text-[10px] uppercase tracking-[0.24em] text-pine-200">Hall ticket</p>
        </div>

        <div className="relative px-6 pb-6">
          <div className="-mt-12 flex items-end justify-between" style={{ transform: "translateZ(36px)" }}>
            <Avatar url={user.avatar_url} name={name} size={104} rounded="rounded-[22px]" className="shadow-[var(--shadow-lift)] ring-4 ring-surface" />
            {user.role === "learner" &&
              (user.id_photo_url ? (
                <Badge tone="pine"><BadgeCheck className="h-3.5 w-3.5" /> Face ID on file</Badge>
              ) : (
                <Badge tone="pencil"><ShieldAlert className="h-3.5 w-3.5" /> Face ID not set</Badge>
              ))}
          </div>

          <h2 className="mt-4 font-display text-[28px] font-semibold leading-tight tracking-tight text-ink [overflow-wrap:anywhere]">{name}</h2>
          <p className="text-sm text-ink-2 [overflow-wrap:anywhere]">{user.institution || user.email}</p>

          <dl className="mt-5 grid grid-cols-3 gap-2">
            {stats.map((s) => (
              <div key={s.label} className="rounded-2xl bg-surface-2 px-3 py-2.5">
                <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-3">{s.label}</dt>
                <dd className="mt-0.5 font-display text-xl font-semibold text-ink">{s.value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-5 flex items-end justify-between border-t border-dashed border-line-2 pt-4">
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-ink-3">Roll no.</p>
              <p className="font-mono text-[15px] font-semibold tracking-wider text-ink">{roll}</p>
              <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.2em] text-ink-3">Issued {formatDate(user.created_at, false)}</p>
            </div>
            <Barcode seed={roll} />
          </div>
        </div>

        {/* Sheen that follows the pointer */}
        <motion.div
          className="pointer-events-none absolute inset-y-0 w-1/2 -translate-x-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent"
          style={{ left: sheenX }}
        />
      </motion.div>
    </div>
  );
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

function ProfileInner() {
  const { user, setUser } = useAuth();
  const welcome = useSearchParams().get("welcome");
  const fileRef = useRef<HTMLInputElement>(null);
  const [faceOpen, setFaceOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [form, setForm] = useState({
    first_name: user?.first_name ?? "", last_name: user?.last_name ?? "",
    institution: user?.institution ?? "", bio: user?.bio ?? "",
  });
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [pwError, setPwError] = useState<string | null>(null);

  const attempts = useQuery({ queryKey: ["learner-attempts"], queryFn: () => api.get<AttemptSummary[]>("/learner/attempts"), enabled: user?.role === "learner" });
  const overview = useQuery({ queryKey: ["educator-overview"], queryFn: () => api.get<EducatorOverview>("/educator/overview"), enabled: user?.role === "educator" });

  const save = useMutation({
    mutationFn: (body: Partial<User>) => api.patch<User>("/users/profile", body),
    onSuccess: (u) => {
      setUser(u);
      toast.success("Profile saved");
    },
    onError: (e) => toast.error(e.message),
  });
  const uploadAvatar = useMutation({
    mutationFn: (image_base64: string) => api.post<User>("/users/profile/avatar", { image_base64 }),
    onSuccess: (u) => {
      setUser(u);
      toast.success("Photo updated");
    },
    onError: (e) => toast.error(e.message),
  });
  const enrolFace = useMutation({
    mutationFn: (image_base64: string) => api.post<User>("/users/profile/face-id", { image_base64 }),
    onSuccess: (u) => {
      setUser(u);
      setFaceOpen(false);
      toast.success("Face ID saved. You're ready for proctored exams.");
    },
    onError: (e) => toast.error(e.message),
  });
  const changePw = useMutation({
    mutationFn: () => api.post("/users/profile/password", pw),
    onSuccess: () => {
      setPwOpen(false);
      setPw({ current_password: "", new_password: "" });
      toast.success("Password updated");
    },
    onError: (e) => setPwError(e.message),
  });

  if (!user) return null;

  const done = (attempts.data ?? []).filter((a) => a.status !== "in_progress");
  const scored = done.filter((a) => a.percentage != null);
  const trusted = done.filter((a) => a.final_trust_score != null);
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const stats =
    user.role === "learner"
      ? [
          { label: "Exams", value: String(done.length) },
          { label: "Avg score", value: avg(scored.map((a) => a.percentage!)) != null ? `${avg(scored.map((a) => a.percentage!))}%` : "–" },
          { label: "Trust", value: avg(trusted.map((a) => a.final_trust_score!)) != null ? String(avg(trusted.map((a) => a.final_trust_score!))) : "–" },
        ]
      : user.role === "educator"
        ? [
            { label: "Courses", value: String(overview.data?.courses ?? "–") },
            { label: "Exams", value: String(overview.data?.exams ?? "–") },
            { label: "Learners", value: String(overview.data?.learners ?? "–") },
          ]
        : [
            { label: "Access", value: "Full" },
            { label: "Role", value: "Admin" },
            { label: "Status", value: "Live" },
          ];

  const activePreset = presetOf(user.avatar_url)?.id;
  const dirty = form.first_name !== user.first_name || form.last_name !== user.last_name || form.institution !== (user.institution ?? "") || form.bio !== (user.bio ?? "");

  return (
    <Page>
      {welcome && (
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="mb-8 flex items-start gap-3 rounded-[22px] border border-pencil-100 bg-pencil-50 p-5">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-pencil-700" />
          <div>
            <p className="font-semibold text-ink">Welcome to AcademiQ, {user.first_name}.</p>
            <p className="text-sm text-ink-2">Pick an avatar and set up Face ID now, so check-in before your first proctored exam takes seconds.</p>
          </div>
        </motion.div>
      )}

      <div className="grid gap-10 lg:grid-cols-[400px_1fr] lg:gap-12">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <IdCard user={user} stats={stats} />
          <p className="mt-4 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">Move your pointer over the card</p>
        </div>

        <div className="min-w-0 space-y-6">
          <div>
            <Kicker>Your profile</Kicker>
            <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">How you appear</h1>
          </div>

          <Card className="p-6">
            <h2 className="font-display text-xl font-semibold">Picture</h2>
            <p className="mt-1 text-sm text-ink-2">Choose a character or upload a photo. This is only for display.</p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {AVATARS.map((a) => (
                <button
                  key={a.id}
                  onClick={() => save.mutate({ avatar_url: `preset:${a.id}` })}
                  aria-label={`Use the ${a.id} avatar`}
                  aria-pressed={activePreset === a.id}
                  className="relative h-14 w-14 overflow-hidden rounded-2xl transition-transform duration-200 hover:scale-110"
                >
                  <AvatarGlyph preset={a} className="h-full w-full" />
                  {activePreset === a.id && <motion.span layoutId="avatar-pick" transition={SPRING} className="absolute inset-0 rounded-2xl ring-[3px] ring-inset ring-pine-600" />}
                </button>
              ))}
              <button
                onClick={() => fileRef.current?.click()}
                className={cn("grid h-14 w-14 place-items-center rounded-2xl border border-dashed border-line-2 text-ink-3 transition-colors hover:border-pine-500 hover:text-pine-600", uploadAvatar.isPending && "animate-pulse")}
                aria-label="Upload a photo"
              >
                <ImageUp className="h-5 w-5" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png"
                hidden
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  if (file.size > 5 * 1024 * 1024) return void toast.error("Choose a photo under 5 MB.");
                  uploadAvatar.mutate(await readFile(file));
                }}
              />
            </div>
          </Card>

          {user.role === "learner" && (
            <Card className={cn("p-6", !user.id_photo_url && "border-pencil-300 bg-pencil-50/60")}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 gap-4">
                  {user.id_photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={assetUrl(user.id_photo_url)!} alt="Your Face ID reference photo" className="h-20 w-20 shrink-0 rounded-2xl object-cover ring-1 ring-ink/10" />
                  ) : (
                    <span className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-surface text-pencil-700 ring-1 ring-pencil-300">
                      <ScanFace className="h-8 w-8" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-semibold">Face ID</h2>
                    <p className="mt-1 max-w-md text-sm leading-relaxed text-ink-2">
                      {user.id_photo_url
                        ? "Before each proctored exam, a live photo is matched against this one to confirm it's you."
                        : "Proctored exams confirm your identity with a live photo. Save a reference photo now so check-in is instant."}
                    </p>
                  </div>
                </div>
                <Button variant={user.id_photo_url ? "outline" : "primary"} onClick={() => setFaceOpen(true)} icon={<Camera className="h-4 w-4" />}>
                  {user.id_photo_url ? "Retake" : "Set up Face ID"}
                </Button>
              </div>
            </Card>
          )}

          <Card className="p-6">
            <h2 className="font-display text-xl font-semibold">Details</h2>
            <form
              className="mt-4 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.first_name.trim() || !form.last_name.trim()) return void toast.error("Name can't be empty.");
                save.mutate(form);
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="fn">First name</Label>
                  <Input id="fn" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} />
                </div>
                <div>
                  <Label htmlFor="ln">Last name</Label>
                  <Input id="ln" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
                </div>
              </div>
              <div>
                <Label htmlFor="inst">Institution</Label>
                <Input id="inst" placeholder="College, school or organisation" value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="bio" hint={`${form.bio.length}/240`}>About</Label>
                <Textarea id="bio" maxLength={240} placeholder="A line or two about you" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button type="button" variant="ghost" onClick={() => setPwOpen(true)} icon={<KeyRound className="h-4 w-4" />}>
                  Change password
                </Button>
                <Button type="submit" disabled={!dirty} loading={save.isPending}>
                  Save changes
                </Button>
              </div>
            </form>
          </Card>
        </div>
      </div>

      <Modal open={faceOpen} onClose={() => setFaceOpen(false)} title="Set up Face ID" description="Look straight at the camera. Only you should be in the frame.">
        <CameraCapture onCapture={(shot) => enrolFace.mutate(shot)} busy={enrolFace.isPending} captureLabel={enrolFace.isPending ? "Checking photo" : "Save as Face ID"} />
      </Modal>

      <Modal open={pwOpen} onClose={() => setPwOpen(false)} title="Change password" size="sm">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setPwError(null);
            changePw.mutate();
          }}
        >
          <div>
            <Label htmlFor="cur">Current password</Label>
            <PasswordInput id="cur" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="new" hint="8+ chars, a capital, a number">New password</Label>
            <PasswordInput id="new" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} />
          </div>
          <FieldError>{pwError}</FieldError>
          <Button type="submit" className="w-full" loading={changePw.isPending}>
            Update password
          </Button>
        </form>
      </Modal>
    </Page>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <ProfileInner />
    </Suspense>
  );
}
