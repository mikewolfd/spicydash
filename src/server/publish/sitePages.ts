/** Writes every published file that is not a record: home, dashboards, topics, sources and tables. */
import { ALL_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import { DASHBOARD_CATALOG_26 } from '../../data/dashboardCatalog.ts';
import { SOURCE_GUIDES } from '../../data/sourceRegistry.ts';
import { packConnections, packNeighborhoods } from '../../utils/connectionFile.ts';
import { fetchLiveDdkIndex } from '../../utils/ddkBridge.ts';
import { cutExplorer } from '../../utils/explorerBlocks.ts';
import {
  EXPLORER_PAGE_SIZE,
  pageOfExplorer,
  type ExplorerFirstPages,
} from '../../utils/explorerPages.ts';
import { agencyFileOf, shardOf } from '../../utils/siteData.ts';
import { fileSearchNames } from '../../utils/siteSearch.ts';
import { getLiveActivityFeed } from '../activity/feedService.ts';
import { getCrsTopicBriefing, getCrsTopicsIndex } from '../crsTopicService.ts';
import { buildFederalAgencyDossier } from '../dossiers/archetypes/federalAgencyDossier.ts';
import { buildCommitteeRecords, committeeFileOf } from '../dossiers/archetypes/committeeActivity.ts';
import { buildAllTrades, MEMBER_TRADE_FILES } from '../dossiers/archetypes/memberDisclosures.ts';
import { buildAllMemberScorecards, MEMBER_SCORECARD_FILES } from '../dossiers/archetypes/memberScorecards.ts';
import { getMemberVotes } from '../dossiers/archetypes/memberVotes.ts';
import { validateDossierDestinations } from '../dossiers/linkValidator.ts';
import { loadPublishedExplorer } from '../explorers/explorerService.ts';
import {
  buildAgencyAliases,
  buildAgencyAndCommitteeNameMaps,
  directoryDestination,
} from '../graph/graphIndexBuilders.ts';
import { getGraphSummary } from '../graph/graphQueries.ts';
import { getFederationGraphPayload } from '../graph/graphStore.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import { getLiveManifest } from '../manifestService.ts';
import { loadOpenDockets } from '../openCommentPeriods.ts';
import { getAllLiveInsights, getLiveInsightById } from '../liveInsightsService.ts';
import {
  enrichInsightsWithPrecomputedTrails,
  enrichInsightWithPrecomputedTrails,
  getPrecomputedTrailsBundle,
} from '../precomputedTrailsService.ts';
import { getSourceDetail, getSourcesIndex } from '../sources/sourceCoverageService.ts';
import { getTopicDirectory } from '../topicDirectory.ts';
import { buildDirectoryFiles } from './directoryFiles.ts';
import { buildCompanyLobbyingFiles } from './companyLobbyingFiles.ts';
import { buildEntityConnectionFiles } from './entityConnections.ts';
import { buildLookupFiles } from './lookupTables.ts';
import { buildHearingMeetingFiles, readMeetingVideos, type VideoIndex } from './meetingVideos.ts';
import { buildRecordLists } from './recordLists.ts';
import { loadPublicLaws } from './publicLaws.ts';
import { fileNameAnswers, listNameAnswers } from './nameAnswers.ts';
import { listSearchNames } from './searchNames.ts';
import type { SiteFiles } from './siteFiles.ts';
import { listTopicNames, readBillSubjects } from './topicNames.ts';

const ATTEMPTS = 3;
const TOPICS_AT_ONCE = 4;

/** Builds one page, trying again when a source did not answer. */
export type PageBuilder = (name: string, build: () => Promise<unknown>) => Promise<void>;

export function createPageBuilder(files: SiteFiles, failures: string[]): PageBuilder {
  return async (name, build) => {
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        await files.addPage(name, await build());
        return;
      } catch (err) {
        console.warn(`[publish] ${name}, attempt ${attempt}:`, err);
        if (attempt === ATTEMPTS) failures.push(name);
      }
    }
  };
}

async function runAtOnce<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  const waiting = [...items].reverse();
  await Promise.all(
    Array.from({ length: limit }, async () => {
      for (let item = waiting.pop(); item !== undefined; item = waiting.pop()) await work(item);
    })
  );
}

function buildConnections(data: MultiCatalogDataCache) {
  const { committeeNameByCode } = buildAgencyAndCommitteeNameMaps(data.agencies, data.congressionalCommittees);
  const aliases = new Map([
    ...buildAgencyAliases(data.agencies, data.agencyOrg),
    ...Array.from(committeeNameByCode, ([code, name]): [string, string] => [
      code,
      data.committeeOrgIdByCode.get(code) ?? name.toLowerCase(),
    ]),
  ]);
  return packConnections(data.edges, aliases, (id) => ({
    label: data.people.byId.get(id)?.name ?? data.orgMetaById.get(id)?.canonicalName ?? '',
    destination: directoryDestination(data, id),
  }));
}

async function buildDashboards(page: PageBuilder): Promise<void> {
  await page('trails', () => getPrecomputedTrailsBundle());
  await page('insights', async () => {
    const all = await getAllLiveInsights();
    if (all.failedIds?.length) throw new Error(`Missing dashboards: ${all.failedIds.join(', ')}`);
    return { ...all, insights: await enrichInsightsWithPrecomputedTrails(all.insights) };
  });
  for (const { slug: id } of DASHBOARD_CATALOG_26) {
    await page(`insights/${id}`, async () => {
      const one = await getLiveInsightById(id);
      return { ...one, insight: await enrichInsightWithPrecomputedTrails(one.insight) };
    });
  }
}

/** Each records table, and the first page of all its tabs in one small file. */
async function buildExplorers(files: SiteFiles, page: PageBuilder): Promise<void> {
  for (const { slug: insightId } of DASHBOARD_CATALOG_26) {
    await page(`explore/${insightId}`, async () => {
      const opened = await loadPublishedExplorer(insightId);
      const first: ExplorerFirstPages = { defaultTab: opened.activeTab, tabs: {} };
      const tables = new Map([[opened.activeTab, opened]]);
      for (const { id } of opened.tabs ?? []) {
        if (!tables.has(id)) tables.set(id, await loadPublishedExplorer(insightId, id));
      }
      // Written once all have loaded, because a second attempt starts from the first tab.
      for (const [tab, table] of tables) {
        const cut = cutExplorer(table);
        await files.addPage(`explore/${insightId}/${tab}`, cut?.head ?? table);
        for (const [name, content] of cut?.files ?? []) await files.addPage(`explore/${insightId}/${tab}/${name}`, content);
        first.tabs[tab] = pageOfExplorer(table, { insightId, tab, pageSize: EXPLORER_PAGE_SIZE });
      }
      return first;
    });
  }
}

async function buildTopics(data: MultiCatalogDataCache, page: PageBuilder): Promise<void> {
  const index = await getCrsTopicsIndex();
  await page('topics', async () => index);
  await page('topic-names', async () => listTopicNames(data, await readBillSubjects()));
  const slugs = [...new Set([...index.topics.map((topic) => topic.slug), ...getTopicDirectory(data).bySlug.keys()])];
  await runAtOnce(slugs, TOPICS_AT_ONCE, (slug) =>
    page(`topics/${slug}`, async () => {
      const briefing = await getCrsTopicBriefing(slug);
      const unread = Object.values(briefing?.missingNotes ?? {}).find((note) => note?.includes('could not be loaded'));
      if (unread) throw new Error(unread);
      return briefing;
    })
  );
}

async function buildSources(page: PageBuilder): Promise<void> {
  await page('sources', () => getSourcesIndex());
  for (const { id } of SOURCE_GUIDES) await page(`sources/${id}`, () => getSourceDetail(id));
}

/** Every part of the site that a reader can open without naming a record. */
export async function buildSitePages(
  data: MultiCatalogDataCache,
  files: SiteFiles,
  page: PageBuilder,
  only: ReadonlySet<string>
): Promise<void> {
  const members = [...data.people.byId.values()].flatMap(({ bioguide }) => (bioguide ? [bioguide] : []));
  let videosRead: Promise<VideoIndex> | undefined;
  const readVideos = () => (videosRead ??= readMeetingVideos(data));
  const steps: [string, () => Promise<void>][] = [
    ['activity', () => page('activity', () => getLiveActivityFeed())],
    ['dashboards', () => buildDashboards(page)],
    ['records tables', () => buildExplorers(files, page)],
    ['topics', () => buildTopics(data, page)],
    ['sources', () => buildSources(page)],
    ['agencies', () => buildAgencies(data, page)],
    ['votes', () => buildMemberVotes(page, members)],
    ['trades', () => buildTradeFiles(files)],
    [
      'scorecards',
      async () => addMemberFiles(files, 'member-scorecards', MEMBER_SCORECARD_FILES, await buildAllMemberScorecards()),
    ],
    ['committees', async () => buildCommitteeFiles(data, files, await readVideos())],
    ['hearing meetings', async () => buildHearingMeetingFiles(await readVideos(), files)],
    ['directory', () => buildDirectoryFiles(data, files)],
    ['lookups', () => buildLookupFiles(files, data)],
    ['company lobbying', () => buildCompanyLobbyingFiles(data, files)],
    ['entities', () => buildEntityConnectionFiles(files)],
    [
      'record lists',
      async () => {
        const { lists, names } = await buildRecordLists(await getLiveManifest(), data);
        for (const [type, list] of lists) await page(`records/${type}`, async () => list);
        await page('record-names', async () => names);
      },
    ],
    [
      'connections and names',
      async () => {
        await page('graph-summary', () => getGraphSummary());
        await page('federation', () => getFederationGraphPayload());
        await page('catalog', () => fetchLiveDdkIndex());
        const connections = buildConnections(data);
        await page('connections', async () => connections);
        for (const [name, content] of packNeighborhoods(connections)) await files.addPage(name, content);
        const { always, byWord } = fileSearchNames(listSearchNames(data));
        await page('names', async () => always);
        for (const [name, content] of byWord) await files.addPage(name, content);
        for (const [name, content] of fileNameAnswers(listNameAnswers(data))) await files.addPage(name, content);
        await page('public-laws', async () => loadPublicLaws(await getLiveManifest()));
        await page('open-dockets', async () => loadOpenDockets(await getLiveManifest()));
      },
    ],
  ];
  for (const [name, run] of steps) {
    if (only.size > 0 && !only.has(name)) continue;
    const startedAt = Date.now();
    await run();
    console.log(`[publish] ${name}: ${((Date.now() - startedAt) / 1000).toFixed(0)} s`);
  }
}

/**
 * Each member's votes. The source files list millions of votes by date, not by member, so a
 * browser would have to read all of them for one member.
 */
async function buildMemberVotes(page: PageBuilder, bioguideIds: readonly string[]): Promise<void> {
  for (const id of bioguideIds) await page(`votes/${id.toLowerCase()}`, () => getMemberVotes(id));
}

/** Results for one member each, several members to a file. */
async function addMemberFiles<T>(files: SiteFiles, folder: string, count: number, members: Map<string, T>): Promise<void> {
  const contents = Array.from({ length: count }, (): Record<string, T> => ({}));
  for (const [id, content] of members) contents[parseInt(shardOf(id, count), 16)][id] = content;
  await Promise.all(contents.map((content, n) => files.addPage(`${folder}/${n.toString(16).padStart(4, '0')}`, content)));
}

async function buildTradeFiles(files: SiteFiles): Promise<void> {
  for (const chamber of ['house', 'senate'] as const) {
    await addMemberFiles(files, `${chamber}-trades`, MEMBER_TRADE_FILES, await buildAllTrades(chamber));
  }
}

async function buildCommitteeFiles(data: MultiCatalogDataCache, files: SiteFiles, videos: VideoIndex): Promise<void> {
  const codes = data.congressionalCommittees.map((committee) => committee.system_code);
  for (const [code, record] of await buildCommitteeRecords(codes, videos.byEvent)) await files.addPage(committeeFileOf(code), record);
}

/** Agency profiles, whose sources are the whole archives of rules, reports, filings and orders. */
async function buildAgencies(data: MultiCatalogDataCache, page: PageBuilder): Promise<void> {
  const spec = ALL_ARCHETYPES.find(({ id }) => id === 'federal-agency');
  if (!spec) throw new Error('Unknown record type: federal-agency');
  for (const { resource_iri: key } of data.agencies) {
    await page(agencyFileOf(key), async () =>
      validateDossierDestinations(
        data,
        await buildFederalAgencyDossier({ spec, archetype: spec.id, key, rollupMode: 'legal', data })
      )
    );
  }
}
