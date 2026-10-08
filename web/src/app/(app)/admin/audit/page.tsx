"use client";

import { useQuery } from "@tanstack/react-query";
import { ScrollText } from "lucide-react";
import { Page } from "@/components/layout/app-shell";
import { QueryView } from "@/components/layout/query-state";
import { EmptyState, PageHeader } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import type { AuditLog } from "@/lib/types";
import { formatDate } from "@/lib/utils";

function describe(log: AuditLog) {
  const d = log.details ?? {};
  if (log.action === "update_user_status") {
    return `${d.new_active_status ? "Reactivated" : "Deactivated"} ${d.target_user_email ?? "an account"}`;
  }
  return log.action.replace(/_/g, " ");
}

export default function AuditPage() {
  const logs = useQuery({ queryKey: ["audit-logs"], queryFn: () => api.get<AuditLog[]>("/admin/audit-logs?limit=100") });
  return (
    <Page width="max-w-4xl">
      <PageHeader kicker="Administration" title="Audit log" sub="Every administrative change, newest first." />
      <QueryView query={logs} loader="rows">
        {(list) =>
          list.length === 0 ? (
            <EmptyState icon={<ScrollText className="h-5 w-5" />} title="Nothing logged yet" body="Changes to accounts will be recorded here." />
          ) : (
            <ol className="relative space-y-2.5 before:absolute before:bottom-3 before:left-[7px] before:top-3 before:w-px before:bg-line-2">
              {list.map((log) => (
                <li key={log.id} className="relative flex gap-4 pl-7">
                  <span className="absolute left-0 top-5 h-[15px] w-[15px] rounded-full border-[3px] border-bg bg-pine-500" />
                  <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl border border-line bg-surface px-4 py-3">
                    <p className="min-w-0 font-semibold [overflow-wrap:anywhere]">{describe(log)}</p>
                    <p className="font-mono text-xs text-ink-3">{formatDate(log.created_at)}{log.ip_address ? ` · ${log.ip_address}` : ""}</p>
                  </div>
                </li>
              ))}
            </ol>
          )
        }
      </QueryView>
    </Page>
  );
}
