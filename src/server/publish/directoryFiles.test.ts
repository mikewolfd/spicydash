import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import type { GraphEdgeRecord } from '../../types/graph.ts';
import { buildCsrGraphIndex } from '../../utils/csrGraphIndex.ts';
import { forgetSiteFiles } from '../../utils/siteData.ts';
import { DirectoryNames, type Person } from '../directory.ts';
import { loadDirectory } from '../graph/directoryReader.ts';
import type { MultiCatalogDataCache, OrgEntityMeta } from '../graph/graphTypes.ts';
import { MAX_EDGES_IN_ENTRY } from '../graph/recordDirectory.ts';
import { buildDirectoryFiles, describeCommitteeMembers } from './directoryFiles.ts';
import { SiteFiles } from './siteFiles.ts';

const COMPANY = 'org:11';
const CLIENT_COUNT = MAX_EDGES_IN_ENTRY + 5;

const orgOf = (orgId: string, canonicalName: string, orgKind: string): OrgEntityMeta => ({
  orgId, canonicalName, orgKind, parentOrgId: '', secCik: '', uei: '', ein: '', fecCommitteeId: '',
  ldaRegistrantId: '', ldaClientId: '', agencyCode: '', state: '', edgeCount: 1,
});
const edgeOf = (type: string, subject: string, object: string): GraphEdgeRecord => ({
  key: `${subject}|${type}|${object}`, relationshipType: type,
  subjectId: subject, subjectLabel: `Name of ${subject}`, subjectKind: subject.split(':')[0],
  objectId: object, objectLabel: `Name of ${object}`, objectKind: 'organization',
  validFrom: '2024-05-01', isCurrent: false, conflict: false, sourceCatalog: 'spicyentities',
});

function fullDirectory(): MultiCatalogDataCache {
  const witness: Person = { id: 'person:31', name: 'John Smith', role: 'hearing_witness', bioguide: '', candidate: '', asOf: '', terms: [], names: [] };
  const edges = [
    edgeOf('testified_representing', witness.id, COMPANY),
    ...Array.from({ length: CLIENT_COUNT }, (_, i) => edgeOf('lobbies_for', 'org:21', `org:client-${i}`)),
  ];
  const orgs = [orgOf(COMPANY, 'Eli Lilly', 'sec_registrant'), orgOf('org:21', 'Lobbying Firm', 'lda_registrant')];
  const data: Partial<MultiCatalogDataCache> = {
    projectedAsOfDate: '2026-11-22',
    agencies: [],
    agencyOrg: new Map([['urn:ref:federal-register-agency:1', COMPANY]]),
    popularActs: [],
    congressionalCommittees: [
      { system_code: 'ssfi00', name: 'Committee on Finance', chamber: 'Senate', committee_type: 'standing', website: '', is_current: true, parentCode: '', names: [] },
    ],
    committeeOrgIdByCode: new Map([['ssfi00', COMPANY]]),
    edges,
    csrIndex: buildCsrGraphIndex(edges),
    names: new DirectoryNames(),
    people: { byId: new Map([[witness.id, witness]]), byExternal: new Map() },
    orgMetaById: new Map(orgs.map((org) => [org.orgId, org])),
    orgIdByExternalId: new Map([['52-1234567', 'org:21']]),
    externalEntityIdMap: new Map([['sec:0000059478', COMPANY]]),
    edgeCountByEntityId: new Map(),
    atlasConcepts: [],
  };
  return data as MultiCatalogDataCache;
}

const realFetch = globalThis.fetch;
let folder = '';

before(async () => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'directory-'));
  const files = new SiteFiles(folder);
  await buildDirectoryFiles(fullDirectory(), files);
  await files.finish();
  forgetSiteFiles();
  globalThis.fetch = (async (url: string) => {
    const file = path.join(folder, url.replace(/^data\//, ''));
    if (!fs.existsSync(file)) return new Response('', { status: 404 });
    return new Response(gunzipSync(fs.readFileSync(file)), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
});

after(() => {
  globalThis.fetch = realFetch;
  fs.rmSync(folder, { recursive: true });
});

test('a record is found by its ID, its official number, its committee code or name and its agency address', async () => {
  for (const key of [COMPANY, '0000059478', 'ssfi00', 'Senate Committee on Finance', 'urn:ref:federal-register-agency:1']) {
    const directory = await loadDirectory({ about: [key] });
    assert.equal(directory.orgMetaById.get(COMPANY)?.canonicalName, 'Eli Lilly', key);
    assert.equal(directory.externalEntityIdMap.get('sec:0000059478'), COMPANY);
    assert.deepEqual(directory.edges.map((edge) => edge.relationshipType), ['testified_representing']);
    assert.equal(directory.people.byId.get('person:31')?.role, 'hearing_witness', 'the other end can be linked');
  }
});

test('a long list of relationships is loaded only for the record the page is about', async () => {
  assert.equal((await loadDirectory({ about: ['org:21'] })).edges.length, CLIENT_COUNT);
  const linked = await loadDirectory({ linked: ['52-1234567'] });
  assert.equal(linked.orgMetaById.get('org:21')?.canonicalName, 'Lobbying Firm');
  assert.equal(linked.edges.length, 0);
});

test('an unknown record is simply missing', async () => {
  const directory = await loadDirectory({ about: ['org:nobody'] });
  assert.equal(directory.orgMetaById.size, 0);
  assert.equal(directory.csrIndex.getNodeById('org:nobody'), null);
});

test('a committee’s member list gives each party and state after the role', () => {
  const term = { chamber: 'senate', state: 'OH', district: null, party: 'Democrat', start: '2026-12-15', end: '2028-11-07' };
  const people = new Map([['person:a', { id: 'person:a', terms: [term] } as unknown as Person]]);
  const seat = (subjectId: string, roleDetail?: string) =>
    ({ relationshipType: 'committee_member', subjectId, roleDetail }) as GraphEdgeRecord;
  const described = describeCommitteeMembers([seat('person:a', 'Chair'), seat('person:a'), seat('person:b', 'Chair')], people);
  assert.deepEqual(described.map((edge) => edge.roleDetail), ['Chair · Democrat, OH', 'Democrat, OH', 'Chair']);
});
