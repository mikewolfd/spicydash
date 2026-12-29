/** Publishes a small site and checks what a record page can show before the rest of it is read. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { DDK_ALLOWED_CATALOG_HOST, DDK_POINTER_URL } from '../config/catalogUrls.ts';
import type { LiveArchetypeDossier, RecordOpening } from '../types/entities.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import { buildCsrGraphIndex } from '../utils/csrGraphIndex.ts';
import { fetchArchetypeDossier } from '../utils/multiCatalogClient.ts';
import { provideRecordPages } from '../utils/recordPages.ts';
import { forgetSiteFiles, setSiteFileRetries } from '../utils/siteData.ts';
import { createLookupFiler } from './core/lookupFiles.ts';
import { DirectoryNames, type Person } from './directory.ts';
import type { MultiCatalogDataCache, OrgEntityMeta } from './graph/graphTypes.ts';
import { getLiveManifest } from './manifestService.ts';
import { buildDirectoryFiles } from './publish/directoryFiles.ts';
import { LOOKUP_TABLES } from './publish/lookupTables.ts';
import { SiteFiles } from './publish/siteFiles.ts';
import { recordPages } from './recordPages.ts';

const BILL = '118-hr-1';
const COMPANY = 'org:11';
const ROWS: Record<string, Record<string, unknown>[]> = {
  congress_bills: [{ bill_id: BILL, congress: 118, bill_type: 'hr', bill_number: 1, title: 'A long bill', introduced_date: '2023-03-14' }],
  bill_subjects: [{ bill_id: BILL, subjects: ['Energy storage'] }],
};

const memberOf = (bioguide: string, name: string, end: string): Person => ({
  id: `person:${bioguide}`, name, role: 'member_of_congress', bioguide, candidate: '', asOf: '2026-11-22', names: [],
  terms: [{ chamber: 'House', state: 'VT', district: 0, party: 'Democrat', start: '2019-01-03', end }],
});
const people = [memberOf('S000001', 'Ada Serving', '2099-01-03'), memberOf('P000002', 'Ben Middle Past', '2021-01-03')];
const company: OrgEntityMeta = {
  orgId: COMPANY, canonicalName: 'ELI LILLY & Co', orgKind: 'sec_registrant', parentOrgId: '', secCik: '0000059478', uei: '', ein: '',
  fecCommitteeId: '', ldaRegistrantId: '', ldaClientId: '', agencyCode: '', state: 'IN', edgeCount: 0,
};
const directory: Partial<MultiCatalogDataCache> = {
  projectedAsOfDate: '2026-11-22',
  agencies: [],
  agencyOrg: new Map(),
  popularActs: [],
  congressionalCommittees: [],
  committeeOrgIdByCode: new Map(),
  edges: [],
  csrIndex: buildCsrGraphIndex([]),
  names: new DirectoryNames(),
  people: { byId: new Map(people.map((person) => [person.id, person])), byExternal: new Map() },
  orgMetaById: new Map([[COMPANY, company]]),
  orgIdByExternalId: new Map(),
  externalEntityIdMap: new Map(people.map(({ id, bioguide }) => [`bioguide:${bioguide.toLowerCase()}`, id])),
  edgeCountByEntityId: new Map(),
  atlasConcepts: [],
};

const sourceOf = (table: string) => `https://${DDK_ALLOWED_CATALOG_HOST}/${table}.parquet`;
const TABLES = [...new Set(LOOKUP_TABLES.map(({ table }) => table))];

async function publish(files: SiteFiles): Promise<void> {
  await buildDirectoryFiles(directory as MultiCatalogDataCache, files);
  await files.addPage('topic-names', {});
  for (const lookup of LOOKUP_TABLES) {
    const filer = createLookupFiler(lookup, 1);
    filer.add(ROWS[lookup.table] ?? []);
    const name = `lookups/${lookup.table}-by-${lookup.keyColumn}/0000`;
    await files.addPage(name, filer.contents.get(name) ?? {});
  }
  await files.addPage(
    'lookups',
    LOOKUP_TABLES.map((lookup) => ({
      ...lookup, sources: [sourceOf(lookup.table)], totalRows: ROWS[lookup.table]?.length ?? 0, files: 1, congressRange: null,
    }))
  );
  await files.finish();
}

const realFetch = globalThis.fetch;
let folder = '';
let loaded: string[] = [];
let visits = 0;
let unreadable = /^$/;

before(async () => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'record-openings-'));
  await publish(new SiteFiles(folder));
  provideRecordPages(async () => recordPages);
  setSiteFileRetries([]);
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === DDK_POINTER_URL) {
      return Response.json({ release_id: `opening-${visits}`, release_manifest: { remote_key: 'small/manifest.json' } });
    }
    if (url.endsWith('manifest.json')) {
      return Response.json({
        release_id: `opening-${visits}`,
        logical_tables: TABLES.map((table_name) => ({
          table_name, members: [{ url: sourceOf(table_name), size: 100, rows: ROWS[table_name]?.length ?? 0 }],
        })),
      });
    }
    const name = url.replace(/^data\/|\.json\.gz$/g, '');
    loaded.push(name);
    const file = path.join(folder, url.replace(/^data\//, ''));
    if (unreadable.test(name) || !fs.existsSync(file)) return new Response('', { status: 404 });
    return Response.json(JSON.parse(gunzipSync(fs.readFileSync(file)).toString()));
  }) as typeof fetch;
});

after(() => {
  globalThis.fetch = realFetch;
  fs.rmSync(folder, { recursive: true });
});

/** Rows and files are kept between pages, so each visit gets a release of its own and starts with nothing. */
beforeEach(async () => {
  visits += 1;
  unreadable = /^$/;
  await getLiveManifest(true);
  forgetSiteFiles();
  loaded = [];
});

interface Shown {
  opening: RecordOpening;
  /** The files that had been asked for when the opening was shown. */
  after: string[];
}

async function openPage(archetype: EntityArchetypeId, key: string) {
  const shown: Shown[] = [];
  let page: LiveArchetypeDossier | undefined;
  let error: unknown;
  try {
    page = await fetchArchetypeDossier(archetype, key, undefined, (opening) => shown.push({ opening, after: [...loaded] }));
  } catch (err) {
    error = err;
  }
  return { page, error, shown };
}

/** The heading that the finished page has. */
const headingOf = ({ archetype, archetypeLabel, title, subtitle, identifiersHeading, identifiers }: RecordOpening): RecordOpening => ({
  archetype, archetypeLabel, title, subtitle, identifiersHeading, identifiers,
});

test('a bill is named before any other table is read, and nothing is read twice', async () => {
  const { page, shown } = await openPage('bill-diff', BILL);
  assert.ok(page);
  const [first] = shown;
  assert.deepEqual(first.after, ['lookups', 'lookups/congress_bills-by-bill_id/0000']);
  assert.equal(first.opening.title, 'H.R. 1 (118th Congress): A long bill');
  assert.equal(first.opening.title, page.title);
  assert.deepEqual(first.opening.identifiers, page.identifiers);
  assert.deepEqual(loaded, [...new Set(loaded)]);
});

test('a heading leaves out what is not read yet', async () => {
  const { page, shown } = await openPage('bill-diff', BILL);
  assert.match(page?.subtitle ?? '', /^Energy storage · 118th Congress/);
  assert.match(shown[0].opening.subtitle, /^118th Congress/);
});

test('every heading is shown before the links are checked, with all that the page will say', async () => {
  const { page, shown } = await openPage('bill-diff', BILL);
  const last = shown.at(-1)!;
  assert.ok(!last.after.includes('directory-lists'));
  assert.deepEqual(headingOf(last.opening), headingOf(page!));
});

test('a bill that is missing or unreadable has no heading', async () => {
  const missing = await openPage('bill-diff', '118-hr-999');
  assert.equal(missing.page?.notFound, true);
  assert.deepEqual(missing.shown, []);

  unreadable = /^(lookups\/congress_bills|https)/;
  forgetSiteFiles();
  const unread = await openPage('bill-diff', '118-hr-998');
  assert.ok(unread.error);
  assert.deepEqual(unread.shown, []);
});

test('a reader who has left stops the reads that were still to come', async () => {
  const visit = new AbortController();
  visit.abort();
  await assert.rejects(fetchArchetypeDossier('bill-diff', BILL, visit.signal), { name: 'AbortError' });
  assert.deepEqual(loaded, ['lookups', 'lookups/congress_bills-by-bill_id/0000']);
});

test('a company is named from the directory, before its filings are read', async () => {
  const { page, shown } = await openPage('corporate-family', COMPANY);
  assert.ok(page);
  assert.deepEqual(shown[0].opening, headingOf(page));
  assert.match(shown[0].opening.subtitle, /SEC CIK 0000059478/);
  assert.ok(shown[0].after.every((name) => /^directory(-lists|\/)/.test(name)), shown[0].after.join(', '));
});

test('a serving member is named from the directory, a past one only from the members table', async () => {
  // With no way to read the members table, only the directory can give a name.
  unreadable = /^(lookups\/members|https)/;
  const serving = await openPage('member-of-congress', 'S000001');
  assert.ok(serving.error);
  assert.deepEqual(serving.shown.map(({ opening }) => [opening.title, opening.subtitle]), [
    ['Ada Serving', 'U.S. Representative · Democrat · VT (at large) · in Congress 2019–present'],
  ]);
  assert.ok(!serving.shown[0].after.some((name) => name.includes('members')));

  const past = await openPage('member-of-congress', 'P000002');
  assert.ok(past.error);
  assert.deepEqual(past.shown, []);
});
