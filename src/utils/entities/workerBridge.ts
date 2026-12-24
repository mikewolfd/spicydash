import type { EntitiesWorkerRequest, EntitiesWorkerResponse } from './worker.ts';

export interface EntitiesWorkerClient {
  call: (req: EntitiesWorkerRequest) => Promise<EntitiesWorkerResponse>;
  reset: (reason?: string) => void;
  getLoadedShardKey: () => string | null;
  setLoadedShardKey: (key: string | null) => void;
}

/**
 * Map-based Web Worker lifecycle controller shared by SixDegreesView and EgoNetworkPanel.
 * Terminates and rejects all pending RPC promises on error, messageerror, or unmount.
 */
export function createEntitiesWorkerClient(): EntitiesWorkerClient {
  let worker: Worker | null = null;
  let loadedShardKey: string | null = null;
  const pending = new Map<
    string,
    { resolve: (res: EntitiesWorkerResponse) => void; reject: (err: Error) => void }
  >();

  const reset = (reason?: string) => {
    if (worker) {
      worker.terminate();
      worker = null;
    }
    loadedShardKey = null;
    if (pending.size > 0) {
      const err = new Error(reason || 'Graph Web Worker reset');
      for (const entry of pending.values()) entry.reject(err);
      pending.clear();
    }
  };

  const call = (req: EntitiesWorkerRequest): Promise<EntitiesWorkerResponse> =>
    new Promise((resolve, reject) => {
      if (!worker) {
        const instance = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        instance.addEventListener('message', (event: MessageEvent<EntitiesWorkerResponse>) => {
          const data = event.data;
          if (!data || typeof data.requestId !== 'string') return;
          const slot = pending.get(data.requestId);
          if (!slot) return;
          pending.delete(data.requestId);
          slot.resolve(data);
        });
        instance.addEventListener('error', (err: ErrorEvent) => {
          reset(err.message || 'Graph Web Worker error');
        });
        instance.addEventListener('messageerror', () => {
          reset('Graph Web Worker failed to deserialize message');
        });
        worker = instance;
      }
      pending.set(req.requestId, { resolve, reject });
      try {
        worker.postMessage(req);
      } catch (err) {
        reset(err instanceof Error ? err.message : String(err));
      }
    });

  return {
    call,
    reset,
    getLoadedShardKey: () => loadedShardKey,
    setLoadedShardKey: (key) => {
      loadedShardKey = key;
    },
  };
}
