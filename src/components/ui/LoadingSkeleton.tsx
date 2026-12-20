export interface LoadingSkeletonProps {
  label?: string;
  rows?: number;
  variant?: 'card' | 'cards' | 'table' | 'rows' | 'list';
  className?: string;
}

const ROW_WIDTH_CLASSES = ['w-full', 'w-5/6', 'w-4/5', 'w-3/4', 'w-2/3', 'w-1/2'];

export function LoadingSkeleton({
  label = 'Loading records…',
  rows = 3,
  variant = 'card',
  className = '',
}: LoadingSkeletonProps) {
  if (variant === 'cards') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={label}
        className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 ${className}`.trim()}
      >
        <span className="sr-only">{label}</span>
        {Array.from({ length: rows }, (_, idx) => (
          <div
            key={idx}
            className="min-h-48 rounded-lg border border-line bg-card p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="h-3.5 w-24 rounded-sm bg-subtle animate-pulse" />
              <div className="h-6 w-4/5 rounded-sm bg-subtle animate-pulse" />
              <div className="space-y-2 pt-1">
                <div className="h-3.5 w-full rounded-sm bg-subtle animate-pulse" />
                <div className="h-3.5 w-5/6 rounded-sm bg-subtle animate-pulse" />
              </div>
            </div>
            <div className="pt-3 border-t border-line-subtle">
              <div className="h-3.5 w-2/3 rounded-sm bg-subtle animate-pulse" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'rows') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={label}
        className={`divide-y divide-line-subtle border-t border-b border-line ${className}`.trim()}
      >
        <span className="sr-only">{label}</span>
        {Array.from({ length: rows }, (_, idx) => (
          <div key={idx} className="min-h-20 py-4 space-y-2">
            <div className="h-3.5 w-32 rounded-sm bg-subtle animate-pulse" />
            <div
              className={`h-4 rounded-sm bg-subtle animate-pulse ${ROW_WIDTH_CLASSES[idx % ROW_WIDTH_CLASSES.length]}`}
            />
            <div className="h-3.5 w-2/3 rounded-sm bg-subtle animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  const containerClass =
    variant === 'table'
      ? 'rounded-lg border border-line bg-card p-4 sm:p-5 space-y-3 min-h-64'
      : variant === 'list'
        ? 'rounded-lg border border-line bg-card p-4 space-y-2.5'
        : 'rounded-lg border border-line bg-card p-4 sm:p-6 space-y-3';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`${containerClass} ${className}`.trim()}
    >
      <span className="sr-only">{label}</span>
      <div className="h-5 w-48 rounded-sm bg-subtle animate-pulse" />
      <div className="space-y-2.5 pt-1">
        {Array.from({ length: rows }, (_, idx) => (
          <div
            key={idx}
            className={`h-4 rounded-sm bg-subtle animate-pulse ${ROW_WIDTH_CLASSES[idx % ROW_WIDTH_CLASSES.length]}`}
          />
        ))}
      </div>
    </div>
  );
}
