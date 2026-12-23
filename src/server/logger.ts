/**
 * Lightweight structured warning helper for degraded upstream reads (CL-SPEC-1 Axiom IV).
 * Emits single-line JSON context so silent fallbacks remain observable without
 * crashing user-facing responses when an optional DDK table is unavailable.
 */
const degradedReads: Record<string, number> = {};

/** Failed reads so far, by source. A build must not publish pages that lack a source. */
export function countDegradedReads(): Readonly<Record<string, number>> {
  return degradedReads;
}

const watchers = new Set<Set<string>>();

/**
 * Starts to note the sources that fail to load, and returns a function that ends it and lists
 * them. A page then says that a part is missing, wherever in its code the read failed.
 */
export function watchFailedReads(): () => string[] {
  const failed = new Set<string>();
  watchers.add(failed);
  return () => {
    watchers.delete(failed);
    return [...failed];
  };
}

export function logDegradedRead(
  source: string,
  op: string,
  err: unknown
): void {
  // A read that was cut short, or that another source can replace, is not a failure.
  if (err instanceof Error && source !== 'lookupFiles') for (const failed of watchers) failed.add(op);
  const errorClass =
    err instanceof Error ? err.name || 'Error' : typeof err;
  const message =
    err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const key = `${source}/${op}: ${message.slice(0, 120)}`;
  const seen = degradedReads[key] ?? 0;
  degradedReads[key] = seen + 1;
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
