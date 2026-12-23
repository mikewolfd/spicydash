/**
 * Lightweight structured warning helper for degraded upstream reads (CL-SPEC-1 Axiom IV).
 * Emits single-line JSON context so silent fallbacks remain observable without
 * crashing user-facing responses when an optional DDK table is unavailable.
 */
const degradedReads = new Map<string, number>();

/** Failed reads so far, by source. A build must not publish pages that lack a source. */
export function countDegradedReads(): ReadonlyMap<string, number> {
  return degradedReads;
}

export function logDegradedRead(
  source: string,
  op: string,
  err: unknown
): void {
  const errorClass =
    err instanceof Error ? err.name || 'Error' : typeof err;
  const message =
    err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const key = `${source}/${op}: ${message.slice(0, 120)}`;
  const seen = degradedReads.get(key) ?? 0;
  degradedReads.set(key, seen + 1);
  // The same failure can repeat for thousands of records.
  if (seen >= 5) return;
  console.warn(
    JSON.stringify({
      level: 'warn',
      event: 'degraded_read',
      source,
      op,
      errorClass,
      message: message.slice(0, 240),
    })
  );
}

export function warnEmpty(source: string, op: string): (err: unknown) => never[] {
  return (err: unknown) => {
    logDegradedRead(source, op, err);
    return [];
  };
}

export function warnNull(source: string, op: string): (err: unknown) => null {
  return (err: unknown) => {
    logDegradedRead(source, op, err);
    return null;
  };
}
