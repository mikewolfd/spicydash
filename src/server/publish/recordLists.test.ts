import assert from 'node:assert/strict';
import test from 'node:test';
import { DirectoryNames, type Person } from '../directory.ts';
import { DEFINED_RECORD_TYPES } from '../../types/navigation.ts';
import type { LookupTable } from '../core/lookupFiles.ts';
import { DEFINED_LOOKUPS, DEFINED_PAGES } from '../dossiers/definedRecords/index.ts';
import type { MultiCatalogDataCache, OrgEntityMeta } from '../graph/graphTypes.ts';
import { firstOf, listDirectory } from './recordLists.ts';

const personOf = (id: string, name: string, role: string, terms: Person['terms'] = []): Person => ({ id, name, role, bioguide: '', candidate: '', asOf: '', terms, names: [] });
const orgOf = (orgId: string, canonicalName: string, edgeCount: number): OrgEntityMeta => ({
  orgId, canonicalName, orgKind: 'sec_registrant', parentOrgId: '', secCik: '', uei: '', ein: '', fecCommitteeId: '',
  ldaRegistrantId: '', ldaClientId: '', agencyCode: '', state: '', edgeCount,
});
const lawOf = (name: string, table3_key: string) => ({ name, table3_key, usc_title: '1', usc_section: '1', see_also: '' });

function directory(): MultiCatalogDataCache {
  const people = [personOf('person:1', 'Quiet Judge', 'judge'), personOf('person:2', 'Busy Judge', 'judge'), personOf('person:3', 'No Links', 'judge')];
  const orgs = [orgOf('org:1', 'Small Company', 6), orgOf('org:2', 'Large Company', 60)];
  const data = {
    projectedAsOfDate: '2026-11-22',
    agencies: [],
    agencyOrg: new Map(),
    agencyByOrg: new Map(),
    congressionalCommittees: [],
    popularActs: [lawOf('Older Act', '99-500'), lawOf('Newer Act', '117-9'), lawOf('Newest Act', '117-58'), lawOf('Cherokee Agreement Act', '1902:1375')],
    names: new DirectoryNames(),
    people: { byId: new Map(people.map((person) => [person.id, person])), byExternal: new Map() },
    orgMetaById: new Map(orgs.map((org) => [org.orgId, org])),
    externalEntityIdMap: new Map(),
    edgeCountByEntityId: new Map([['person:1', 2], ['person:2', 40]]),
  };
  return data as unknown as MultiCatalogDataCache;
}

test('the directory lists the best connected first, laws by number, and nobody without a connection', () => {
  const lists = listDirectory(directory());
  const titles = (type: 'federal-judge' | 'corporate-family' | 'popular-act') => lists.get(type)?.records.map((record) => record.title);
  assert.deepEqual(titles('federal-judge'), ['Busy Judge', 'Quiet Judge']);
  assert.deepEqual(titles('corporate-family'), ['Large Company', 'Small Company']);
  assert.deepEqual(titles('popular-act'), ['Newest Act', 'Newer Act', 'Older Act', 'Cherokee Agreement Act'], 'also a law from before laws had numbers');
  assert.equal(lists.get('popular-act')?.order, 'Newest first');
  assert.equal(lists.get('federal-judge')?.hasMore, true, 'the directory does not name them all');
});

test('every defined type has a list, because its own lookup is one that the build reads', () => {
  for (const type of DEFINED_RECORD_TYPES) assert.ok(DEFINED_LOOKUPS.includes(DEFINED_PAGES[type].source as LookupTable), type);
});

test('a record that a source lists more than once keeps its highest place', () => {
  const list = firstOf('Highest first', [{ key: '1', title: 'A', detail: '2023', place: 5 }, { key: '2', title: 'B', detail: '2023', place: 7 }, { key: '1', title: 'A', detail: '2024', place: 9 }]);
  assert.deepEqual(list.records.map(({ key, detail }) => [key, detail]), [['1', '2024'], ['2', '2023']]);
});

test('a list says what tells records apart, not their type or their registry number', () => {
  const data = directory();
  data.orgMetaById.set('org:3', { ...orgOf('org:3', 'CENTER FOR STUDIES', 900), orgKind: 'sam_registrant', uei: 'ABC123DEF456', state: 'DC' });
  data.orgMetaById.set('org:2', { ...orgOf('org:2', 'Large Company', 60), secCik: '0000000060' });
  const lists = listDirectory(data);
  assert.equal(lists.get('federal-judge')?.records[0].detail, '40+ connections');
  const companies = lists.get('corporate-family')?.records ?? [];
  assert.deepEqual(companies.map(({ title }) => title).slice(0, 2), ['Large Company', 'Center for Studies'], 'companies that report to the SEC come first');
  for (const { detail } of companies) assert.doesNotMatch(detail, /CIK|UEI/);
});
