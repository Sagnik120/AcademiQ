import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { AuthAside } from "@/components/auth-aside";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <div className="relative flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" aria-label="AcademiQ home" className="w-fit">
          <Logo />
        </Link>
        <div className="grid flex-1 place-items-center py-10">
          <div className="w-full max-w-[420px]">{children}</div>
        </div>
        <p className="text-center text-xs text-ink-3">Camera frames are analysed only during a proctored exam.</p>
      </div>
      <AuthAside />
    </div>
  );
}
