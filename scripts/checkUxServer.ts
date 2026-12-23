/**
 * Starts the server of this checkout for the gates that need one.
 *
 * It always starts a new process on a free port. A server that happens to run already
 * (on port 3000, for example) may be an older build or another app, and would make the
 * gates pass or fail for code that is not here. To test such a server on purpose, pass
 * its address to the gate (`--base-url=...` or `SEARCH_BASE_URL`).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';

const DIST_INDEX = path.resolve(process.cwd(), 'dist', 'index.html');
const READY_TIMEOUT_MS = 240_000;

export interface ProductionDistTarget {
  baseUrl: string;
  description: string;
  /** The server's process id. */
  pid: number;
  /** Why the server stopped, with its own error text; null while it runs. */
  exitReason: () => string | null;
  close: () => Promise<void>;
}

export interface HttpReply {
  status: number;
  body: string;
}

/** One GET request; rejects when nothing answers in time. */
export function httpGet(url: string, timeoutMs = 30_000): Promise<HttpReply> {
  return new Promise((resolve, reject) => {
    // A kept connection can be closed by the server at the moment it is used again.
    const req = http.get(url, { timeout: timeoutMs, agent: false }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error(`Request timed out after ${timeoutMs}ms: ${url}`)));
    req.on('error', reject);
  });
}

/** Status and parsed body; `body` is null when the reply is not JSON. */
export async function httpGetJson<T>(url: string, timeoutMs?: number): Promise<{ status: number; body: T | null }> {
  const reply = await httpGet(url, timeoutMs);
  try {
    return { status: reply.status, body: JSON.parse(reply.body) as T };
  } catch {
    // Expected: an HTML error page is not JSON; callers check for a null body.
    return { status: reply.status, body: null };
  }
}

/** Ready only when the CivicLedger health route says so. A 404 or any other page is not ready. */
export function isHealthReady(reply: HttpReply): boolean {
  if (reply.status !== 200) return false;
  try {
    const health = JSON.parse(reply.body) as { ok?: unknown; ready?: unknown } | null;
    return health?.ok === true && health.ready === true;
  } catch {
    // Expected: another app may answer with a web page.
    return false;
  }
}

export async function waitForServerReady(
  baseUrl: string,
  options: { timeoutMs?: number; exitReason?: () => string | null } = {}
): Promise<void> {
  const deadline = Date.now() + (options.timeoutMs ?? READY_TIMEOUT_MS);
  let last = 'no answer';
  while (Date.now() < deadline) {
    const exited = options.exitReason?.();
    if (exited) throw new Error(exited);
    try {
      const reply = await httpGet(`${baseUrl}/api/health`, 2_000);
      if (isHealthReady(reply)) return;
      last = `HTTP ${reply.status} ${reply.body.slice(0, 120)}`;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Server at ${baseUrl} was not ready in time (last health answer: ${last})`);
}

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => {
        if (addr && typeof addr === 'object') resolve(addr.port);
        else reject(new Error('Could not allocate a free port'));
      });
    });
  });
}

function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const force = setTimeout(() => child.kill('SIGKILL'), 3_000);
    child.once('exit', () => {
      clearTimeout(force);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

/** Starts `node <args>` as a server and waits for its health route; a crash is reported with its own error text. */
export async function startServerProcess(args: string[], timeoutMs?: number): Promise<ProductionDistTarget> {
  const port = await findFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, args, {
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port) },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let errorText = '';
  child.stderr?.on('data', (chunk: Buffer) => {
    errorText = (errorText + chunk.toString('utf8')).slice(-4_000);
  });
  if (child.pid === undefined) throw new Error('The server process could not be started');
  const pid = child.pid;
  const exitReason = () =>
    child.exitCode === null && child.signalCode === null
      ? null
      : `The server stopped (exit ${child.exitCode ?? child.signalCode}).\n${errorText.trim()}`;
  try {
    await waitForServerReady(baseUrl, { timeoutMs, exitReason });
  } catch (err) {
    await stopChild(child);
    throw err;
  }
  return { baseUrl, description: `a new server for this checkout at ${baseUrl}`, pid, exitReason, close: () => stopChild(child) };
}

export async function startProductionDistTarget(): Promise<ProductionDistTarget> {
  if (!fs.existsSync(DIST_INDEX)) {
    throw new Error(`Production build not found at ${DIST_INDEX}. Run "npm run build" first.`);
  }
  // The options of `npm start`, so that the gates also test its memory limit.
  const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { scripts: { start: string } };
  return startServerProcess(scripts.start.split(' node ')[1].split(' '));
}
