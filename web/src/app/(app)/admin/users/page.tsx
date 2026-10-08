"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search, UserCheck, UserX } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/avatar";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Input, PageHeader, Tabs, type Tone } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { AdminUser } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";
import { useAuth } from "@/providers/auth";

const ROLE_TONE: Record<string, Tone> = { learner: "pine", educator: "pencil", admin: "signal" };
const LIMIT = 12;

export default function AdminUsers() {
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const [role, setRole] = useState<"all" | "learner" | "educator" | "admin">("all");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  // Debounced so the list isn't re-queried on every keystroke
  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const users = useQuery({
    queryKey: ["admin-users", role, q, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      if (role !== "all") params.set("role", role);
      if (q) params.set("q", q);
      return api.get<{ users: AdminUser[]; total: number }>(`/admin/users?${params}`);
    },
    placeholderData: keepPreviousData,
  });

  const toggle = useMutation({
    mutationFn: (u: AdminUser) => api.patch(`/admin/users/${u.id}/status`, { is_active: !u.is_active }),
    onSuccess: (_, u) => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success(u.is_active ? `${u.first_name} can no longer sign in` : `${u.first_name}'s access is restored`);
    },
    onError: (e) => toast.error(e.message),
  });

  const pages = Math.max(1, Math.ceil((users.data?.total ?? 0) / LIMIT));

  return (
    <Page>
      <PageHeader kicker="Administration" title="People" sub="Everyone with an account. Deactivating an account signs the person out and blocks sign-in; nothing is deleted." />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={role} onChange={(r) => { setRole(r); setPage(1); }} items={[{ value: "all", label: "Everyone" }, { value: "learner", label: "Candidates" }, { value: "educator", label: "Educators" }, { value: "admin", label: "Admins" }]} />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
          <Input className="pl-10" placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search people" />
        </div>
      </div>

      <QueryView query={users} loader="rows">
        {({ users: list, total }) =>
          list.length === 0 ? (
            <EmptyState title="No one matches" body="Try a different name, email or role." />
          ) : (
            <>
              <div className={cn("grid gap-2.5 transition-opacity", users.isFetching && "opacity-60")}>
                {list.map((u) => {
                  const name = `${u.first_name} ${u.last_name}`;
                  const self = u.id === me?.id;
                  return (
                    <div key={u.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface px-4 py-3", !u.is_active && "bg-surface-2")}>
                      <Avatar url={u.avatar_url} name={name} size={40} className={cn(!u.is_active && "grayscale")} />
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="truncate font-semibold">{name} {self && <span className="text-xs font-normal text-ink-3">(you)</span>}</p>
                        <p className="truncate text-xs text-ink-3">{u.email}</p>
                      </div>
                      <Badge tone={ROLE_TONE[u.role]}>{u.role === "learner" ? "Candidate" : u.role === "educator" ? "Educator" : "Admin"}</Badge>
                      <span className="w-28 text-xs text-ink-3">{u.last_login_at ? `Seen ${timeAgo(u.last_login_at)}` : "Never signed in"}</span>
                      <Badge tone={u.is_active ? "pine" : "neutral"} dot>{u.is_active ? "Active" : "Deactivated"}</Badge>
                      <Button
                        size="sm" variant={u.is_active ? "outline" : "soft"} disabled={self}
                        loading={toggle.isPending && toggle.variables?.id === u.id}
                        onClick={() => (u.is_active ? window.confirm(`Deactivate ${name}? They will be signed out.`) : true) && toggle.mutate(u)}
                        icon={u.is_active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                      >
                        {u.is_active ? "Deactivate" : "Reactivate"}
                      </Button>
                    </div>
                  );
                })}
              </div>
              <div className="mt-5 flex items-center justify-between text-sm text-ink-3">
                <span>{total} {total === 1 ? "person" : "people"}</span>
                <div className="flex items-center gap-2">
                  <Button size="icon" variant="outline" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                  <span className="font-mono">{page} / {pages}</span>
                  <Button size="icon" variant="outline" aria-label="Next page" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
                </div>
              </div>
            </>
          )
        }
      </QueryView>
    </Page>
  );
}
