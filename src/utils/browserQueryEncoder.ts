import { browserEncoderConfig, type BrowserEncoderConfig } from '../config/search.ts';
import { isBrowserEncoderConfigured } from './ddkSearchTransport.ts';
import {
  createTier1Session, type EncoderDependencies, type EncoderRequest, type EncoderSession,
} from './browserQueryWorker.ts';

export interface BrowserEncoderOptions extends EncoderDependencies {
  config?: BrowserEncoderConfig;
  now?: () => number;
}

function workerSession(config: BrowserEncoderConfig, allowLocalHttp?: boolean): EncoderSession {
  const worker = new Worker(new URL('./browserQueryWorker.ts', import.meta.url), { type: 'module' });
  return {
    encode: (query) => new Promise((resolve) => {
      worker.onmessage = ({ data }: MessageEvent<Float32Array | null>) => resolve(data);
      worker.onmessageerror = () => resolve(null);
      worker.onerror = (event) => {
        event.preventDefault();
        resolve(null);
      };
      worker.postMessage({ config, query, allowLocalHttp } satisfies EncoderRequest);
    }),
    dispose: () => worker.terminate(),
  };
}

function normalizeQueryVector(vector: Float32Array | null): Float32Array | null {
  if (!(vector instanceof Float32Array) || !vector.length) return null;
  let squared = 0;
  for (const value of vector) squared += value * value;
  if (!Number.isFinite(squared) || squared === 0) return null;
  const norm = Math.sqrt(squared);
  for (let i = 0; i < vector.length; i++) vector[i] /= norm;
  return vector;
}

/** One warm handle per configuration. Concurrent searches can use the server immediately. */
export function createBrowserQueryEncoder(options: BrowserEncoderOptions = {}) {
  const config = options.config ?? browserEncoderConfig;
  const now = options.now ?? (() => performance.now());
  let session: EncoderSession | undefined;
  let busy = false;

  return async (query: string, signal?: AbortSignal): Promise<Float32Array | null> => {
    if (busy || signal?.aborted || !config || !query.trim()) return null;
    const budget = session ? 250 : 2500;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    const timer = setTimeout(cancel, budget);
    signal?.addEventListener('abort', cancel, { once: true });
    busy = true;
    let vector: Float32Array | null = null;
    try {
      const start = now();
      if (!isBrowserEncoderConfigured(config, options.allowLocalHttp)) return null;
      session ??= options.wasmLoader || options.opfsRoot !== undefined || options.fetchImpl
        ? createTier1Session(config, options) : workerSession(config, options.allowLocalHttp);
      const expired = new Promise<null>((resolve) => {
        controller.signal.addEventListener('abort', () => resolve(null), { once: true });
      });
      const raw = await Promise.race([session.encode(query, controller.signal), expired]);
      const normalized = normalizeQueryVector(raw);
      if (!controller.signal.aborted && now() - start < budget) vector = normalized;
      return vector;
    } catch {
      // Expected: failure of this optional optimization leaves the query with the search service.
      return null;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      busy = false;
      if (!vector) {
        controller.abort();
        const failed = session;
        session = undefined;
        try {
          failed?.dispose();
        } catch {
          // Expected: a failed WebAssembly instance may already have released its memory.
        }
      }
    }
  };
}

export const encodeBrowserQuery = createBrowserQueryEncoder();
