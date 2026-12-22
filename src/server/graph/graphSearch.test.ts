import assert from 'node:assert/strict';
import test from 'node:test';
import { createAtlas } from '../../utils/graphKernel.ts';
import type { RankableSearchMatch } from '../../utils/searchRanking.ts';
import { committeeIndex, DirectoryNames, indexPeople } from '../directory.ts';
import type { ExtendedSearchResult } from '../extendedSearchService.ts';
import { latestCandidateRaces } from './candidateRaces.ts';
import { searchCatalogData, type SearchData, type SearchSources } from './graphSearch.ts';
import type { OrgEntityMeta, RefspecAgencyRow, RefspecPopularActRow } from './graphTypes.ts';

interface Fixture {
  agencies?: { name: string; short: string; orgId?: string; codes?: string[] }[];
  orgs?: (Partial<OrgEntityMeta> & Pick<OrgEntityMeta, 'orgId' | 'canonicalName' | 'orgKind'>)[];
  people?: { id: string; name: string; role?: string; bioguide?: string; termEnd?: string; candidate?: string }[];
  acts?: { name: string; law: string }[];
}

/** A small directory built with the same classes as the live one. */
function directoryOf({ agencies = [], orgs = [], people = [], acts = [] }: Fixture): SearchData {
  const names = new DirectoryNames();
  const agencyRows = agencies.map(
    ({ name, short, codes = [] }, i): RefspecAgencyRow => ({
      resource_iri: `urn:ref:federal-register-agency:${i + 1}`,
      fr_id: String(i + 1),
      slug: name.toLowerCase().replaceAll(' ', '-'),
      name,
      short_name: short,
      parent: '',
      regulations_gov_codes: codes,
      current_successors: [],
    })
  );
  const orgRows = orgs.map(
    (o): OrgEntityMeta => ({
      parentOrgId: '', secCik: '', uei: '', ein: '', fecCommitteeId: '', ldaRegistrantId: '', ldaClientId: '',
      agencyCode: '', state: '', edgeCount: 0, ...o,
    })
  );
  for (const o of orgRows) names.add(o.orgId, o.canonicalName);
  const indexed = indexPeople(
    people.map((p) => ({
      person_id: p.id, canonical_name: p.name, primary_role: p.role ?? 'lobbyist', bioguide_id: p.bioguide,
      fec_candidate_id: p.candidate, audience: 'publishable', status: 'active', as_of: '2026-11-22',
    })),
    people.filter((p) => p.termEnd).map((p) => ({
      bioguide_id: p.bioguide, terms: [{ chamber: 'senate', state: 'MN', party: 'Democrat', start: '1801-03-04', end: p.termEnd }],
    })),
    names
  );
  const agencyOrg = new Map(agencies.flatMap((a, i) => (a.orgId ? [[agencyRows[i].resource_iri, a.orgId] as [string, string]] : [])));
  return {
    agencies: agencyRows,
    agencyAliases: [],
    agencyOrg,
    agencyByOrg: new Map(agencies.flatMap((a, i) => (a.orgId ? [[a.orgId, agencyRows[i]] as [string, RefspecAgencyRow]] : []))),
    people: indexed,
    orgMetaById: new Map(orgRows.map((o) => [o.orgId, o])),
    orgIdByExternalId: new Map(orgRows.filter((o) => o.agencyCode).map((o) => [o.agencyCode.toLowerCase(), o.orgId])),
    externalEntityIdMap: new Map(orgRows.filter((o) => o.ein).map((o) => [`ein:${o.ein}`, o.orgId])),
    committeeOrgIdByCode: new Map(),
    committees: committeeIndex([], new Map()),
    congressionalCommittees: [],
    edgeCountByEntityId: new Map(orgRows.map((o) => [o.orgId, o.edgeCount])),
    popularActs: acts.map(
      ({ name, law }): RefspecPopularActRow => ({
        name, name_key: name.toLowerCase(), table3_key: law, usc_title: '', usc_section: '', release_point: '',
        statutes_at_large_volume: '', statutes_at_large_page: '',
      })
    ),
    identifierDefinitions: [],
    names,
    atlas: createAtlas([], []),
  };
}

function sourcesOf(extended: Partial<ExtendedSearchResult> = {}): SearchSources {
  return {
    extended: async () => ({ matches: [], more: [], found: new Map(), coverageNotes: [], ...extended }),
    executiveOrders: async () => ({ rows: [], failed: false, stale: false, asOf: null }),
    agencyActivity: async () => {
      throw new Error('not used in these tests');
    },
    candidateRaces: async () => new Map(),
  };
}

const search = (fixture: Fixture, query: string, sources = sourcesOf()) =>
  searchCatalogData(directoryOf(fixture), query, {}, sources);

test('the total counts every match, not only the ones listed', async () => {
  const orgs = Array.from({ length: 90 }, (_, i) => ({
    orgId: `org:${i}`, canonicalName: `Smith Company ${i}`, orgKind: 'sec_registrant',
  }));
  const res = await search({ orgs }, 'smith');
  assert.equal(res.totalMatches, 90);
  assert.deepEqual(res.matchTypeTotals, { 'SEC registrant': 90 });
  assert.ok(res.matches.length < 90);
});

test('an exact name is listed even when many partial matches have more links', async () => {
  const busy = Array.from({ length: 40 }, (_, i) => ({
    orgId: `org:${i}`, canonicalName: `Mercer Street Partners ${i}`, orgKind: 'sec_registrant', edgeCount: 500,
  }));
  const res = await search({ orgs: [...busy, { orgId: 'org:exact', canonicalName: 'Mercer Street', orgKind: 'nonprofit' }] }, 'mercer street');
  assert.equal(res.matches[0].key, 'org:exact');
});

test('a serving senator comes before earlier members who only have the word as a first name', async () => {
  const people = [
    { id: 'person:old', name: 'Smith Thompson', role: 'legislator', bioguide: 'T000001', termEnd: '1815-03-03' },
    { id: 'person:tina', name: 'Tina Smith', role: 'legislator', bioguide: 'S001203', termEnd: '2027-01-03' },
  ];
  const res = await search({ people }, 'smith');
  assert.deepEqual(res.matches.map((m) => m.title), ['Tina Smith', 'Smith Thompson']);
});

test('an agency outside the Federal Register directory is found by its acronym, ahead of lookalike initials', async () => {
  const orgs = [
    { orgId: 'org:cisa', canonicalName: 'Cybersecurity and Infrastructure Security Agency', orgKind: 'federal_agency', agencyCode: 'CISA' },
    { orgId: 'org:soft', canonicalName: 'C I Software Associates Inc.', orgKind: 'sam_registrant', edgeCount: 9 },
  ];
  const { matches } = await search({ orgs }, 'CISA');
  assert.deepEqual([matches[0].key, matches[0].archetype, matches[0].identifierMatched], ['org:cisa', 'corporate-family', 'CISA']);
  assert.equal(matches.find((m) => m.key === 'org:soft')?.identifierMatched, undefined);
});

test('a tax ID finds its organization with or without the dash', async () => {
  const orgs = [{ orgId: 'org:harvard', canonicalName: 'Harvard University', orgKind: 'postsecondary_institution', ein: '042103580' }];
  for (const q of ['04-2103580', '042103580', 'EIN 04-2103580']) {
    assert.deepEqual((await search({ orgs }, q)).matches.map((m) => m.key), ['org:harvard'], q);
  }
});

test('spelling correction knows agencies from the whole alphabet', async () => {
  const agencies = [
    ...Array.from({ length: 80 }, (_, i) => ({ name: `Board Number ${i}`, short: `B${i}` })),
    { name: 'Interior Department', short: 'DOI' },
  ];
  const res = await search({ agencies }, 'Interior Departmnt');
  assert.equal(res.correction?.correctedQuery, 'Interior Department');
  assert.equal(res.matches[0].title, 'Interior Department');
});

test('a named law is labelled by what it is, not as a major law', async () => {
  const res = await search({ acts: [{ name: 'COCOA Act of 2024', law: '118-210' }] }, 'cocoa act');
  assert.equal(res.matches[0].archetypeLabel, 'Federal law');
});

test('contract searches say that single contracts are missing instead of offering a shortcut', async () => {
  const res = await search({ orgs: [{ orgId: 'org:b', canonicalName: 'Boeing Co', orgKind: 'sec_registrant' }] }, 'boeing contracts');
  assert.equal(res.intentNote, undefined);
  assert.match(res.aliasNote ?? '', /^Single contracts are not on this site yet; .*adds up contracts/);
});

test('Roe v. Wade is looked up, not declared missing', async () => {
  const roe: RankableSearchMatch = {
    key: '1972-048', archetype: 'court-case', archetypeLabel: 'Supreme Court case', engineGroup: 'legal-policy',
    title: 'ROE et al. v. WADE, DISTRICT ATTORNEY OF DALLAS COUNTY', subtitle: '1972 term · 410 U.S. 113 · 7-2 decision', catalog: 'spicygov',
  };
  const found = new Map([['court-case:1972-048', 'Supreme Court case']]);
  const res = await search({}, 'roe v wade', sourcesOf({ matches: [roe], found }));
  assert.equal(res.matches[0].key, '1972-048');
  assert.equal(res.totalMatches, 1);
  assert.doesNotMatch(`${res.aliasNote} ${res.guidanceMessage}`, /not included|not in the/i);
});

test('a record source that is down is reported to the reader', async () => {
  const sources: SearchSources = {
    ...sourcesOf(),
    extended: async () => {
      throw new Error('offline');
    },
  };
  const res = await search({}, 'rural hospital', sources);
  assert.match(res.guidanceMessage ?? '', /could not check bills, court cases, rules/);
});

const company = (orgId: string, canonicalName: string, edgeCount = 0) => ({ orgId, canonicalName, edgeCount, orgKind: 'sam_registrant' });
const LOOKALIKES = [
  company('org:1', 'East Preparatory Academy'),
  company('org:2', 'Edgebrook Park Apartments'),
  company('org:3', 'The Erie Parking Authority'),
];

test('an official acronym lists no record that only shares its initials', async () => {
  const res = await search(
    {
      agencies: [{ name: 'Environmental Protection Agency', short: 'EPA', codes: ['EPA'] }],
      orgs: [...LOOKALIKES, company('org:4', 'EPA Coatings LLC')],
      acts: [{ name: 'Energy Policy Act', law: '102-486' }],
    },
    'EPA'
  );
  assert.deepEqual(res.matches.map((m) => m.title), ['Environmental Protection Agency', 'EPA Coatings LLC']);
  assert.equal(res.totalMatches, 2);
  assert.equal(res.identifierNote, 'EPA is the Regulations.gov code for the Environmental Protection Agency.');
});

test('without an official match, two records by initials come after every title match', async () => {
  const res = await search({ orgs: [...LOOKALIKES, company('org:4', 'EPA Coatings LLC'), company('org:5', 'New EPA Supply')] }, 'epa');
  const titles = res.matches.map((m) => m.title);
  assert.equal(titles.length, 4);
  assert.deepEqual(new Set(titles.slice(0, 2)), new Set(['EPA Coatings LLC', 'New EPA Supply']));
  assert.deepEqual(res.matches.map((m) => m.matchReason), [
    'Title contains “epa”', 'Title contains “epa”', 'Initials spell EPA', 'Initials spell EPA',
  ]);
  assert.equal(res.totalMatches, 4);
});

test('two candidates of one name are told apart by the race each ran in', async () => {
  const races = latestCandidateRaces([
    { candidate_id: 'H2AL05169', election_year: 2022, office: 'H', office_state: 'AL', office_district: '05' },
    { candidate_id: 'H8CA43119', election_year: 2008, office: 'H', office_state: 'CA', office_district: '43' },
    { candidate_id: 'S4OH00219', election_year: 2024, office: 'S', office_state: 'OH', office_district: '00' },
  ]);
  assert.equal(races.get('S4OH00219'), 'U.S. Senate, OH, 2024');
  const people = [
    { id: 'person:1', name: 'John Roberts', role: 'federal_candidate', candidate: 'H2AL05169' },
    { id: 'person:2', name: 'John Roberts', role: 'federal_candidate', candidate: 'H8CA43119' },
  ];
  const res = await search({ people }, 'john roberts', { ...sourcesOf(), candidateRaces: async () => races });
  assert.deepEqual(new Set(res.matches.map((m) => m.subtitle)), new Set([
    'Federal candidate · U.S. House, AL-5, 2022', 'Federal candidate · U.S. House, CA-43, 2008',
  ]));
  assert.deepEqual(res.matches.map((m) => m.matchReason), ['Name', 'Name']);
});

test('a law links to its bill when the index lists the law number on another row of the same name', async () => {
  const bill = (key: string, publicLaw: string) => ({
    key, archetype: 'bill-diff' as const, archetypeLabel: 'Bill', engineGroup: 'legal-policy' as const,
    title: 'Laken Riley Act', subtitle: '', catalog: 'spicygov' as const, rank: { publicLaw },
  });
  const billOf = async (acts: { name: string; law: string }[], bills: ReturnType<typeof bill>[]) => {
    const res = await search({ acts }, 'laken riley act', sourcesOf({ matches: bills }));
    const law = res.matches.find((m) => m.archetype === 'popular-act');
    assert.ok(law);
    return law.relatedHref;
  };
  const code = { name: 'Laken Riley Act', law: '8 U.S.C. 1101' };
  assert.equal(await billOf([code, { name: 'Laken Riley Act', law: '119-1' }], [bill('119-s-5', '119-1')]), '#/entity/bill-diff/119-s-5');
  // When two public laws share the name, neither is stated as this one.
  const twoLaws = [{ name: 'Laken Riley Act', law: '119-1' }, { name: 'Laken Riley Act', law: '118-9' }, code];
  assert.equal(await billOf(twoLaws, [bill('119-s-5', '119-1')]), undefined);
});
