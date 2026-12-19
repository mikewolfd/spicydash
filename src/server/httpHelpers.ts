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
  if (typeof maxAgeSeconds === 'number') {
    res.setHeader('Cache-Control', `public, max-age=${maxAgeSeconds}`);
  }
  res.send(csv);
}

export interface AsyncRouteOptions {
  /** Label used in server error logs, e.g. "api/activity". */
  label: string;
  /** HTTP status code returned on unhandled failures. */
  status?: number;
  /** Safe fallback error message if the thrown error has no message or exposeError is false. */
  fallbackMessage: string;
  /** Whether to include `retryable: true` in the error JSON body. */
  retryable?: boolean;
  /** When false, never forward raw Error.message to the client. Defaults to true. */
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
  const exposeError = options.exposeError ?? true;
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      console.error(`[${options.label}] error:`, err);
      if (res.headersSent) return;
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

