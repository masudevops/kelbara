import { Skeleton } from "@/components/ui/skeleton";

export default function BoardLoading() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-6 py-10" aria-busy="true">
      <span className="sr-only">Loading board…</span>
      <Skeleton className="mb-6 h-8 w-64" />
      <div className="flex gap-4 overflow-hidden">
        {[3, 2, 4, 1].map((cards, i) => (
          <div key={i} className="flex w-72 shrink-0 flex-col gap-2">
            <Skeleton className="h-6 w-32" />
            {Array.from({ length: cards }, (_, j) => (
              <Skeleton key={j} className="h-20" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
