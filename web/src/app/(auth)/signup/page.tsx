"use client";

import { ArrowRight, Check, GraduationCap, Presentation } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label, PasswordInput } from "@/components/ui/primitives";
import { cn, SPRING, ZOOM } from "@/lib/utils";
import { HOME, useAuth } from "@/providers/auth";

const ROLES = [
  { value: "learner" as const, label: "I'm taking exams", sub: "Candidate", icon: GraduationCap },
  { value: "educator" as const, label: "I'm setting exams", sub: "Educator", icon: Presentation },
];

const RULES = [
  { label: "8+ characters", test: (p: string) => p.length >= 8 },
  { label: "One capital letter", test: (p: string) => /[A-Z]/.test(p) },
  { label: "One number", test: (p: string) => /[0-9]/.test(p) },
];

export default function SignupPage() {
  const { register, user, loading } = useAuth();
  const router = useRouter();
  const [role, setRole] = useState<"learner" | "educator">("learner");
  const [form, setForm] = useState({ first_name: "", last_name: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user && !busy) router.replace(HOME[user.role]);
  }, [loading, user, router, busy]);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const passwordOk = RULES.every((r) => r.test(form.password));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.first_name.trim() || !form.last_name.trim()) return setError("Enter your first and last name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError("Enter a valid email address.");
    if (!passwordOk) return setError("Your password doesn't meet all three rules yet.");
    setBusy(true);
    try {
      const u = await register({ ...form, email: form.email.trim(), role });
      toast.success("Account created");
      // New candidates land on their profile to set up a photo and Face ID first
      router.replace(u.role === "learner" ? "/profile?welcome=1" : HOME[u.role]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the account.");
      setBusy(false);
    }
  };

  return (
    <motion.div {...ZOOM}>
      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-pine-600">Create account</p>
      <h1 className="mt-2 font-display text-[42px] font-semibold leading-[1.05] tracking-tight text-ink">Take your seat.</h1>

      <div className="mt-7 grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Account type">
        {ROLES.map((r) => {
          const active = role === r.value;
          return (
            <button
              key={r.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setRole(r.value)}
              className={cn("relative rounded-2xl border p-3.5 text-left transition-colors", active ? "border-pine-500" : "border-line-2 bg-surface hover:border-ink-3")}
            >
              {active && <motion.span layoutId="role" transition={SPRING} className="absolute inset-0 rounded-2xl bg-pine-50" />}
              <span className="relative flex items-center gap-3">
                <span className={cn("grid h-9 w-9 place-items-center rounded-xl", active ? "bg-pine-600 text-white" : "bg-surface-2 text-ink-2")}>
                  <r.icon className="h-[18px] w-[18px]" />
                </span>
                <span>
                  <span className="block font-mono text-[10px] uppercase tracking-[0.16em] text-ink-3">{r.sub}</span>
                  <span className="block text-[13px] font-semibold text-ink">{r.label}</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="first">First name</Label>
            <Input id="first" autoComplete="given-name" value={form.first_name} onChange={set("first_name")} />
          </div>
          <div>
            <Label htmlFor="last">Last name</Label>
            <Input id="last" autoComplete="family-name" value={form.last_name} onChange={set("last_name")} />
          </div>
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@college.edu" value={form.email} onChange={set("email")} />
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <PasswordInput id="password" autoComplete="new-password" value={form.password} onChange={set("password")} />
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {RULES.map((r) => {
              const ok = r.test(form.password);
              return (
                <span key={r.label} className={cn("flex items-center gap-1.5 text-xs font-medium transition-colors", ok ? "text-pine-600" : "text-ink-3")}>
                  <span className={cn("grid h-3.5 w-3.5 place-items-center rounded-full border", ok ? "border-pine-600 bg-pine-600 text-white" : "border-line-2")}>
                    {ok && <Check className="h-2.5 w-2.5" strokeWidth={3.5} />}
                  </span>
                  {r.label}
                </span>
              );
            })}
          </div>
        </div>
        <FieldError>{error}</FieldError>
        <Button type="submit" size="lg" className="w-full" loading={busy} iconRight={<ArrowRight className="h-4 w-4" />}>
          {busy ? "Creating account" : "Create account"}
        </Button>
      </form>

      <p className="mt-6 text-sm text-ink-2">
        Already registered?{" "}
        <Link href="/login" className="font-semibold text-pine-600 underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </motion.div>
  );
}
