import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLiveActivityFeed } from './src/server/activity/feedService.ts';
import { createApiApp } from './src/server/app.ts';
import { getCrsTopicBriefing } from './src/server/crsTopicService.ts';
import { getAgencyActivitySlices } from './src/server/graph/agencyActivitySlices.ts';
import { getCandidateRaces } from './src/server/graph/candidateRaces.ts';
import { getMultiCatalogData } from './src/server/graph/graphStore.ts';
import { getAllLiveInsights } from './src/server/liveInsightsService.ts';
import { logDegradedRead, logUnhandledRejections } from './src/server/logger.ts';
import { getLiveManifest } from './src/server/manifestService.ts';
import { getPrecomputedTrailsBundle } from './src/server/precomputedTrailsService.ts';
import { builtInSearchEngine } from './src/server/search/builtInSearchEngine.ts';
import { resolveServerMode } from './src/server/serverMode.ts';
import { getSourcesIndex } from './src/server/sources/sourceCoverageService.ts';
import { createStartupPreload } from './src/server/startupPreload.ts';
import { getMemberVoteIndex } from './src/server/dossiers/memberVoteIndex.ts';
import { registerStaticSite } from './src/server/staticSite.ts';

const DIST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const PRELOAD_RETRY_MS = 60 * 1000;
/** How often to look for a new catalog release, so dashboards and search are ready before a reader asks. */
const REWARM_MS = 15 * 60 * 1000;
/** Longer than Caddy keeps an idle connection (2 minutes), so it never reuses one that just closed. */
const KEEP_ALIVE_MS = 150 * 1000;
const startedAt = Date.now();

/** One real search loads every index a search needs; without it the first reader waits. */
async function warmSearch(): Promise<void> {
  await builtInSearchEngine.search('EPA', { exact: false });
}

const preload = createStartupPreload([
  { name: 'manifest', run: () => getLiveManifest(false), required: true },
  { name: 'multiCatalogGraph', run: () => getMultiCatalogData(false) },
  { name: 'precomputedTrails', run: () => getPrecomputedTrailsBundle(false) },
  { name: 'liveActivity', run: () => getLiveActivityFeed(false) },
  { name: 'liveInsights', run: () => getAllLiveInsights(false) },
  { name: 'search', run: warmSearch },
  { name: 'candidateRaces', run: () => getCandidateRaces() },
  { name: 'agencyActivitySlices', run: () => getAgencyActivitySlices() },
]);

/** One topic page reads every rule and GAO report by subject, which all the others then share. */
function warmTopics(): void {
  getCrsTopicBriefing('health').catch((err) => logDegradedRead('server.rewarm', 'topics', err));
}

/**
 * Dating every source takes about half a minute, so it is done before a reader asks. It
 * waits for the preload: the site is ready without it.
 */
function warmSources(): void {
  getSourcesIndex().catch((err) => logDegradedRead('server.rewarm', 'sources', err));
}

/** Reading every member's votes takes longer than a reader should wait, so it is done ahead too. */
async function warmMemberVotes(): Promise<void> {
  try {
    await getMemberVoteIndex(await getLiveManifest());
  } catch (err) {
    logDegradedRead('server.rewarm', 'memberVotes', err);
  }
}

/** Costs one small request while the release is unchanged. */
function rewarm(): void {
  getAllLiveInsights(false).catch((err) => logDegradedRead('server.rewarm', 'liveInsights', err));
  warmSearch().catch((err) => logDegradedRead('server.rewarm', 'search', err));
  warmTopics();
  warmSources();
  void warmMemberVotes();
}

/** Loads shared data right after listen, and keeps retrying whatever failed. */
async function runPreload(): Promise<void> {
  await preload.run();
  warmTopics();
  warmSources();
  void warmMemberVotes();
  const { failed } = preload.status();
  console.log(`[startup-preload] settled after ${Date.now() - startedAt}ms, ${failed.length} failed`);
  if (failed.length > 0) setTimeout(runPreload, PRELOAD_RETRY_MS);
}

async function startServer(): Promise<void> {
  const PORT = Number(process.env.PORT) || 3000;
  const mode = resolveServerMode({
    nodeEnv: process.env.NODE_ENV,
    npmScript: process.env.npm_lifecycle_event,
    hasBuild: fs.existsSync(path.join(DIST_DIR, 'index.html')),
  });

  const app = createApiApp(mode, () => ({ ...preload.status(), uptimeMs: Date.now() - startedAt }));

  if (mode === 'development') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    registerStaticSite(app, DIST_DIR);
  }

  const bindHost = process.env.HOST?.trim() || '0.0.0.0';
  const server = app.listen(PORT, bindHost, () => {
    console.log(`CivicLedger ${mode} server listening on http://${bindHost}:${PORT}`);
    // The refresh starts after the first load, even when one optional source is still failing.
    void runPreload().then(() => setInterval(rewarm, REWARM_MS).unref());
  });
  server.keepAliveTimeout = KEEP_ALIVE_MS;
}

logUnhandledRejections();
startServer();
