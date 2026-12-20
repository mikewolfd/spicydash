export interface LoadingSkeletonProps {
  label?: string;
  rows?: number;
  className?: string;
}

export function LoadingSkeleton({
  label = 'Loading records...',
  rows = 3,
  className = '',
}: LoadingSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6 space-y-3 ${className}`.trim()}
    >
      <span className="sr-only">{label}</span>
      <div className="h-5 w-48 rounded bg-[#edf1eb] animate-pulse" />
      <div className="space-y-2.5 pt-1">
        {Array.from({ length: rows }, (_, idx) => (
          <div
            key={idx}
            className="h-4 rounded bg-[#f2f5f0] animate-pulse"
            style={{ width: `${Math.max(45, 100 - idx * 14)}%` }}
          />
        ))}
      </div>
    </div>
  );
}
