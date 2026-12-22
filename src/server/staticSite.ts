import express, { type Express, type Response } from 'express';
import path from 'node:path';

/** Vite puts a content hash in every file name under `assets`, so those never go stale. */
const HASHED_FILE = /-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/;
const CACHE_FOR_GOOD = 'public, max-age=31536000, immutable';
const CACHE_FOR_AN_HOUR = 'public, max-age=3600';

function sendFileNotFound(_req: express.Request, res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.status(404).type('text/plain').send('File not found');
}

/**
 * Serves the built site. Hashed files are cached for a year, the page itself is always
 * revalidated so a deploy shows up at once, and a missing script or image is a 404
 * rather than the home page with status 200.
 */
export function registerStaticSite(app: Express, distDir: string): void {
  const indexFile = path.join(distDir, 'index.html');
  const serveFolder = (folder: string, cacheControl: (fileName: string) => string): void => {
    const setHeaders = (res: Response, filePath: string): void => {
      res.setHeader('Cache-Control', cacheControl(path.basename(filePath)));
    };
    app.use(
      `/${folder}`,
      express.static(path.join(distDir, folder), { index: false, redirect: false, setHeaders }),
      sendFileNotFound
    );
  };
  serveFolder('assets', (name) => (HASHED_FILE.test(name) ? CACHE_FOR_GOOD : CACHE_FOR_AN_HOUR));
  serveFolder('src/assets', () => CACHE_FOR_AN_HOUR);

  app.use(
    express.static(distDir, {
      index: false,
      redirect: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    })
  );
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });
}
