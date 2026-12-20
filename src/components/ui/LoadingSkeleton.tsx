export interface LoadingSkeletonProps {
  label?: string;
  rows?: number;
  variant?: 'card' | 'cards' | 'table' | 'rows' | 'list';
  className?: string;
}

const ROW_WIDTH_CLASSES = ['w-full', 'w-5/6', 'w-4/5', 'w-3/4', 'w-2/3', 'w-1/2'];

export function LoadingSkeleton({
  label = 'Loading records...',
  rows = 3,
  variant = 'card',
  className = '',
}: LoadingSkeletonProps) {
  const containerClass =
    variant === 'table' || variant === 'rows'
      ? 'rounded-lg border border-line bg-card p-4 sm:p-5 space-y-3'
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
