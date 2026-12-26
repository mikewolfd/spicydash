/**
 * Writes the pages that people share (see src/utils/sharePages.ts) into the built site, from the
 * findings that `npm run data` made. Runs after `vite build`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { ABOUT_PAGES, isAboutPageId } from '../src/data/aboutPages.ts';
import { DASHBOARD_CATALOG_26 } from '../src/data/dashboardCatalog.ts';
import { SITE_NAME, SITE_PURPOSE } from '../src/data/siteName.ts';
import type { InsightDashboard, TopicBriefingPayload } from '../src/types/entities.ts';
import { spellOutMoney } from '../src/utils/readerText.ts';
import { sharePageHtml, sharePathOf, type SharedPage } from '../src/utils/sharePages.ts';

const DIST = path.resolve('dist');

function readData<T>(name: string): T | null {
  const file = path.join(DIST, 'data', `${name}.json.gz`);
  // A build without data, as in the automatic checks, still gets a page for each dashboard.
  return fs.existsSync(file) ? (JSON.parse(gunzipSync(fs.readFileSync(file)).toString('utf8')) as T) : null;
}

function writePage(page: SharedPage, title: string, finding: string): void {
  const folder = path.join(DIST, sharePathOf(page));
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'index.html'), sharePageHtml(page, title, finding));
}

for (const { slug, title, cardSummary } of DASHBOARD_CATALOG_26) {
  const built = readData<{ insight: InsightDashboard }>(`insights/${slug}`);
  writePage({ kind: 'dashboard', id: slug }, title, spellOutMoney(built?.insight.cardHeadline || cardSummary));
}

writePage({ kind: 'about' }, `How to use ${SITE_NAME}, with or without AI`, SITE_PURPOSE);
for (const [page, { title, summary }] of Object.entries(ABOUT_PAGES)) {
  if (isAboutPageId(page)) writePage({ kind: 'about', page }, title, summary);
}

const topicFolder = path.join(DIST, 'data', 'topics');
const topicFiles = fs.existsSync(topicFolder) ? fs.readdirSync(topicFolder).filter((file) => file.endsWith('.json.gz')) : [];
for (const file of topicFiles) {
  const topic = readData<TopicBriefingPayload>(`topics/${file.replace(/\.json\.gz$/, '')}`);
  if (topic) writePage({ kind: 'topic', id: topic.slug }, topic.name, topic.plainSummary);
}
console.log(`Pages to share: ${DASHBOARD_CATALOG_26.length} dashboards, ${topicFiles.length} topics and About`);
