/** Bar whose length is the number of shared connectors, on one scale for the whole list. */
export function ConnectorCountBar({ count, maxCount }: { count: number; maxCount: number }) {
  const width = maxCount > 0 ? Math.min(260, (count / maxCount) * 260) : 0;
  return (
    <svg
      viewBox="0 0 260 6"
      preserveAspectRatio="none"
      className="h-1.5 flex-1 max-w-64 block"
      aria-hidden="true"
    >
      <rect width="260" height="6" rx="1.5" fill="var(--color-subtle)" />
      <rect
        data-connector-bar={count}
        width={width}
        height="6"
        rx="1.5"
        fill="var(--color-chart-1)"
      />
    </svg>
  );
}
