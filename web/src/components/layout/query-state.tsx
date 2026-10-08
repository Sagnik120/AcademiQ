"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import { Delayed, PageLoading, PencilLoader } from "@/components/brand/loaders";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/primitives";

export function LoadError({ error, retry }: { error: unknown; retry?: () => void }) {
  const message = error instanceof Error ? error.message : "Something went wrong.";
  return (
    <div className="rounded-[22px] border border-signal-100 bg-signal-50 p-6">
      <div className="flex items-start gap-3">
        <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-signal-500" />
        <div className="min-w-0">
          <p className="font-semibold text-ink">Couldn&apos;t load this</p>
          <p className="mt-0.5 text-sm text-ink-2 [overflow-wrap:anywhere]">{message}</p>
          {retry && (
            <Button variant="outline" size="sm" className="mt-3" onClick={retry} icon={<RotateCcw className="h-3.5 w-3.5" />}>
              Try again
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

type QueryLike<T> = { data: T | undefined; isPending: boolean; error: unknown; refetch: () => void };

/**
 * One place for the three states of a query. The loader only appears when the
 * request takes long enough to notice, so quick loads never flicker.
 */
export function QueryView<T>({
  query, children, loader = "page", label,
}: { query: QueryLike<T>; children: (data: T) => React.ReactNode; loader?: "page" | "pencil" | "cards" | "rows"; label?: string }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.error) return <LoadError error={query.error} retry={query.refetch} />;
  return (
    <Delayed>
      {loader === "page" && <PageLoading label={label} />}
      {loader === "pencil" && (
        <div className="grid place-items-center py-10">
          <PencilLoader label={label ?? "Loading"} />
        </div>
      )}
      {loader === "cards" && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-44 rounded-[22px]" />
          ))}
        </div>
      )}
      {loader === "rows" && (
        <div className="grid gap-2.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      )}
    </Delayed>
  );
}
