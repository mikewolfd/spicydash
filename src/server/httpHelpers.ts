import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Baseline HTTP hardening headers for all Express responses.
 */
export function securityHeaders(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
}

export function clampStr(value: unknown, maxLength: number, fallback = ''): string {
  const raw = value === null || value === undefined ? fallback : String(value);
  return raw.slice(0, maxLength);
}

export function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const parsed = Number(value);
  const base = Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
  return Math.max(min, Math.min(max, base));
}

function sanitizeDownloadFilename(name: string, fallback = 'export.csv'): string {
  const cleaned = name
    .replace(/[\r\n"\\]+/g, '')
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function sendJsonCached(
  res: Response,
  payload: unknown,
  maxAgeSeconds = 300
): void {
  res.setHeader('Cache-Control', `public, max-age=${maxAgeSeconds}`);
  res.json(payload);
}

export function sendCsvDownload(
  res: Response,
  filename: string,
  csv: string,
  maxAgeSeconds?: number
): void {
  const safeName = sanitizeDownloadFilename(filename);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, X-Export-Row-Count');
  if (typeof maxAgeSeconds === 'number') {
    res.setHeader('Cache-Control', `public, max-age=${maxAgeSeconds}`);
  }
  res.send(csv);
}

export interface StreamCsvOptions {
  filename: string;
  rowCount: number;
  scopeComment?: string;
  columns: { key: string; label: string }[];
  rows: { cells: Record<string, string> }[];
  escapeCell: (val: unknown) => string;
  maxAgeSeconds?: number;
  chunkSize?: number;
}

function writeChunkWithBackpressure(res: Response, chunk: string): Promise<void> {
  // After a disconnect no further event arrives, so waiting for one would never end.
  if (res.destroyed || res.write(chunk) || res.destroyed) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const onDrain = () => {
      cleanup();
      resolve();
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      resolve();
    };
    const cleanup = () => {
      res.off('drain', onDrain);
      res.off('error', onError);
      res.off('close', onClose);
    };
    res.once('drain', onDrain);
    res.once('error', onError);
    res.once('close', onClose);
  });
}

/**
 * Streams an entire CSV export in fixed-size row chunks so large tables (90k+ rows)
 * export completely without building a multi-megabyte string in server RAM (CL-UX-1 F1).
 */
export async function streamCsvDownload(
  res: Response,
  options: StreamCsvOptions
): Promise<void> {
  const safeName = sanitizeDownloadFilename(options.filename);
  const chunkSize = options.chunkSize ?? 500;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('X-Export-Row-Count', String(options.rowCount));
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, X-Export-Row-Count');
  if (typeof options.maxAgeSeconds === 'number') {
    res.setHeader('Cache-Control', `public, max-age=${options.maxAgeSeconds}`);
  }

  const headLines: string[] = [];
  if (options.scopeComment) {
    headLines.push(options.scopeComment);
  }
  headLines.push(options.columns.map((c) => options.escapeCell(c.label)).join(','));
  await writeChunkWithBackpressure(res, `${headLines.join('\n')}\n`);

  const keys = options.columns.map((c) => c.key);
  const total = options.rows.length;
  for (let start = 0; start < total; start += chunkSize) {
    if (res.writableEnded || res.destroyed) return;
    const end = Math.min(total, start + chunkSize);
    const lines: string[] = [];
    for (let i = start; i < end; i++) {
      const cells = options.rows[i].cells;
      lines.push(keys.map((k) => options.escapeCell(cells[k] ?? '')).join(','));
    }
    const suffix = end < total ? '\n' : '';
    await writeChunkWithBackpressure(res, `${lines.join('\n')}${suffix}`);
  }
  if (!res.writableEnded) {
    res.end();
  }
}

export interface AsyncRouteOptions {
  /** Label used in server error logs, e.g. "api/activity". */
  label: string;
  /** HTTP status code returned on unhandled failures. */
  status?: number;
  /** The error text sent to the client. */
  fallbackMessage: string;
  /** Whether to include `retryable: true` in the error JSON body. */
  retryable?: boolean;
  /** Forward the raw Error.message to the client. Off unless the route throws only reader-safe text. */
  exposeError?: boolean;
}

/**
 * Wraps an async Express route handler with consistent error logging and JSON
 * error envelopes so routes stay focused on parameter parsing and orchestration.
 */
export function asyncRoute(
  options: AsyncRouteOptions,
  handler: (req: Request, res: Response) => Promise<void>
): RequestHandler {
  const status = options.status ?? 503;
  const exposeError = options.exposeError ?? false;
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      console.error(`[${options.label}] error:`, err);
      if (res.headersSent) {
        // Part of the body is out, so the status cannot change. Cutting the connection
        // tells the browser the download failed instead of leaving it waiting.
        if (!res.writableFinished) res.destroy();
        return;
      }
      // Headers meant for the successful response (a CSV download, a long cache) no longer apply.
      for (const name of ['Content-Disposition', 'Content-Length', 'Content-Type', 'X-Export-Row-Count']) {
        res.removeHeader(name);
      }
      res.setHeader('Cache-Control', 'no-store');
      const body: Record<string, unknown> = {
        error:
          exposeError && err instanceof Error && err.message
            ? err.message
            : options.fallbackMessage,
      };
      if (options.retryable) {
        body.retryable = true;
      }
      res.status(status).json(body);
    }
  };
}

/**
 * Catch-all JSON 404 handler mounted at `/api` before SPA HTML fallbacks so
 * unknown API endpoints never return an HTML 200 app shell.
 */
export function apiNotFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: 'API route not found' });
}

