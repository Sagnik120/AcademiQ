import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <main className="dot-grid grid min-h-dvh place-items-center px-6">
      <div className="max-w-md text-center">
        <Logo className="mb-10" />
        <p className="font-mono text-sm tracking-[0.2em] text-ink-3">ERROR 404</p>
        <h1 className="mt-3 font-display text-5xl font-semibold tracking-tight text-ink">This page left the hall.</h1>
        <p className="mt-3 text-ink-2">The page you asked for doesn&apos;t exist, or it was moved.</p>
        <div className="mt-7 flex justify-center">
          <Button href="/">Back to home</Button>
        </div>
      </div>
    </main>
  );
}
