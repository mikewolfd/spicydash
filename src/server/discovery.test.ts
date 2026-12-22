import { DashboardSources } from './dashboardSources.ts';
import { DASHBOARD_DIRECTORY_30 } from '../data/dashboardDirectory.ts';
import { isSourceSearch } from '../utils/officialUrlComposer.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { committeeIndex, committeeNameHistory, DirectoryNames, indexPeople, personMatch, termTable } from './directory.ts';
import {
  formatBillIdLabel,
  formatCongressFilter,
  formatCongressSession,
  subjectBills,
  topicProfile,
} from './topics.ts';
import { createAtlas } from '../utils/graphKernel.ts';
import { duckDbTableFilter } from '../utils/ddkBridge.ts';

const base = { audience: 'publishable', status: 'active', primary_role: 'legislator', as_of: '2026-11-22' };

test('Distinguish published member names from possible given-name matches and retain distinct identities', () => {
  const names = new DirectoryNames();
  const ids = ['aa', 'bb', 'cc'];
  const { byId, byExternal } = indexPeople(
    ids.map(id => ({ ...base, person_id: id, bioguide_id: id.toUpperCase(), canonical_name: 'Richard Dupont',
      audience: id === 'cc' ? 'private' : 'publishable' })),
    [], names, ids.map(id => ({ bioguide_id: id.toUpperCase(), name_first: 'Richard', name_last: 'Dupont',
      name_nickname: id === 'aa' ? 'Dick' : null })));
  const hits = names.search('Dick Dupont');
  assert.deepEqual([...hits.keys()], ['aa', 'bb']);
  assert.equal(hits.get('aa')?.alternative?.kind, 'Published nickname');
  assert.equal(hits.get('bb')?.alternative?.kind, 'Possible nickname match for');
  assert.ok(hits.get('aa')!.score > hits.get('bb')!.score);
  assert.equal(names.search('Dick').has('bb'), false);
  assert.equal(names.search('Dick Dup').has('bb'), false);
  assert.equal(byExternal.get('bb')?.names.length, 0);
  assert.equal(byId.size, 2);
});

test('Common short names missing from the shared list still suggest the formal name', () => {
  const names = new DirectoryNames();
  indexPeople(
    [{ ...base, person_id: 'p1', bioguide_id: 'S000250', canonical_name: 'Stephen Womack' }],
    [], names, [{ bioguide_id: 'S000250', name_first: 'Stephen', name_last: 'Womack' }]
  );
  assert.equal(names.search('steve womack').get('p1')?.alternative?.kind, 'Possible nickname match for');
  assert.equal(names.search('steve').size, 0);
});

test('Choose the latest term that had started on the release date, independent of input order', () => {
  const { byId } = indexPeople([{ ...base, person_id: 'x', canonical_name: 'Member', bioguide_id: 'X' }],
    [{ bioguide_id: 'X', terms: [
      { chamber: 'house', state: 'WA', start: '2021-01-03', end: '2023-01-03' },
      { chamber: 'senate', state: 'WA', start: '2023-01-03', end: '2029-01-03' },
      { chamber: 'house', state: 'WA', district: 0, start: '2029-01-03', end: '2031-01-03' },
    ] }], new DirectoryNames());
  const member = byId.get('x')!;
  assert.match(personMatch(member).subtitle, /^U.S. Senate · WA/);
  // Who the person is, without ID codes.
  assert.doesNotMatch(personMatch({ ...member, candidate: 'S2WA00189' }).subtitle, /bioguide|fec|S2WA00189/i);
  assert.equal(termTable(member).rows[0].cells.state, 'WA at large');
  assert.match(personMatch({ ...member, asOf: '2031-01-03' }).subtitle, /^Former House/);
});

test('Keep historic former names with their dates and exclude expired, future and unknown aliases', () => {
  const names = new DirectoryNames();
  names.addLabels([
    { entity_id: 'org', label_kind: 'former', label: 'Postal Rate Commission', valid_through: '2006-12-20' },
    { entity_id: 'org', label_kind: 'short', label: 'PRC' },
    { entity_id: 'org', label_kind: 'alias', label: 'Expired', valid_through: '2024-12-01' },
    { entity_id: 'org', label_kind: 'alias', label: 'Future', valid_from: '2027-03-01' },
    { entity_id: 'other', label_kind: 'alias', label: 'Other' },
  ], '2026-11-22', id => id === 'org');
  assert.equal(names.search('postal rate commission').get('org')?.alternative?.through, '2006-12-20');
  assert.equal(names.search('prc').get('org')?.alternative?.kind, 'Short name');
  assert.equal(names.byId.get('org')?.length, 2);
  for (const q of ['PR', 'Expired', 'Future', 'Other']) assert.equal(names.search(q).size, 0);
});

const crs = 'urn:ref:atlas-resource-scheme:crs-legislative-subject-terms';
const atlas = createAtlas([
  { resource: 'a', pref_label: 'Medicare payments', scheme: crs },
  { resource: 'b', pref_label: 'Medicare', scheme: crs },
  { resource: 'c', pref_label: 'MEDICARE', scheme: 'court', notations_json: '["151"]' },
  { resource: 'd', pref_label: "Children's health", scheme: crs },
], [
  { subject: 'b', predicate: 'related', object: 'a' },
  { subject: 'b', predicate: 'exactMatch', object: 'c' },
  { subject: 'a', predicate: 'related', object: 'missing' },
]);

test('Rank exact labels before prefixes, group only after scheme filtering and resolve published codes', () => {
  assert.equal(atlas.search('medicare', '', 1, true)[0].resource, 'b');
  assert.equal(atlas.search('medicare', 'court', 1, true)[0].resource, 'c');
  assert.equal(atlas.search('151', 'all', 1)[0].resource, 'c');
  assert.equal(atlas.search('15', 'all', 1).length, 0);
  assert.equal(atlas.exact('c').length, 2);
  assert.equal(atlas.exact('a')[0].related.length, 0);
});

test('Count each bill once for exact subjects and preserve partial coverage and cross-vocabulary scope', async () => {
  const bills = [
    { bill_id: '118-hr-1', subjects: ['Medicare', 'Medicare'] },
    { bill_id: '118-hr-1', subjects: ['Medicare'] },
    { bill_id: '119-s-1', subjects: ['Medicare payments'] },
    { bill_id: '119-s-2', subjects: ['Medicare'] },
  ];
  const result = subjectBills(bills, new Set(['Medicare']));
  assert.equal(result.count, 2);
  assert.deepEqual(result.groups.map(([n]) => n), [119, 118]);
  const page = await topicProfile(atlas.exact('  Medicare  '), 'legal', async () => bills);
  assert.deepEqual(page.stats.map(stat => stat.value), ['2', '2', '2']);
  assert.match(page.stats[1].scopeNote!, /Partial archive/);
  assert.equal(page.stats[2].scopeNote, '1 across vocabularies');
  assert.equal(page.tables.at(-1)?.rows[1].cellDestinations?.term.kind, 'none');
  assert.equal(duckDbTableFilter(page.ddkTables.at(-1)!), "WHERE list_contains(subjects, 'Medicare')");

  // Verify Congress, bill count, and sample bill cells are all clickable links
  assert.equal(formatCongressSession(119), '119th Congress (2025–2026)');
  assert.equal(formatCongressFilter(101), '101st Congress');
  assert.equal(formatBillIdLabel('119-s-2'), 'S. 2');
  const byCong = page.tables.find((t) => t.id === 'topic-bills')!;
  assert.equal(byCong.rows[0].cells.congress, '119th Congress (2025–2026)');
  assert.equal(byCong.rows[0].cells.example, 'S. 2');
  assert.equal(byCong.rows[0].cellDestinations?.congress?.kind, 'dashboard');
  assert.equal(byCong.rows[0].cellDestinations?.count?.kind, 'dashboard');
  assert.equal(byCong.rows[0].cellDestinations?.example?.kind, 'archetype');
  assert.equal(
    byCong.rows[0].cellDestinations?.example?.kind === 'archetype'
      ? byCong.rows[0].cellDestinations.example.archetype
      : null,
    'bill-diff'
  );
  const recentTbl = page.tables.find((t) => t.id === 'topic-recent-bills')!;
  assert.equal(recentTbl.rows.length, 2);
  assert.equal(recentTbl.rows[0].cellDestinations?.bill?.kind, 'archetype');
  assert.equal(recentTbl.rows[0].cellDestinations?.title?.kind, 'archetype');
});

test('The newest bill of a Congress leads the recent list, wherever it sits in the file', async () => {
  const bills = Array.from({ length: 300 }, (_, i) => ({ bill_id: `119-hr-${i + 1}`, subjects: ['Medicare'] }));
  const dateOf = (id: string) => (id === '119-hr-300' ? '2026-12-18' : '2025-03-01');
  const page = await topicProfile(atlas.exact('Medicare'), 'legal', async () => bills, async (ids) =>
    new Map(ids.map((id) => [id, { title: 'A bill', latestActionDate: dateOf(id) }]))
  );
  const recent = page.tables.find((t) => t.id === 'topic-recent-bills')!;
  assert.equal(recent.rows[0].id, 'recent-119-hr-300');
});

test('Escape text in executable subject filters, keep descriptive hints inert, and distinguish failed reads from zero', async () => {
  const page = await topicProfile(atlas.exact('d'), 'legal', async () => []);
  assert.equal(page.tables[1].fetchFailed, true);
  assert.equal(page.stats.length, 1);
  assert.equal(duckDbTableFilter(page.ddkTables.at(-1)!), "WHERE list_contains(subjects, 'Children''s health')");
  assert.equal(duckDbTableFilter({ tableName: 'x', plainRole: '', filterHint: 'Published labels\nLIMIT 1' }), '-- Published labels LIMIT 1');
});

test('Build sources from the actual inputs and reject both missing counts and template-only results', () => {
  const sources = new DashboardSources();
  const example = DASHBOARD_DIRECTORY_30[0];
  assert.throws(() => sources.describe(example), /No verified results/);
  assert.throws(() => sources.count('absent', {}), /Missing catalog count/);
  sources.add('oira_reviews', 'Review times');
  sources.add('oira_reviews', 'Review days');
  assert.equal(sources.count('comment_periods', { comment_periods: 0 }), 0);
  const tables = sources.describe({ ...example, dataSource: 'live' });
  assert.deepEqual(tables.map(t => t.tableName), ['oira_reviews', 'comment_periods']);
  assert.equal(tables[0].plainRole, 'Review days');
});

test('Distinguish FCC filing search from an individual filing, including redirected links', () => {
  assert.ok(isSourceSearch('https://www.fcc.gov/ecfs/search/search-filings/results?q=16-21'));
  assert.ok(!isSourceSearch('https://www.fcc.gov/ecfs/search/search-filings/filing/26110087232'));
  assert.ok(!isSourceSearch('https://www.fcc.gov/ecfs/filing/26110087232'));
});

test('Historical committees round-trip through their code and prior organization links without active membership', () => {
  const old = {
    system_code: 'jcfm00', name: 'Medicare Commission Committee', chamber: 'joint',
    parentCode: '', committee_type: 'other', is_current: false, website: '',
    names: [{ name: 'Bipartisan Commission on the Future of Medicare', start: '1997-08-05', end: '1999-03-16' }],
  };
  const current = { ...old, system_code: 'ssfi00', name: 'Finance Committee', is_current: true };
  const index = committeeIndex([old, current], new Map([['jcfm00', 'org:old'], ['ssfi00', 'org:active']]));
  assert.equal(index.keyFor(old), old.system_code);
  assert.equal(index.lookup('JCFM00'), old);
  assert.equal(index.lookup('org:old'), old);
  assert.equal(index.lookup(index.keyFor(current)), current);
  assert.equal(committeeNameHistory(old).rows[0].cells.end, '1999-03-16');
  const ambiguous = committeeIndex([old, current], new Map([['jcfm00', 'org:x'], ['ssfi00', 'org:x']]));
  assert.equal(ambiguous.lookup('org:x'), undefined);
  assert.equal(ambiguous.keyFor(current), 'ssfi00');
});
