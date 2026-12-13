import { Card, Skeleton } from "../common";

export function PlayerPageSkeleton({ initialPlayer }: { initialPlayer?: boolean }) {
  return (
    <div className="space-y-6">
      {/* Search Bar Skeleton (list view only) */}
      {!initialPlayer && <Skeleton className="h-10 w-full rounded" />}

      {initialPlayer ? (
        <div className="space-y-5">
          {/* Back button skeleton */}
          <Skeleton className="h-8 w-36 rounded" />

          {/* Hero Card Skeleton */}
          <Card padding="md" className="space-y-4">
            <div className="flex items-start gap-4">
              <Skeleton variant="circular" width={64} height={64} className="shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-6 w-48 rounded" />
                <Skeleton className="h-4 w-72 rounded" />
              </div>
              <Skeleton className="h-9 w-28 rounded" />
            </div>
            <div className="border-t border-border-light pt-4 flex gap-6">
              <Skeleton className="h-12 w-20 rounded" />
              <Skeleton className="h-12 w-20 rounded" />
              <Skeleton className="h-12 w-20 rounded" />
              <Skeleton className="h-12 w-32 rounded" />
            </div>
          </Card>

          {/* Table Skeleton */}
          <Card padding="md" className="space-y-4">
            <div className="flex justify-between items-center">
              <Skeleton className="h-5 w-40 rounded" />
              <Skeleton className="h-7 w-24 rounded" />
            </div>
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full rounded" />
              ))}
            </div>
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <div className="space-y-1">
              <Skeleton className="h-5 w-32 rounded" />
              <Skeleton className="h-4 w-48 rounded" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-9 w-24 rounded" />
              <Skeleton className="h-9 w-32 rounded" />
              <Skeleton className="h-9 w-40 rounded" />
            </div>
          </div>
          <Card padding="none" className="overflow-hidden">
            <div className="space-y-1 p-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded" />
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
