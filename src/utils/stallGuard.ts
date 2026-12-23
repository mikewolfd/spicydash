import { noteDownloadedBytes } from './downloadProgress.ts';

/**
 * Time limits for a whole HTTP exchange, headers and body. A download is stopped
 * when no bytes arrive for `stallMs`, so a slow but moving large file can finish
 * while a stalled one cannot hang its caller.
 */
export interface StallGuard {
  /** Pass to `fetch` and `readBodyChunks`. Aborts on a stall, the overall limit or the caller's abort. */
  signal: AbortSignal;
  /** Restarts the stall timer. Call whenever bytes arrive. */
  touch: () => void;
  timedOut: () => boolean;
  dispose: () => void;
}

export function createStallGuard(options: {
  stallMs: number;
  /** Overall limit, however steadily bytes arrive. */
  maxMs: number;
  outerSignal?: AbortSignal | null;
}): StallGuard {
  const controller = new AbortController();
  let timedOut = false;
  const stop = (reason: string) => () => {
    timedOut = true;
    controller.abort(new DOMException(reason, 'AbortError'));
  };
  const onStall = stop('The download timed out: no data arrived.');
  const onOuterAbort = () => controller.abort(options.outerSignal?.reason);

  let stallTimer = setTimeout(onStall, options.stallMs);
  const maxTimer = setTimeout(stop('The download timed out: it took too long.'), options.maxMs);
  if (options.outerSignal?.aborted) onOuterAbort();
  else options.outerSignal?.addEventListener('abort', onOuterAbort, { once: true });

  return {
    signal: controller.signal,
    touch: () => {
      clearTimeout(stallTimer);
      if (!controller.signal.aborted) stallTimer = setTimeout(onStall, options.stallMs);
    },
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(stallTimer);
      clearTimeout(maxTimer);
      options.outerSignal?.removeEventListener('abort', onOuterAbort);
    },
  };
}

async function closeQuietly(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<void> {
  try {
    await reader.cancel();
  } catch {
    // Expected: the read error is already on its way to the caller; closing the stream is best effort.
  }
}

/** Reads a whole body under a stall guard. Rejects as soon as the guard aborts. */
export async function readBodyChunks(
  body: ReadableStream<Uint8Array>,
  guard: StallGuard
): Promise<Uint8Array<ArrayBuffer>[]> {
  const reader = body.getReader();
  let onAbort = (): void => {};
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(guard.signal.reason);
    if (guard.signal.aborted) onAbort();
    else guard.signal.addEventListener('abort', onAbort, { once: true });
  });
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let finished = false;
  try {
    for (;;) {
      const next = await Promise.race([reader.read(), aborted]);
      if (next.done) {
        finished = true;
        return chunks;
      }
      guard.touch();
      noteDownloadedBytes(next.value.byteLength);
      chunks.push(next.value as Uint8Array<ArrayBuffer>);
    }
  } finally {
    guard.signal.removeEventListener('abort', onAbort);
    if (!finished) void closeQuietly(reader);
  }
}
