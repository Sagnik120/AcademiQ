"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell, BookOpen, ClipboardCheck, FileQuestion, GraduationCap, LayoutDashboard, LogOut,
  ScrollText, ShieldCheck, Sparkles, Trophy, UserRound, Users, Video,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { PageLoading } from "@/components/brand/loaders";
import { Logo } from "@/components/brand/logo";
import { api } from "@/lib/api";
import type { Notification, Role } from "@/lib/types";
import { cn, SPRING, timeAgo, ZOOM } from "@/lib/utils";
import { HOME, useAuth } from "@/providers/auth";

type NavItem = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; exact?: boolean };

const NAV: Record<Role, NavItem[]> = {
  learner: [
    { href: "/learn", label: "Overview", icon: LayoutDashboard, exact: true },
    { href: "/learn/courses", label: "Courses", icon: BookOpen },
    { href: "/learn/exams", label: "Exams", icon: ClipboardCheck },
    { href: "/learn/results", label: "Results", icon: Trophy },
    { href: "/learn/live", label: "Live classes", icon: Video },
  ],
  educator: [
    { href: "/teach", label: "Overview", icon: LayoutDashboard, exact: true },
    { href: "/teach/courses", label: "Courses", icon: BookOpen },
    { href: "/teach/questions", label: "Question bank", icon: FileQuestion },
    { href: "/teach/generate", label: "AI generator", icon: Sparkles },
    { href: "/teach/exams", label: "Exams", icon: ClipboardCheck },
    { href: "/teach/live", label: "Live classes", icon: Video },
  ],
  admin: [
    { href: "/admin", label: "Platform", icon: ShieldCheck, exact: true },
    { href: "/admin/users", label: "People", icon: Users },
    { href: "/admin/audit", label: "Audit log", icon: ScrollText },
  ],
};

const ROLE_LABEL: Record<Role, string> = { learner: "Candidate", educator: "Educator", admin: "Administrator" };

/** Sends signed-out visitors to login and wrong-role visitors to their own home. */
export function useRequireAuth(roles?: Role[]) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const allowed = !!user && (!roles || roles.includes(user.role));
  useEffect(() => {
    if (loading) return;
    if (!user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (!allowed) router.replace(HOME[user.role]);
  }, [loading, user, allowed, router, pathname]);
  return { user: allowed ? user : null, ready: !loading && allowed };
}

function isActive(pathname: string, item: NavItem) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.get<{ notifications: Notification[]; unread_count: number }>("/notifications?limit=20"),
    refetchInterval: 30_000,
  });
  const markAll = useMutation({
    mutationFn: () => api.post("/notifications/read-all"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const unread = query.data?.unread_count ?? 0;
  const items = query.data?.notifications ?? [];

  const openItem = async (n: Notification) => {
    setOpen(false);
    if (!n.is_read) {
      await api.patch(`/notifications/${n.id}/read`).catch(() => {});
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
    if (n.action_url) router.push(n.action_url);
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        className="relative grid h-10 w-10 place-items-center rounded-xl border border-line bg-surface text-ink-2 transition-colors hover:border-line-2 hover:text-ink"
      >
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-signal-500 px-1 text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            {...ZOOM}
            transition={{ duration: 0.2 }}
            className="absolute right-0 top-12 z-50 w-[min(92vw,360px)] origin-top-right rounded-[20px] border border-line bg-surface p-2 shadow-[var(--shadow-lift)]"
          >
            <div className="flex items-center justify-between px-3 py-2">
              <p className="font-display text-lg font-semibold">Notifications</p>
              {unread > 0 && (
                <button onClick={() => markAll.mutate()} className="text-xs font-semibold text-pine-600 hover:text-pine-700">
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-[360px] overflow-y-auto">
              {items.length === 0 && <p className="px-3 py-8 text-center text-sm text-ink-3">Nothing new. You&apos;re all caught up.</p>}
              {items.map((n) => (
                <button key={n.id} onClick={() => openItem(n)} className="flex w-full gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-surface-2">
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.is_read ? "bg-line-2" : "bg-pine-500")} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{n.title}</span>
                    <span className="block text-[13px] leading-snug text-ink-2 [overflow-wrap:anywhere]">{n.message}</span>
                    <span className="mt-0.5 block text-[11px] text-ink-3">{timeAgo(n.created_at)}</span>
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Each area of the app belongs to one role; /profile is shared. */
function sectionRoles(pathname: string): Role[] | undefined {
  if (pathname.startsWith("/learn")) return ["learner"];
  if (pathname.startsWith("/teach")) return ["educator"];
  if (pathname.startsWith("/admin")) return ["admin"];
  return undefined;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, ready } = useRequireAuth(sectionRoles(pathname));
  const { logout } = useAuth();

  if (!ready || !user) return <PageLoading label="Checking your session" />;

  const nav = NAV[user.role];
  const name = `${user.first_name} ${user.last_name}`;

  return (
    <div className="min-h-dvh lg:pl-[264px]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-[72px] items-center px-6">
          <Link href={HOME[user.role]} aria-label="AcademiQ home">
            <Logo />
          </Link>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          <p className="px-3 pb-2 pt-1 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">{ROLE_LABEL[user.role]}</p>
          {nav.map((item) => {
            const active = isActive(pathname, item);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors",
                  active ? "text-pine-700" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                )}
              >
                {active && <motion.span layoutId="nav-active" transition={SPRING} className="absolute inset-0 rounded-xl bg-pine-50" />}
                <item.icon className="relative h-[18px] w-[18px]" />
                <span className="relative">{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-line p-3">
          <Link href="/profile" className={cn("flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-surface-2", pathname === "/profile" && "bg-surface-2")}>
            <Avatar url={user.avatar_url} name={name} size={38} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">{name}</span>
              <span className="block truncate text-xs text-ink-3">{user.email}</span>
            </span>
          </Link>
          <button onClick={logout} className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-signal-50 hover:text-signal-700">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </aside>

      {/* Top bar */}
      <header className="sticky top-0 z-30 flex h-[64px] items-center justify-between gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur-md lg:h-[72px] lg:px-10">
        <Link href={HOME[user.role]} className="lg:hidden" aria-label="AcademiQ home">
          <Logo />
        </Link>
        <div className="hidden items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-ink-3 lg:flex">
          <GraduationCap className="h-4 w-4" />
          {user.institution || "AcademiQ"}
        </div>
        <div className="flex items-center gap-2">
          <Notifications />
          <Link href="/profile" className="lg:hidden" aria-label="Your profile">
            <Avatar url={user.avatar_url} name={name} size={40} rounded="rounded-xl" />
          </Link>
        </div>
      </header>

      <main className="pb-28 lg:pb-12">{children}</main>

      {/* Mobile tab bar */}
      <nav className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-[22px] border border-line bg-surface/95 p-1.5 shadow-[var(--shadow-lift)] backdrop-blur lg:hidden">
        {[...nav.slice(0, 4), { href: "/profile", label: "Profile", icon: UserRound }].map((item) => {
          const active = isActive(pathname, item);
          return (
            <Link key={item.href} href={item.href} className={cn("relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-2xl px-1 py-2 text-[10px] font-semibold", active ? "text-pine-700" : "text-ink-3")}>
              {active && <motion.span layoutId="tab-active" transition={SPRING} className="absolute inset-0 rounded-2xl bg-pine-50" />}
              <item.icon className="relative h-5 w-5" />
              <span className="relative truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function Page({ children, className, width = "max-w-6xl" }: { children: React.ReactNode; className?: string; width?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className={cn("mx-auto px-4 py-8 sm:px-6 lg:px-10 lg:py-10", width, className)}
    >
      {children}
    </motion.div>
  );
}
