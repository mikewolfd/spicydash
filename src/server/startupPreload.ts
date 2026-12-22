import { logDegradedRead } from './logger.ts';

export interface PreloadTask {
  name: string;
  run: () => Promise<unknown>;
  /** The site cannot answer anything useful until this task has succeeded. */
  required?: boolean;
}

export interface PreloadStatus {
  ready: boolean;
  failed: string[];
}

/**
 * Loads shared data right after start so the first reader does not wait for it, and
 * remembers what succeeded. The server is ready once every task has settled and the
 * required ones have loaded; failed tasks are tried again until they succeed.
 */
export function createStartupPreload(tasks: PreloadTask[]): {
  run: () => Promise<void>;
  status: () => PreloadStatus;
} {
  const outcomes = new Map<string, 'loaded' | 'failed'>();

  async function runTask(task: PreloadTask): Promise<void> {
    const start = Date.now();
    try {
      await task.run();
      outcomes.set(task.name, 'loaded');
      console.log(`[startup-preload] ${task.name}: ${Date.now() - start}ms`);
    } catch (err) {
      outcomes.set(task.name, 'failed');
      logDegradedRead('server.prewarm', task.name, err);
    }
  }

  return {
    async run() {
      const pending = tasks.filter((task) => outcomes.get(task.name) !== 'loaded');
      await Promise.all(pending.map(runTask));
    },
    status() {
      const failed = tasks.filter((t) => outcomes.get(t.name) === 'failed').map((t) => t.name);
      const settled = tasks.every((t) => outcomes.has(t.name));
      const requiredLoaded = tasks.every((t) => !t.required || outcomes.get(t.name) === 'loaded');
      return { ready: settled && requiredLoaded, failed };
    },
  };
}
