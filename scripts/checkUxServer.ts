/**
 * Starts a local production `dist/` target for `scripts/check-ux.ts`.
 *
 * If a server is already responding on http://127.0.0.1:3000, serves static
 * built assets from `dist/` on an ephemeral port and reverse-proxies `/api/*`
 * to port 3000 (avoiding a second cold catalog load). Otherwise spawns a
 * temporary `NODE_ENV=production` Express server on an ephemeral port.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const DEFAULT_API_UPSTREAM = 'http://127.0.0.1:3000';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

export interface ProductionDistTarget {
  baseUrl: string;
  description: string;
  close: () => Promise<void>;
}

function isLocalHttpReachable(url: string, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve((res.statusCode ?? 500) < 500);
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => {
      resolve(false);
    });
  });
}

function readHealthReady(url: string, timeoutMs = 2000): Promise<{ reachable: boolean; ready: boolean }> {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        const status = res.statusCode ?? 500;
        if (status === 404) {
          resolve({ reachable: true, ready: true });
          return;
        }
        if (status >= 500) {
          resolve({ reachable: false, ready: false });
          return;
        }
        try {
          const parsed = JSON.parse(body) as { ready?: boolean };
          resolve({ reachable: true, ready: Boolean(parsed.ready) });
        } catch {
          // Non-JSON response (e.g. HTML error or warming proxy) means preload is not ready yet.
          resolve({ reachable: true, ready: false });
        }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ reachable: false, ready: false });
    });
    req.on('error', () => {
      resolve({ reachable: false, ready: false });
    });
  });
}

async function waitForApiPreloadReady(
  baseUrl: string,
  timeoutMs = 120000,
  isAborted?: () => boolean
): Promise<void> {
  const healthUrl = `${baseUrl}/api/health`;
  const deadline = Date.now() + timeoutMs;
  let loggedWaiting = false;
  while (Date.now() < deadline) {
    if (isAborted?.()) {
      throw new Error('Temporary production server exited unexpectedly before becoming ready.');
    }
    const status = await readHealthReady(healthUrl);
    if (status.reachable && status.ready) {
      return;
    }
    if (!loggedWaiting) {
      console.log(`Waiting for server preload (${healthUrl})...`);
      loggedWaiting = true;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for server preload readiness at ${healthUrl}.`);
}

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (addr && typeof addr === 'object') {
        const { port } = addr;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error('Could not allocate ephemeral port')));
      }
    });
  });
}

function createDistProxyServer(indexHtml: string, upstreamUrl: string): http.Server {
  const upstreamOrigin = new URL(upstreamUrl);
  return http.createServer((req, res) => {
    const reqUrl = req.url || '/';
    if (reqUrl.startsWith('/api/') || reqUrl === '/api') {
      const proxyReq = http.request(
        {
          hostname: upstreamOrigin.hostname,
          port: Number(upstreamOrigin.port) || 80,
          path: reqUrl,
          method: req.method,
          headers: { ...req.headers, host: upstreamOrigin.host },
        },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
          proxyRes.pipe(res, { end: true });
        }
      );
      proxyReq.on('error', (err) => {
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        }
        res.end(JSON.stringify({ error: `Proxy error: ${err.message}` }));
      });
      req.pipe(proxyReq, { end: true });
      return;
    }

    let rawPathname = '/';
    try {
      rawPathname = decodeURIComponent(reqUrl.split('?')[0]);
    } catch {
      // Malformed percent-encoding falls back to SPA index.html
      rawPathname = '/';
    }
    const normalized = path.posix.normalize(rawPathname).replace(/^\/+/, '');
    let filePath = path.resolve(DIST_DIR, normalized || 'index.html');
    if (
      !filePath.startsWith(DIST_DIR + path.sep) ||
      !fs.existsSync(filePath) ||
      fs.statSync(filePath).isDirectory()
    ) {
      filePath = indexHtml;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

export async function startProductionDistTarget(): Promise<ProductionDistTarget> {
  const indexHtml = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexHtml)) {
    throw new Error(
      `Production build not found at ${indexHtml}. Run "npm run build" before "npm run check:ux".`
    );
  }

  if (await isLocalHttpReachable(`${DEFAULT_API_UPSTREAM}/`)) {
    const server = createDistProxyServer(indexHtml, DEFAULT_API_UPSTREAM);
    await new Promise<void>((resolve, reject) => {
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr !== 'object') {
      server.close();
      throw new Error('Failed to bind local production dist server.');
    }
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    await waitForApiPreloadReady(DEFAULT_API_UPSTREAM);
    return {
      baseUrl,
      description: `production dist/ at ${baseUrl} (proxying /api to ${DEFAULT_API_UPSTREAM})`,
      close: () =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    };
  }

  const port = await findFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child: ChildProcess = spawn('node', ['--import', 'tsx', 'server.ts'], {
    env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port) },
    stdio: 'ignore',
  });
  let exited = false;
  child.once('exit', () => {
    exited = true;
  });

  try {
    await waitForApiPreloadReady(baseUrl, 120000, () => exited);
    return {
      baseUrl,
      description: `temporary production server (dist/) at ${baseUrl}`,
      close: () =>
        new Promise<void>((resolve) => {
          if (exited) return resolve();
          child.once('exit', () => resolve());
          child.kill('SIGTERM');
          setTimeout(() => {
            if (!exited) child.kill('SIGKILL');
          }, 3000).unref();
        }),
    };
  } catch (err) {
    if (!exited) child.kill('SIGKILL');
    throw err;
  }
}
