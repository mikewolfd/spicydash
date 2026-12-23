import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import type { GraphEdgeRecord } from '../../../types/graph.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import type { EntityArchetypeId } from '../../../types/navigation.ts';
import { buildCsrGraphIndex } from '../../../utils/csrGraphIndex.ts';
import { committeeIndex, DirectoryNames, type Person } from '../../directory.ts';
import type { MultiCatalogDataCache, OrgEntityMeta, RefspecAgencyRow } from '../../graph/graphTypes.ts';
import {
  attachGraphConnectionsToDossier,
  buildCandidateMatchesDossier,
  buildNotFoundDossier,
} from '../dossierContext.ts';
import { resolveRelationshipOwner } from '../../graph/entityRelationships.ts';
import { buildEntityGraphSummaryAndStats } from './entityGraphDossierTransforms.ts';
import { resolveEntityGraphRecord } from './entityGraphResolver.ts';
import {
  buildAgencyHierarchyTable,
  matchAgencyAtlasConcepts,
  matchTreasuryAccounts,
} from './federalAgencyMatching.ts';
import { buildAgencyOiraTable } from './federalAgencyTables.ts';

const specOf = (id: EntityArchetypeId) => ALL_ARCHETYPES.find((a) => a.id === id)!;

const org = (orgId: string, canonicalName: string, orgKind: string, extra: Partial<OrgEntityMeta> = {}): OrgEntityMeta => ({
  orgId, canonicalName, orgKind, parentOrgId: '', secCik: '', uei: '', ein: '', fecCommitteeId: '', ldaRegistrantId: '', ldaClientId: '', agencyCode: '', state: '', edgeCount: 1, ...extra,
});
const person = (id: string, name: string, role: string): Person => ({
  id, name, role, bioguide: '', candidate: '', asOf: '2026-11-22', terms: [], names: [],
});
const edge = (type: string, subject: [string, string], object: [string, string], validFrom = '2024-05-01'): GraphEdgeRecord => ({
  key: `${subject[0]}|${type}|${object[0]}|${validFrom}`, relationshipType: type,
  subjectId: subject[0], subjectLabel: subject[1], subjectKind: subject[0].split(':')[0],
  objectId: object[0], objectLabel: object[1], objectKind: 'organization',
  validFrom, isCurrent: false, conflict: false, sourceCatalog: 'spicyentities',
});

const LILLY: [string, string] = ['org:11', 'ELI LILLY & Co'];
const VERMEER: [string, string] = ['org:21', 'Vermeer Equipment of Texas, LLC'];
const VERMEER_PAC: [string, string] = ['org:22', 'VERMEER EQUIPMENT OF TEXAS PAC'];
const HARTMAN: [string, string] = ['person:31', 'Barry M. Hartman'];
const JUSTICE: [string, string] = ['org:41', 'Justice Department'];

function makeData(): MultiCatalogDataCache {
  const orgs = [
    org(...LILLY, 'sec_registrant', { secCik: '0000059478' }),
    org('org:12', 'Eli Lilly and Company', 'sam_registrant'),
    org('org:51', 'People Inc.', 'sec_registrant'),
    org('org:52', 'PEOPLE INC', 'sam_registrant'),
    org(...VERMEER, 'sam_registrant'),
    org(...VERMEER_PAC, 'political_committee', { fecCommitteeId: 'C00535179' }),
  ];
  const people = [person(...HARTMAN, 'lobbyist'), person('person:32', 'John Smith', 'hearing_witness'), person('person:33', 'John Smith', 'lobbyist')];
  const edges = [
    edge('ten_percent_owner_of', ['org:61', 'Lilly Endowment Inc'], LILLY),
    edge('ten_percent_owner_of', ['org:61', 'Lilly Endowment Inc'], LILLY, '2025-05-01'),
    edge('testified_representing', ['person:32', 'John Smith'], LILLY, '2023-05-10'),
    edge('testified_representing', ['person:33', 'John Smith'], LILLY, '2021-03-02'),
    edge('connected_organization', VERMEER_PAC, VERMEER),
    edge('former_official_of', HARTMAN, JUSTICE),
  ];
  const names = new DirectoryNames();
  for (const o of orgs) names.add(o.orgId, o.canonicalName);
  for (const p of people) names.add(p.id, p.name);
  const data: Partial<MultiCatalogDataCache> = {
    edges,
    csrIndex: buildCsrGraphIndex(edges),
    names,
    people: { byId: new Map(people.map((p) => [p.id, p])), byExternal: new Map() },
    orgMetaById: new Map(orgs.map((o) => [o.orgId, o])),
    orgIdByExternalId: new Map(),
    externalEntityIdMap: new Map([['sec:0000059478', 'org:11'], ['sec:0000050454', 'org:51']]),
    committeeOrgIdByCode: new Map(),
    committees: committeeIndex([], new Map()),
    congressionalCommittees: [],
    agencyByOrg: new Map(),
    relationshipCounts: { ten_percent_owner_of: 2, connected_organization: 1 },
  };
  return data as MultiCatalogDataCache;
}

const resolve = (archetype: EntityArchetypeId, key: string) =>
  resolveEntityGraphRecord(makeData(), specOf(archetype), archetype, key);
const describeRecord = (archetype: EntityArchetypeId, key: string) =>
  buildEntityGraphSummaryAndStats('Nov 22, 2026', resolve(archetype, key));

describe('which record a key opens', () => {
  it('treats a relationship type as no record at all', () => {
    assert.equal(resolve('corporate-family', 'ten_percent_owner_of').isUnresolvedEntity, true);
    assert.equal(resolve('pac-committee', 'connected_organization').isUnresolvedEntity, true);
  });

  it('opens a name only when one record of that type carries it', () => {
    assert.equal(resolve('corporate-family', 'Eli Lilly and Company').canonicalEntityId, 'org:12');
    const people = resolve('corporate-family', 'People Inc');
    assert.equal(people.isUnresolvedEntity, true);
    assert.deepEqual(people.nameCandidates.map((c) => c.key), ['org:51', 'org:52']);
    assert.equal(resolve('lobbyist-witness', 'John Smith').nameCandidates.length, 2);
    assert.equal(resolve('lobbyist-witness', 'John Smith').allEdges.length, 0);
  });

  it('opens an official ID', () => {
    assert.equal(resolve('corporate-family', '59478').canonicalEntityId, 'org:11');
    assert.equal(resolve('lobbyist-witness', 'person:32').allEdges.length, 1);
  });
});

describe('whose relationships a page lists', () => {
  const owner = (archetype: EntityArchetypeId, key: string) =>
    resolveRelationshipOwner(makeData(), archetype, key).canonicalId;

  it('reads a number by the numbering system of the record type', () => {
    assert.equal(owner('corporate-family', '59478'), LILLY[0]);
    // The same digits as Lilly's SEC number, but these are a judge, a rule and a hospital.
    assert.equal(owner('federal-judge', '59478'), undefined);
    assert.equal(owner('federal-rule', '59478'), undefined);
    assert.equal(owner('hospital-research', '59478'), undefined);
  });

  it('finds nobody for a bill or a place', () => {
    assert.equal(owner('bill-diff', '118-hr-82'), undefined);
    assert.equal(owner('place-district', 'VA'), undefined);
  });
});

describe('what a page says about its relationships', () => {
  const labels = (archetype: EntityArchetypeId, key: string) =>
    describeRecord(archetype, key).stats.slice(1).map((x) => `${x.label}: ${x.value} ${x.unit}`);

  it('describes each side of a relationship in its own words', () => {
    assert.deepEqual(labels('lobbyist-witness', 'person:31'), ['Past government posts: 1 record']);
    assert.deepEqual(labels('pac-committee', 'org:22'), ['Connected organizations: 1 organization']);
    assert.deepEqual(labels('corporate-family', 'org:21'), ['Connected PACs: 1 committee']);
    const witness = describeRecord('lobbyist-witness', 'person:32').stats[1];
    assert.match(witness.plainNote, /this witness/);
  });

  it('counts owners, not links between them and the company', () => {
    assert.ok(labels('corporate-family', 'org:11').includes('Owners of 10% or more: 1 owner'));
  });

  it('opens with facts about the company', () => {
    const { plainSummary } = describeRecord('corporate-family', 'org:11');
    assert.match(plainSummary, /^Lilly Endowment Inc\.? reported owning 10% or more of Eli Lilly/);
    assert.match(plainSummary, /testified to Congress 2 times, most recently on May 10, 2023\./);
    assert.doesNotMatch(plainSummary, /disagreement|linked record|\.\./);
  });
});

describe('attaching relationships to a specialized profile', () => {
  const profile = (archetype: EntityArchetypeId, key: string, title: string): LiveArchetypeDossier => ({
    ...buildNotFoundDossier(specOf(archetype), key, 'legal'), notFound: undefined, title, identifiers: [],
  });
  const attachedTo = (archetype: EntityArchetypeId, key: string, title = key) =>
    attachGraphConnectionsToDossier(makeData(), profile(archetype, key, title)).graphNodeId;

  it('never uses a name, even one that is unique in the graph', () => {
    assert.equal(attachedTo('foreign-principal', 'Vermeer Equipment of Texas, LLC'), undefined);
    assert.equal(attachedTo('healthcare-provider', '1992903769', 'Barry M. Hartman'), undefined);
  });

  it('never brings in the relationships of a person or organization that a record only mentions', () => {
    const data = makeData();
    data.externalEntityIdMap!.set('bioguide:h000001', HARTMAN[0]);
    const withId = (archetype: EntityArchetypeId, key: string, label: string, value: string) =>
      attachGraphConnectionsToDossier(data, {
        ...profile(archetype, key, key), identifiers: [{ label, value, system: 'plain' }],
      }).graphNodeId;
    assert.equal(withId('bill-diff', '118-hr-82', 'Sponsor Bioguide', 'H000001'), undefined);
    assert.equal(withId('member-of-congress', 'H000001', 'Bioguide', 'H000001'), HARTMAN[0]);
  });

  it('attaches nobody to a page that lists several records', () => {
    const list = buildCandidateMatchesDossier(
      specOf('corporate-family'), '0000059478', 'legal',
      [{ key: 'org:11', name: 'Eli Lilly', detail: '' }, { key: 'org:12', name: 'Eli Lilly', detail: '' }],
      'Type and place'
    );
    const attached = attachGraphConnectionsToDossier(makeData(), list);
    assert.equal(attached.graphNodeId, undefined);
    assert.deepEqual(attached.relationships, []);
  });

  it('does not read a hospital number as a company number', () => {
    assert.equal(attachedTo('hospital-research', '050454'), undefined);
    assert.equal(attachedTo('corporate-family', '0000059478'), 'org:11');
  });
});

it('a missing record tells the reader what to do next', () => {
  const missing = buildNotFoundDossier(specOf('foreign-principal'), 'Huawey', 'legal');
  assert.match(missing.plainSummary, /no foreign client or U\.S\. agent for “Huawey”.*search by name/i);
  assert.equal(missing.suggestedSearchQuery, 'Huawey');
  assert.doesNotMatch(missing.plainSummary, /catalog|snapshot|loaded/i);
});

describe('agency pages', () => {
  const agency = (name: string, short_name = ''): RefspecAgencyRow => ({
    resource_iri: `urn:${name}`, fr_id: '1', slug: '', name, short_name, parent: '', regulations_gov_codes: [], current_successors: [],
  });
  const concept = (resource: string, pref_label: string, scheme = 'urn:treasury-account-symbol-structure') => ({
    resource, pref_label, scheme, definition: '', notations_json: '[]',
  });
  // Real Treasury labels, including the publisher's own misspelling of the FCC.
  const accounts = [
    concept('urn:ref:treasury-account:011X1', 'Executive Office of the President — Gifts and Donations, the White House Conference on Drug Abuse and Control, Executive Office of the President'),
    concept('urn:ref:treasury-account:011X6875', 'Executive Office of the President — Suspense, White House Office'),
    concept('urn:ref:treasury-account:027X0100', 'Federal Communication Commission — Salaries and Expenses'),
    concept('urn:ref:treasury-account:027X5183', 'Federal Communications Commission — Universal Service Fund'),
    concept('urn:ref:treasury-account:012X2701', 'Department of Agriculture — USDA Disaster Assistance, Farm Service Agency, Agriculture'),
  ];
  const accountsOf = (name: string) =>
    matchTreasuryAccounts(accounts, name).map((a) => a.resource.split(':').pop());

  it('gives an agency its own Treasury accounts only', () => {
    assert.deepEqual(accountsOf('The White House Office'), ['011X6875']);
    assert.deepEqual(accountsOf('Federal Communications Commission'), ['027X0100', '027X5183']);
    assert.deepEqual(accountsOf('Farm Service Agency'), ['012X2701']);
    assert.deepEqual(accountsOf('Agriculture Department'), ['012X2701']);
  });

  it('matches legal subjects on the whole agency name', () => {
    const subjects = [
      concept('urn:a', 'Employee Conduct, Labor Department', 'urn:cfr-subject-index'),
      concept('urn:b', 'Slave-Labor Departmental Records', 'urn:cfr-subject-index'),
    ];
    const { matchedLegalConcepts } = matchAgencyAtlasConcepts(subjects, agency('Labor Department'), 'Labor Department');
    assert.deepEqual(matchedLegalConcepts.map((c) => c.resource), ['urn:a']);
  });

  it('writes alternate names as names', () => {
    const alias = (name_key: string, fr_relation: string) => ({ alias_id: name_key, name_key, fr_resource: '', fr_publisher_name: '', fr_relation, reasoning: '' });
    const table = buildAgencyHierarchyTable([], agency('Personnel Management Office'), [
      alias('office of personnel management', 'same'),
      alias('department of interior s office of insular affairs', 'partOf'),
      alias('retirement board', ''),
    ]);
    assert.deepEqual(table?.rows.map((r) => [r.cells.name, r.cells.kind]), [
      ['Office of Personnel Management', 'Alternate name'],
      ["Department of Interior's Office of Insular Affairs", 'Part of this agency'],
      ['Retirement Board', 'Related name'],
    ]);
  });

  it('calls a fully read rule table complete and links each rule to its page', () => {
    const rules = Array.from({ length: 120 }, (_, i) => ({
      rin: `0938-AA${String(i).padStart(2, '0')}`, agencyCode: 'CMS', agencyName: 'CMS', title: `Rule ${i}`, stage: 'Final Rule', status: 'Concluded', receivedDate: '2024-01-01', econSignificant: false,
    }));
    const slices = { oiraSampleSize: 49256, oiraTableTotalRows: 49256 } as Parameters<typeof buildAgencyOiraTable>[2];
    const table = buildAgencyOiraTable(rules, 150, slices);
    assert.equal(table.isSampled, false);
    assert.equal(table.totalMatches, 120);
    assert.match(table.scopeNote ?? '', /^Showing the 100 most recent of 120 rules\./);
    assert.doesNotMatch(table.scopeNote ?? '', /sample/);
    const dest = table.rows[0].cellDestinations?.title;
    assert.equal(dest?.kind === 'archetype' && `${dest.archetype}/${dest.key}`, 'federal-rule/0938-AA00');

    const partial = buildAgencyOiraTable(rules, null, { ...slices, oiraSampleSize: 1000 });
    assert.equal(partial.isSampled, true);
    assert.match(partial.scopeNote ?? '', /1,000 of 49,256 reviews were checked/);
  });
});

describe('what a court page says about its judges', () => {
  it('says how many are serving now, counting each judge once', () => {
    const data = makeData();
    const court: [string, string] = ['org:71', 'Supreme Court of the United States'];
    const edges = [
      { ...edge('judge_of', ['person:71', 'Judge One'], court, '1991-10-23'), isCurrent: true },
      { ...edge('judge_of', ['person:71', 'Judge One'], court, '1990-01-01'), isCurrent: true },
      edge('judge_of', ['person:72', 'Judge Two'], court, '1981-09-25'),
    ];
    data.edges = edges;
    data.csrIndex = buildCsrGraphIndex(edges);
    data.orgMetaById.set(court[0], org(...court, 'court'));
    data.names.add(...court);
    const page = buildEntityGraphSummaryAndStats('Nov 22, 2026', resolveEntityGraphRecord(data, specOf('court'), 'court', court[0]));
    assert.match(JSON.stringify(page), /2 federal judges are on record for [^"]*, 1 currently serving\./);
  });
});
