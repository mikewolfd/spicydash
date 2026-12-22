/**
 * Lightweight structured warning helper for degraded upstream reads (CL-SPEC-1 Axiom IV).
 * Emits single-line JSON context so silent fallbacks remain observable without
 * crashing user-facing responses when an optional DDK table is unavailable.
 */
export function logDegradedRead(
  source: string,
  op: string,
  err: unknown
): void {
  const errorClass =
    err instanceof Error ? err.name || 'Error' : typeof err;
  const message =
    err instanceof Error ? err.message : String(err ?? 'Unknown error');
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

/**
 * Logs a rejected promise that nothing awaited. Node would otherwise stop the process,
 * so one failed catalog read could take the whole site down for every reader.
 */
export function logUnhandledRejections(): void {
  process.on('unhandledRejection', (err) => {
    console.error('[server] unhandled rejection:', err);
  });
}
