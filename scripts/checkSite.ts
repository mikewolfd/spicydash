/**
 * The built site, for the gates that need one.
 *
 * Gates read `dist/` through a small file server of their own on a free port. A site that
 * happens to be open already (on port 3000, for example) may be an older build or another app,
 * and would make the gates pass or fail for code that is not here. To test another copy on
 * purpose, pass its address to the gate (`--base-url=...` or `SEARCH_BASE_URL`).
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { EntityArchetypeId } from '../src/types/navigation.ts';
import type { ExploreParams } from '../src/utils/multiCatalogClient.ts';
import {
  fetchArchetypeDossier,
  fetchDashboardExplore,
  fetchEntityRelationshipsPage,
  fetchMultiCatalogSearch,
  fetchSourcesIndex,
  fetchTopicBriefing,
  fetchTopicsIndex,
} from '../src/utils/multiCatalogClient.ts';
import { provideRecordPages } from '../src/utils/recordPages.ts';
import { loadSiteFile, setDataAddress } from '../src/utils/siteData.ts';
import { ApiError } from '../src/utils/userSafeError.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.gz': 'application/gzip',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

export interface SiteTarget {
  baseUrl: string;
  description: string;
  close: () => Promise<void>;
}

/** Serves the files of a folder as a plain web host does: a missing file is a 404. */
export async function serveFolder(folder: string): Promise<SiteTarget> {
  const root = path.resolve(folder);
  const server = http.createServer((req, res) => {
    const asked = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    const file = path.join(root, asked.endsWith('/') ? `${asked}index.html` : asked);
    if (!file.startsWith(root + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not open a free port');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    description: `this checkout's build at ${baseUrl}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

export async function startSiteTarget(): Promise<SiteTarget> {
  const dist = path.resolve(process.cwd(), 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html')) || !fs.existsSync(path.join(dist, 'data'))) {
    throw new Error(`No complete build in ${dist}. Run "npm run data" and "npm run build" first.`);
  }
  return serveFolder(dist);
}

/** What a page would get for a question; `body` is null when there is no answer. */
export type SiteGet = <T>(question: string) => Promise<{ status: number; body: T | null }>;

/** Runs the functions that the pages themselves use. */
async function answerAsPage(question: string): Promise<unknown> {
  const { pathname, searchParams } = new URL(question, 'http://localhost');
  const [kind, id, detail] = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  switch (kind) {
    case 'topics':
      return id ? fetchTopicBriefing(id) : fetchTopicsIndex();
    case 'sources':
      return fetchSourcesIndex();
    case 'search':
      return fetchMultiCatalogSearch(searchParams.get('q') ?? '');
    case 'entities':
      return fetchArchetypeDossier(id as EntityArchetypeId, detail);
    case 'connections':
      return fetchEntityRelationshipsPage(id as EntityArchetypeId, detail, { role: searchParams.get('role') ?? undefined, pageSize: 100 });
    case 'insights': {
      if (detail !== 'explore') return loadSiteFile(id ? `insights/${id}` : 'insights');
      const { page, pageSize, dir, ...text } = Object.fromEntries(searchParams);
      const params: ExploreParams = { ...text, page: Number(page ?? 1), pageSize: Number(pageSize ?? 10) };
      return fetchDashboardExplore(id, dir ? { ...params, dir: dir === 'asc' ? 'asc' : 'desc' } : params);
    }
    default:
      throw new Error(`No page asks for ${question}`);
  }
}

/** Asks the site at an address, by question: `/topics`, `/topics/health`, `/entities/<type>/<key>`. */
export function askSite(baseUrl: string): SiteGet {
  setDataAddress(`${baseUrl}/data/`);
  provideRecordPages(async () => (await import('../src/server/recordPages.ts')).recordPages);
  return async <T>(question: string) => {
    try {
      const body = (await answerAsPage(question)) as T & { notFound?: boolean };
      return { status: body.notFound ? 404 : 200, body };
    } catch (err) {
      if (err instanceof ApiError) return { status: err.status ?? 503, body: null };
      throw err;
    }
  };
}
