"use client";

import { ArrowRight } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { PageLoading } from "@/components/brand/loaders";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label, PasswordInput } from "@/components/ui/primitives";
import { ApiError } from "@/lib/api";
import { ZOOM } from "@/lib/utils";
import { HOME, useAuth } from "@/providers/auth";

const DEMO = [
  { role: "Candidate", email: "learner@academiq.dev" },
  { role: "Educator", email: "educator@academiq.dev" },
  { role: "Admin", email: "admin@academiq.dev" },
];

function LoginForm() {
  const { login, user, loading } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Already signed in: skip the form
  useEffect(() => {
    if (!loading && user) router.replace(next && next.startsWith("/") ? next : HOME[user.role]);
  }, [loading, user, router, next]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    try {
      const u = await login(email.trim(), password);
      toast.success(`Welcome back, ${u.first_name}`);
      router.replace(next && next.startsWith("/") ? next : HOME[u.role]);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setError(
        status === 401 ? "That email and password don't match. Check for typos and try again."
        : status === 403 ? "This account has been deactivated. Contact your administrator."
        : err instanceof Error ? err.message : "Sign-in failed.",
      );
      setBusy(false);
    }
  };

  return (
    <motion.div {...ZOOM}>
      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-pine-600">Sign in</p>
      <h1 className="mt-2 font-display text-[42px] font-semibold leading-[1.05] tracking-tight text-ink">Welcome back.</h1>
      <p className="mt-2 text-[15px] text-ink-2">One sign-in for candidates, educators and admins. We&apos;ll take you to the right place.</p>

      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" autoFocus placeholder="you@college.edu" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <PasswordInput id="password" autoComplete="current-password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <FieldError>{error}</FieldError>
        <Button type="submit" size="lg" className="w-full" loading={busy} iconRight={<ArrowRight className="h-4 w-4" />}>
          {busy ? "Signing in" : "Sign in"}
        </Button>
      </form>

      <p className="mt-6 text-sm text-ink-2">
        New here?{" "}
        <Link href="/signup" className="font-semibold text-pine-600 underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>

      <div className="mt-8 rounded-2xl border border-dashed border-line-2 bg-surface/70 p-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">Demo accounts · password Demo@1234</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {DEMO.map((d) => (
            <button
              key={d.email}
              type="button"
              onClick={() => {
                setEmail(d.email);
                setPassword("Demo@1234");
                setError(null);
              }}
              className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2 transition-colors hover:border-pine-300 hover:text-pine-700"
            >
              {d.role}
            </button>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <LoginForm />
    </Suspense>
  );
}
