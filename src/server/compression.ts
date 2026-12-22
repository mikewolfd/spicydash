import type { NextFunction, Request, Response } from 'express';
import { createGzip, type Gzip } from 'node:zlib';

const COMPRESSIBLE_TYPE =
  /^(?:text\/(?!event-stream)|image\/svg\+xml|application\/(?:json|javascript|xml|manifest\+json|[a-z0-9.-]+\+json))/i;
/** Below this size gzip saves nothing worth the work. */
const MIN_BYTES = 1024;

function shouldCompress(res: Response, bodyBytes: number | undefined): boolean {
  if (res.statusCode !== 200 || res.getHeader('Content-Encoding')) return false;
  if (/\bno-transform\b/i.test(String(res.getHeader('Cache-Control') ?? ''))) return false;
  if (!COMPRESSIBLE_TYPE.test(String(res.getHeader('Content-Type') ?? ''))) return false;
  const length = res.getHeader('Content-Length') ?? bodyBytes;
  return length === undefined || Number(length) >= MIN_BYTES;
}

function setGzipHeaders(res: Response): void {
  res.setHeader('Content-Encoding', 'gzip');
  res.removeHeader('Content-Length');
  // Byte ranges and strong validators describe the original bytes, not the compressed ones.
  res.removeHeader('Accept-Ranges');
  const etag = res.getHeader('ETag');
  if (typeof etag === 'string' && !etag.startsWith('W/')) res.setHeader('ETag', `W/${etag}`);
}

/** The chunk and encoding of a write() or end() call, whichever overload was used. */
function readChunk(args: unknown[]): { chunk?: string | Uint8Array; encoding?: BufferEncoding } {
  const [chunk, encoding] = args;
  if (typeof chunk !== 'string' && !(chunk instanceof Uint8Array)) return {};
  return { chunk, encoding: typeof encoding === 'string' ? (encoding as BufferEncoding) : undefined };
}

/**
 * Connects a gzip stream to the client. Backpressure passes through both ways: the
 * handler waits for `drain` on the response as usual, and a slow client pauses gzip,
 * so a large CSV export is never held in memory.
 */
function pipeGzip(
  res: Response,
  write: (chunk: Buffer) => boolean,
  end: () => void
): Gzip {
  const gzip = createGzip();
  let relayingDrain = false;
  gzip.on('data', (chunk: Buffer) => {
    if (!write(chunk)) gzip.pause();
  });
  res.on('drain', () => {
    if (!relayingDrain) gzip.resume();
  });
  gzip.on('drain', () => {
    relayingDrain = true;
    res.emit('drain');
    relayingDrain = false;
  });
  gzip.on('end', end);
  gzip.on('error', () => res.destroy());
  res.on('close', () => gzip.destroy());
  return gzip;
}

/**
 * Gzips text responses (pages, scripts, JSON, CSV) for clients that accept it, using
 * only Node's zlib. Images, fonts, partial content, small bodies and responses that
 * already carry an encoding pass through unchanged.
 */
export function compressResponses(req: Request, res: Response, next: NextFunction): void {
  res.vary('Accept-Encoding');
  if (req.method === 'HEAD' || !req.acceptsEncodings('gzip')) {
    next();
    return;
  }

  const rawWrite = res.write.bind(res) as (...args: unknown[]) => boolean;
  const rawEnd = res.end.bind(res) as (...args: unknown[]) => Response;
  let gzip: Gzip | null = null;
  let decided = false;
  let ended = false;

  // `bodyBytes` is known only when the whole body arrives in one end() call.
  const start = (bodyBytes?: number): Gzip | null => {
    if (!decided) {
      decided = true;
      if (!res.headersSent && shouldCompress(res, bodyBytes)) {
        setGzipHeaders(res);
        gzip = pipeGzip(res, (chunk) => rawWrite(chunk), () => rawEnd());
      }
    }
    return gzip;
  };

  res.write = ((...args: unknown[]): boolean => {
    const isFirstWrite = !decided;
    const stream = start();
    if (!stream) return rawWrite(...args);
    // As without compression, the first write commits the status. A handler that fails
    // afterwards then cuts the download instead of adding an error to half a file.
    if (isFirstWrite) res.flushHeaders();
    const { chunk, encoding } = readChunk(args);
    if (chunk === undefined || ended || stream.destroyed) return false;
    return typeof chunk === 'string' ? stream.write(chunk, encoding ?? 'utf8') : stream.write(chunk);
  }) as Response['write'];

  res.end = ((...args: unknown[]): Response => {
    const { chunk, encoding } = readChunk(args);
    const stream = start(chunk === undefined ? 0 : Buffer.byteLength(chunk, encoding));
    if (!stream) return rawEnd(...args);
    if (ended) return res;
    ended = true;
    const onFinish = args.find((arg) => typeof arg === 'function');
    if (onFinish) res.once('finish', onFinish as () => void);
    if (typeof chunk === 'string') stream.end(chunk, encoding ?? 'utf8');
    else stream.end(chunk);
    return res;
  }) as Response['end'];

  next();
}
