/** Publishes a small site with one bill, one member and two laws, opens pages as a reader would, and counts the files they load. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { DDK_ALLOWED_CATALOG_HOST, DDK_POINTER_URL } from '../../config/catalogUrls.ts';
import type { LiveArchetypeDossier } from '../../types/entities.ts';
import type { EntityArchetypeId } from '../../types/navigation.ts';
import { buildCsrGraphIndex } from '../../utils/csrGraphIndex.ts';
import { createAtlas } from '../../utils/graphKernel.ts';
import { forgetSiteFiles, setSiteFileRetries, shardOf } from '../../utils/siteData.ts';
import { createLookupFiler } from '../core/lookupFiles.ts';
import { MEMBER_TRADE_FILES } from '../dossiers/archetypes/memberDisclosures.ts';
import { MEMBER_SCORECARD_FILES } from '../dossiers/archetypes/memberScorecards.ts';
import { DirectoryNames, type Person } from '../directory.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import { getLiveManifest } from '../manifestService.ts';
import { recordPages } from '../recordPages.ts';
import { getTopicDirectory } from '../topicDirectory.ts';
import { buildDirectoryFiles } from './directoryFiles.ts';
import { BILL_AMENDMENTS } from '../dossiers/definedRecords/amendment.ts';
import { LOOKUP_TABLES } from './lookupTables.ts';
import { SiteFiles } from './siteFiles.ts';
import { listTopicNames } from './topicNames.ts';

const BILL = '118-hr-1';
const SENATOR = 'S000001';
const FILES_PER_LOOKUP = 16;
const numbers = Array.from({ length: 40 }, (_, i) => i);
const memberOf = (n: number) => `M${String(n).padStart(6, '0')}`;
const topicOf = (n: number) => `Subject ${String(n).padStart(2, '0')}`;
const TERM_WITHOUT_TOPIC = 'Government paperwork';
const SUBJECTS = [...numbers.map(topicOf), TERM_WITHOUT_TOPIC, 'Retired subject'];

const ROWS: Record<string, Record<string, unknown>[]> = {
  congress_bills: [{ bill_id: BILL, congress: 118, bill_type: 'hr', bill_number: 1, title: 'A long bill' }],
  bill_subjects: [{ bill_id: BILL, subjects: SUBJECTS }],
  bill_cosponsors: [...numbers.map(memberOf), 'X999999'].map((bioguide_id, i) => ({
    bill_id: BILL, cosponsor_index: i, bioguide_id, full_name: `Rep. Member, No ${i} [D-VA-7]`, party: 'D', state: 'VA', district: '7',
  })),
  amendments: [{ amendment_id: '118-hamdt-5', amended_bill_id: BILL, purpose: 'To shorten it.', sponsor_full_name: 'Rep. Doe' }],
  cbo_cost_estimates: [
    { bill_id: BILL, publication_id: 60001, pub_date: '2023-03-24', title: 'H.R. 1' },
    { bill_id: '118-hr-2', publication_id: 60002, pub_date: '2023-05-11', title: 'H.R. 2' },
  ],
  members: [{ bioguide_id: SENATOR, name_official_full: 'Ada Senator', name_last: 'Senator' }],
  member_terms: [
    { bioguide_id: SENATOR, term_type: 'rep', term_start: '2011-01-05', term_end: '2015-01-03', term_state: 'VA', term_district: 7 },
    { bioguide_id: SENATOR, term_type: 'sen', term_start: '2015-01-03', term_end: '2021-01-03', term_state: 'VA' },
  ],
  administration_policy_bill_links: [{ bill_id: BILL, statement_id: 'SAP-1' }],
  administration_policy_statements: [
    { statement_id: 'SAP-1', administration: 'biden', document_title: 'On this bill', date_issued: '2023-03-27' },
    { statement_id: 'SAP-2', administration: 'biden', document_title: 'On another bill', date_issued: '2023-05-08' },
  ],
};

const SCHEME = 'urn:ref:atlas-resource-scheme:crs-policy-areas';
/** Only some lists of terms get topic pages. */
const OTHER_SCHEME = 'urn:ref:atlas-resource-scheme:another-list';
const concepts = [
  ...numbers.map((n) => ({ resource: `urn:c:${n}`, pref_label: topicOf(n), scheme: SCHEME })),
  { resource: 'urn:c:paperwork', pref_label: TERM_WITHOUT_TOPIC, scheme: OTHER_SCHEME },
];
const atlas = createAtlas(concepts, [], new Map([[SCHEME, 'CRS'], [OTHER_SCHEME, 'Another list']]));
const topicSlugFor = (name: string) => getTopicDirectory({ atlas }).slugFor(name);

const lawOf = (name: string, usc_section: string, see_also = '') => ({
  name, name_key: name.toLowerCase(), content_type: '', table3_key: '', usc_title: '33', usc_section, see_also,
  see_also_key: see_also.toLowerCase(), release_point: '', statutes_at_large_volume: '', statutes_at_large_page: '',
});
const popularActs = [lawOf('Clean Water Act', '1251'), lawOf('Federal Water Pollution Control Act', '1251')];

function fullDirectory(): MultiCatalogDataCache {
  const members = numbers.map((n): Person => ({
    id: `person:${n}`, name: `Member ${n}`, role: 'member_of_congress', bioguide: memberOf(n), candidate: '', asOf: '', terms: [], names: [],
  }));
  const data: Partial<MultiCatalogDataCache> = {
    projectedAsOfDate: '2026-11-22',
    agencies: [],
    agencyOrg: new Map(),
    popularActs,
    congressionalCommittees: [],
    committeeOrgIdByCode: new Map(),
    edges: [],
    csrIndex: buildCsrGraphIndex([]),
    names: new DirectoryNames(),
    people: { byId: new Map(members.map((person) => [person.id, person])), byExternal: new Map() },
    orgMetaById: new Map(),
    orgIdByExternalId: new Map(),
    externalEntityIdMap: new Map(members.map((person) => [`bioguide:${person.bioguide.toLowerCase()}`, person.id])),
    edgeCountByEntityId: new Map(),
    atlas,
    atlasConcepts: concepts as unknown as MultiCatalogDataCache['atlasConcepts'],
    topicSlugFor,
  };
  return data as MultiCatalogDataCache;
}

const FILED = [...LOOKUP_TABLES, BILL_AMENDMENTS];
const sourceOf = (table: string) => `https://${DDK_ALLOWED_CATALOG_HOST}/${table}.parquet`;

async function publish(files: SiteFiles): Promise<void> {
  await buildDirectoryFiles(fullDirectory(), files);
  await files.addPage('topic-names', listTopicNames({ atlas }, SUBJECTS));
  const stat = { label: 'Senate stock trades', value: '3' };
  await files.addPage(`senate-trades/${shardOf(SENATOR, MEMBER_TRADE_FILES)}`, { [SENATOR]: { table: null, stat } });
  await files.addPage(`house-trades/${shardOf(SENATOR, MEMBER_TRADE_FILES)}`, {});
  const rating = { scorecardId: 'a', scorecardTitle: 'A scorecard', publisher: 'A group', year: '2020', score: '80%', scale: 'percent', url: '' };
  await files.addPage(`member-scorecards/${shardOf(SENATOR, MEMBER_SCORECARD_FILES)}`, { [SENATOR]: [rating] });
  for (const lookup of FILED) {
    const filer = createLookupFiler(lookup, FILES_PER_LOOKUP);
    filer.add(ROWS[lookup.table] ?? []);
    for (let n = 0; n < FILES_PER_LOOKUP; n++) {
      const name = `lookups/${lookup.table}-by-${lookup.keyColumn}/${n.toString(16).padStart(4, '0')}`;
      await files.addPage(name, filer.contents.get(name) ?? {});
    }
  }
  await files.addPage(
    'lookups',
    FILED.map((lookup) => ({
      ...lookup,
      coverage: { state: 'complete', count: 1 },
      sources: [sourceOf(lookup.table)],
      totalRows: ROWS[lookup.table]?.length ?? 0,
      files: FILES_PER_LOOKUP,
      congressRange: null,
    }))
  );
  await files.finish();
}

const realFetch = globalThis.fetch;
let folder = '';
let loaded: string[] = [];
let visits = 0;
/** Changes a published file before the page reads it, or removes it by returning undefined. */
let publishedAs: (name: string, content: Record<string, unknown>) => unknown = (_, content) => content;

before(async () => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'bill-page-'));
  await publish(new SiteFiles(folder));
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === DDK_POINTER_URL) {
      return Response.json({ release_id: `visit-${visits}`, release_manifest: { remote_key: 'small/manifest.json' } });
    }
    if (url.endsWith('manifest.json')) {
      return Response.json({
        release_id: `visit-${visits}`,
        published_at: '2026-12-20T06:00:00Z',
        logical_tables: [...new Set(FILED.map(({ table }) => table))].map((table_name) => ({
          table_name,
          members: [{ url: sourceOf(table_name), size: 100, rows: ROWS[table_name]?.length ?? 0 }],
        })),
      });
    }
    loaded.push(url.replace(/^data\/|\.json\.gz$/g, ''));
    const file = path.join(folder, url.replace(/^data\//, ''));
    const content = fs.existsSync(file) ? publishedAs(loaded.at(-1)!, JSON.parse(gunzipSync(fs.readFileSync(file)).toString())) : undefined;
    return content === undefined ? new Response('', { status: 404 }) : Response.json(content);
  }) as typeof fetch;
});

after(() => {
  globalThis.fetch = realFetch;
  fs.rmSync(folder, { recursive: true });
});

beforeEach(() => {
  publishedAs = (_, content) => content;
});

/** Rows and files are kept between pages, so each visit gets a release of its own and starts with nothing. */
async function openPage(archetype: EntityArchetypeId, key: string): Promise<LiveArchetypeDossier> {
  visits += 1;
  await getLiveManifest(true);
  forgetSiteFiles();
  loaded = [];
  return recordPages.buildRecordPage(archetype, key);
}
const openBill = (key = BILL) => openPage('bill-diff', key);
const loadedFrom = (start: string) => loaded.filter((name) => name.startsWith(start));
const rowsOf = (page: LiveArchetypeDossier, table: string) => page.tables.find(({ id }) => id === table)?.rows ?? [];

test('a page with many subjects and cosponsors opens directory files only for names that no list has', async () => {
  const page = await openBill();
  const subjects = new Map(rowsOf(page, 'bill-subjects').map((row) => [row.cells.subject, row.cellDestinations?.subject]));
  const cosponsors = rowsOf(page, 'bill-cosponsors').map((row) => row.cellDestinations?.name?.kind ?? 'none');

  assert.equal(subjects.size, SUBJECTS.length);
  assert.equal([...subjects.values()].filter((link) => link?.kind === 'topic').length, numbers.length);
  assert.equal(subjects.get(TERM_WITHOUT_TOPIC)?.kind, 'archetype', 'a term without a topic page still has a page of its own');
  assert.equal(subjects.get('Retired subject')?.kind ?? 'none', 'none');
  assert.deepEqual(cosponsors, [...numbers.map(() => 'archetype'), 'none'], 'an unknown member is plain text');
  assert.deepEqual(loadedFrom('directory/'), [], 'the lists settle every name');
  assert.deepEqual(loadedFrom('popular-acts'), [], 'this page links to no law');
});

test('files from an older build give the same bill page', async () => {
  const page = await openBill();
  /** The names that have a topic page were once the whole list. */
  const topicsOnly = (names: object) => Object.fromEntries(Object.entries(names).filter(([, slug]) => slug));
  for (const olderNames of [topicsOnly, () => undefined]) {
    publishedAs = (name, content) => {
      if (name === 'topic-names') return olderNames(content);
      return name === 'directory-lists' ? { ...content, memberIds: undefined, popularActs } : content;
    };
    assert.deepEqual(await openBill(), page);
    assert.ok(loadedFrom('directory/').length > numbers.length, 'each name is looked up on its own');
  }
});

test('a law page loads the index of laws, wherever the build put it, and keeps its links', async () => {
  const page = await openPage('popular-act', '33 U.S.C. § 1251');
  const laws = page.tables.flatMap(({ rows }) => rows.map((row) => row.cellDestinations?.act?.kind));
  assert.deepEqual(laws, ['archetype', 'archetype']);
  assert.deepEqual(loadedFrom('popular-acts'), ['popular-acts']);

  publishedAs = (name, content) => {
    if (name === 'popular-acts') return undefined;
    return name === 'directory-lists' ? { ...content, popularActs } : content;
  };
  assert.deepEqual(await openPage('popular-act', '33 U.S.C. § 1251'), page);
  assert.deepEqual(loadedFrom('popular-acts'), [], 'an older build has it in the lists');
});

test('reviews of a bill are read by ID, and only for this bill', async () => {
  const page = await openBill();
  assert.deepEqual(rowsOf(page, 'bill-cost-estimates').map((row) => row.id), ['cbo-60001']);
  assert.deepEqual(rowsOf(page, 'bill-white-house').map((row) => row.cells.statement), ['On this bill']);
  assert.deepEqual(rowsOf(page, 'bill-amendments').map((row) => row.cells.amendment), ['House Amendment 5']);
  assert.equal(page.unreadTables, undefined);
});

test('a bill loads one file from each table, however its address is written', async () => {
  for (const key of [BILL, 'HR1-118']) {
    const page = await openBill(key);
    assert.equal(page.title, 'H.R. 1 (118th Congress): A long bill', key);
    const tables = loadedFrom('lookups/').map((name) => name.split('/')[1]);
    assert.ok(tables.includes('congress_bills-by-bill_id'), key);
    assert.deepEqual(tables, [...new Set(tables)], key);
  }
});

test('a member page reads small files only, and no whole source table', async () => {
  const page = await openPage('member-of-congress', SENATOR);
  const stats = new Map(page.stats.map(({ label, value }) => [label, value]));
  assert.deepEqual([stats.get('Terms served'), stats.get('Scorecards'), stats.get('Senate stock trades')], ['2', '1', '3']);
  assert.equal(page.unreadTables, undefined);
  assert.deepEqual(loadedFrom('http'), []);
  assert.equal(loadedFrom('member-scorecards/').length + loadedFrom('senate-trades/').length + loadedFrom('house-trades/').length, 3);
});

test('a page gives the date of the data release that it read', async () => {
  assert.equal((await openPage('member-of-congress', SENATOR)).dataDate, 'Dec 20, 2026');
});

test('a member file that fails to load is named, and never shown as "none"', async () => {
  setSiteFileRetries([]);
  publishedAs = (name, content) => (/^(?:member-scorecards|senate-trades)\//.test(name) ? undefined : content);
  const page = await openPage('member-of-congress', SENATOR);
  assert.deepEqual([...(page.unreadTables ?? [])].sort(), ['scorecard_member_ratings', 'senate_disclosure_transactions']);
  const shown = page.stats.filter(({ label }) => /Scorecards|Senate stock/.test(label)).map(({ coverage }) => coverage?.state);
  assert.deepEqual(shown, ['failed', 'failed']);
});
