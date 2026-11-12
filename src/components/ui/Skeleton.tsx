interface SkeletonProps {
  className?: string
}

export function Skeleton({ className = 'h-4 w-full' }: SkeletonProps) {
  return <div className={`glass-skeleton rounded-xl ${className}`} aria-hidden="true" />
}

export function PageLoadingSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div className="space-y-6 animate-page-in" aria-busy="true" aria-label="Loading content">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: cards }).map((_, idx) => (
          <div key={idx} className="glass-surface rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <Skeleton className="w-11 h-11 rounded-2xl" />
              <Skeleton className="w-16 h-5 rounded-full" />
            </div>
            <Skeleton className="w-20 h-7" />
            <Skeleton className="w-32 h-4" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-surface rounded-3xl p-6 space-y-4">
          <Skeleton className="w-44 h-6" />
          <Skeleton className="w-full h-24 rounded-2xl" />
          <Skeleton className="w-full h-16 rounded-2xl" />
        </div>
        <div className="glass-surface rounded-3xl p-6 space-y-4">
          <Skeleton className="w-40 h-6" />
          <Skeleton className="w-full h-24 rounded-2xl" />
          <Skeleton className="w-full h-16 rounded-2xl" />
        </div>
      </div>
    </div>
  )
}
