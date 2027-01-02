import assert from 'node:assert/strict';
import test from 'node:test';
import { pageOfFact } from '../../utils/officialRecordLinks.ts';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../data/dashboardDirectory.ts';
import type { LiveArchetypeDossier } from '../../types/entities.ts';
import { normalizeCongressionalDistrictKey } from '../../utils/districtParser.ts';
import { createAtlas } from '../../utils/graphKernel.ts';
import { committeeIndex } from '../directory.ts';
import type { OrgEntityMeta, RefspecAgencyRow } from '../graph/graphTypes.ts';
import { getTopicDirectory } from '../topicDirectory.ts';
import {
  isSettledByLists,
  linkedRecords,
  listsForLinks,
  validateActivityDestinations,
  validateArchetypeDestination,
  validateDossierDestinations,
  validateInsightDestinations,
  validateRowCellDestinations,
  type LinkedRecord,
  type LinkValidationIndex,
} from './linkValidator.ts';

function makeOrg(partial: Partial<OrgEntityMeta> & Pick<OrgEntityMeta, 'orgId' | 'canonicalName' | 'orgKind'>): OrgEntityMeta {
  return {
    parentOrgId: '',
    secCik: '',
    uei: '',
    ein: '',
    fecCommitteeId: '',
    ldaRegistrantId: '',
    ldaClientId: '',
    agencyCode: '',
    state: '',
    edgeCount: 0,
    ...partial,
  };
}

function makeTestIndex(): LinkValidationIndex {
  const epa: RefspecAgencyRow = {
    resource_iri: 'urn:agency:145',
    fr_id: '145',
    slug: 'environmental-protection-agency',
    name: 'Environmental Protection Agency',
    short_name: 'EPA',
    parent: '',
    regulations_gov_codes: ['EPA'],
    current_successors: [],
  };
  const office = (
    iri: string,
    name: string,
    code: string,
    parent: string
  ): RefspecAgencyRow => ({
    ...epa,
    resource_iri: iri,
    fr_id: iri.split(':').pop() ?? '',
    slug: name.toLowerCase().replace(/[^a-z]+/g, '-'),
    name,
    short_name: code,
    parent,
    regulations_gov_codes: [code],
  });
  // Codes the Federal Register directory gives to one office and rule records give to another.
  const agencies = [
    epa,
    office('urn:agency:485', 'Special Trustee for American Indians Office', 'OST', 'urn:agency:253'),
    office('urn:agency:157', 'Farm Service Agency', 'FSA', 'urn:agency:12'),
    office('urn:agency:495', 'Transportation Statistics Bureau', 'BTS', 'urn:agency:492'),
    office('urn:agency:49', 'Children and Families Administration', 'ACF', 'urn:agency:221'),
  ];
  const orgs: OrgEntityMeta[] = [
    makeOrg({
      orgId: 'org:a4b26a25055d4407',
      canonicalName: 'Energy and Commerce Committee',
      orgKind: 'congressional_committee',
      committeeSystemCode: 'hsif00',
      edgeCount: 546,
    }),
    makeOrg({
      orgId: 'org:6c6ab6a741ef4ab8',
      canonicalName: 'Supreme Court of the United States',
      orgKind: 'court',
      edgeCount: 141,
    }),
    makeOrg({
      orgId: 'org:0a84630e62b97cf8',
      canonicalName: 'TEP FLINT BANKRUPTCY COURT LLC',
      orgKind: 'sam_registrant',
      uei: 'EMNJU3TEBLS7',
      state: 'OK',
      edgeCount: 0,
    }),
    makeOrg({
      orgId: 'org:edu1',
      canonicalName: 'Sample State University',
      orgKind: 'postsecondary_institution',
      edgeCount: 3,
    }),
    makeOrg({
      orgId: 'org:sub1',
      canonicalName: 'Sample Federal Sub-Office',
      orgKind: 'federal_government_registration',
      edgeCount: 1,
    }),
    makeOrg({
      orgId: 'org:fed4a8fb97e99821',
      canonicalName: 'Cybersecurity and Infrastructure Security Agency',
      orgKind: 'federal_agency',
      edgeCount: 2,
    }),
  ];
  const orgMetaById = new Map(orgs.map((o) => [o.orgId, o]));
  const committeeOrgIdByCode = new Map([['hsif00', 'org:a4b26a25055d4407']]);
  const committees = committeeIndex(
    [
      {
        system_code: 'hsif00',
        name: 'Energy and Commerce Committee',
        chamber: 'house',
        committee_type: 'standing',
        website: '',
        is_current: true,
        parentCode: '',
        names: [],
      },
    ],
    committeeOrgIdByCode
  );
  const atlas = createAtlas(
    [
      {
        resource: 'urn:c:health',
        pref_label: 'Health',
        definition: 'Health policy',
        scheme: 'urn:ref:atlas-resource-scheme:crs-policy-areas',
        notations_json: '[]',
      },
    ],
    [],
    new Map([['urn:s:crs', 'CRS']])
  );
  const people = {
    byId: new Map([
      [
        'person:b66e5c6090ed706b',
        {
          id: 'person:b66e5c6090ed706b',
          name: 'Christopher R Parandian',
          bioguide: '',
          fjc: '',
          fec: '',
          lda: '7790',
          party: '',
          state: '',
          chamber: '',
          roles: ['lobbyist'],
          terms: [],
          names: [],
        },
      ],
    ]),
    byExternal: new Map(),
    list: [],
  } as unknown as LinkValidationIndex['people'];
  return {
    agencies,
    agencyByOrg: new Map([['org:epa', epa]]),
    orgMetaById,
    orgIdByExternalId: new Map(),
    committees,
    committeeOrgIdByCode,
    atlas,
    topicSlugFor: (key) => getTopicDirectory({ atlas }).slugFor(key),
    people,
    edgeCountByEntityId: new Map([['person:b66e5c6090ed706b', 4]]),
  };
}

test('linkValidator blocks all 5 reported dead links and reroutes known orgs', () => {
  const index = makeTestIndex();

  assert.deepEqual(validateArchetypeDestination(index, 'federal-agency', 'DO'), { kind: 'none' });
  assert.deepEqual(validateArchetypeDestination(index, 'federal-agency', 'OAR'), { kind: 'none' });
  assert.deepEqual(
    validateArchetypeDestination(index, 'federal-agency', 'org:a4b26a25055d4407'),
    {
      kind: 'archetype',
      archetype: 'congressional-committee',
      key: 'hsif00',
    }
  );
  assert.deepEqual(validateArchetypeDestination(index, 'atlas-concept', 'Trade'), { kind: 'none' });
  assert.deepEqual(
    validateArchetypeDestination(index, 'atlas-concept', 'Budget and appropriations'),
    { kind: 'none' }
  );

  // A valid agency still passes through
  assert.deepEqual(validateArchetypeDestination(index, 'federal-agency', 'EPA'), {
    kind: 'archetype',
    archetype: 'federal-agency',
    key: 'urn:agency:145',
  });
  // A policy topic has a page of its own
  assert.deepEqual(validateArchetypeDestination(index, 'atlas-concept', 'Health'), {
    kind: 'topic',
    topicId: 'health',
  });

  // Court, hospital-research, unlinked sub-office, SAM registrant, unmapped federal_agency
  assert.deepEqual(
    validateArchetypeDestination(index, 'corporate-family', 'org:6c6ab6a741ef4ab8'),
    { kind: 'archetype', archetype: 'court', key: 'org:6c6ab6a741ef4ab8' }
  );
  assert.deepEqual(validateArchetypeDestination(index, 'corporate-family', 'org:edu1'), {
    kind: 'archetype',
    archetype: 'hospital-research',
    key: 'org:edu1',
  });
  assert.deepEqual(validateArchetypeDestination(index, 'federal-agency', 'org:sub1'), {
    kind: 'archetype',
    archetype: 'federal-agency',
    key: 'org:sub1',
  });
  assert.deepEqual(
    validateArchetypeDestination(index, 'corporate-family', 'org:0a84630e62b97cf8'),
    { kind: 'archetype', archetype: 'corporate-family', key: 'org:0a84630e62b97cf8' }
  );
  // An agency with no Federal Register entry (CISA) stays on the federal-agency archetype.
  assert.deepEqual(
    validateArchetypeDestination(index, 'federal-agency', 'org:fed4a8fb97e99821'),
    { kind: 'archetype', archetype: 'federal-agency', key: 'org:fed4a8fb97e99821' }
  );
});

test('validateDossierDestinations strips dead cellDestinations cleanly', () => {
  const index = makeTestIndex();
  const dossier: LiveArchetypeDossier = {
    key: 'urn:agency:145',
    archetype: 'federal-agency',
    archetypeLabel: 'Federal agency',
    engineGroup: 'organizations',
    title: 'Environmental Protection Agency',
    subtitle: 'EPA',
    catalogSources: ['refspec'],
    servingTable: 'agency',
    rollupMode: 'parent',
    supportsParentRollup: false,
    conflictCount: 0,
    plainSummary: 'Sample summary.',
    whyItMatters: '',
    identifiers: [{ label: 'Agency', value: 'EPA', system: 'plain', destination: { kind: 'archetype', archetype: 'federal-agency', key: 'regulations.gov:EPA' } }, { label: 'Rule number (RIN)', value: '1625-AA00', system: 'plain', destination: { kind: 'none' } }],
    stats: [],
    relationships: [],
    ddkTables: [],
    tables: [
      {
        id: 't1',
        title: 'Related items',
        subtitle: '',
        columns: [
          { key: 'dead', label: 'Dead' },
          { key: 'live', label: 'Live' },
        ],
        rows: [
          {
            id: 'r1',
            cells: { dead: 'DO', live: 'Health' },
            cellDestinations: {
              dead: { kind: 'archetype', archetype: 'federal-agency', key: 'DO' },
              live: { kind: 'archetype', archetype: 'atlas-concept', key: 'Health' },
            },
          },
        ],
      },
    ],
  };

  const out = validateDossierDestinations(index, dossier);
  assert.deepEqual(out.tables[0].rows[0].cellDestinations, {
    live: { kind: 'topic', topicId: 'health' },
  });
  assert.equal(out.identifiers[0].value, 'Environmental Protection Agency (EPA)');
  assert.deepEqual(pageOfFact(out.identifiers[1], 'docket'), { kind: 'none' }, 'a fact that says it has no page stays plain');
});

test('a dead link is taken off the bars of every chart of a dashboard', () => {
  const base = DASHBOARD_DIRECTORY_BY_ID.get('insight-money-influence')!;
  const bar = (key: string) => ({ label: key, primaryValue: 1, primaryLabel: '1', destination: { kind: 'archetype' as const, archetype: 'corporate-family' as const, key } });
  const chart = { ...base.comparisonChart, points: [bar('org:not-in-the-data')] };
  const page = validateInsightDestinations(makeTestIndex(), { ...base, comparisonChart: chart, supportingCharts: [chart] });
  assert.deepEqual([page.comparisonChart, ...(page.supportingCharts ?? [])].map((c) => c.points[0].destination), [undefined, undefined]);
});

test('P2 blocks superseded Person:* dead links and normalizes GSA FIPS-prefixed districts', () => {
  const index = makeTestIndex();

  const deadPersonIds = [
    'Person:0156a9cc40726595',
    'Person:0d07d112b5358650',
    'Person:11494b1f60c779c0',
    'Person:15d968b34ae80e1f',
    'Person:1f2e9b5ee20832b1',
    'Person:2b0d54a0ffb849d5',
    'Person:320ef290604664a2',
  ];
  for (const pid of deadPersonIds) {
    assert.deepEqual(validateArchetypeDestination(index, 'lobbyist-witness', pid), { kind: 'none' });
    const cellDests = validateRowCellDestinations(index, { entity: pid }, undefined);
    assert.deepEqual(cellDests, { entity: { kind: 'none' } });
  }

  // Existing person passes and normalizes to lowercase
  assert.deepEqual(
    validateArchetypeDestination(index, 'lobbyist-witness', 'Person:b66e5c6090ed706b'),
    { kind: 'archetype', archetype: 'lobbyist-witness', key: 'person:b66e5c6090ed706b' }
  );

  // All 7 reported GSA lease district codes normalize cleanly to valid place-district keys
  const districtExpectations: Array<[string, string, string]> = [
    ['DC', '1198', 'DC-00'],
    ['KS', '2003', 'KS-03'],
    ['MD', '2408', 'MD-08'],
    ['MO', '2905', 'MO-05'],
    ['PA', '4203', 'PA-03'],
    ['VA', '5108', 'VA-08'],
    ['VA', '5111', 'VA-11'],
  ];
  for (const [st, rawDist, expectedKey] of districtExpectations) {
    const norm = normalizeCongressionalDistrictKey(st, rawDist);
    assert.ok(norm, `Expected ${st}-${rawDist} to normalize`);
    assert.equal(norm.key, expectedKey);
    assert.deepEqual(validateArchetypeDestination(index, 'place-district', `${st}-${rawDist}`), {
      kind: 'archetype',
      archetype: 'place-district',
      key: expectedKey,
    });
  }

  // Truly invalid district codes return { kind: 'none' }
  assert.deepEqual(validateArchetypeDestination(index, 'place-district', 'ZZ-99'), { kind: 'none' });
  assert.deepEqual(validateArchetypeDestination(index, 'place-district', 'VA-99'), { kind: 'none' });
});

const agencyLink = (index: LinkValidationIndex, code: string, publishedName?: string) => {
  const dest = validateArchetypeDestination(index, 'federal-agency', code, undefined, publishedName);
  return dest.kind === 'archetype' ? dest.key : null;
};

test('a code shared by two offices opens an agency only when the published name agrees', () => {
  const index = makeTestIndex();

  // Real pairs from the White House rule-review records.
  assert.equal(agencyLink(index, 'OST', 'Office of the Secretary'), null);
  assert.equal(agencyLink(index, 'FSA', 'Office of Federal Student Aid'), null);
  assert.equal(agencyLink(index, 'BTS', 'Directorate of Border and Transportation Security'), null);

  assert.equal(agencyLink(index, 'FSA', 'Farm Service Agency'), 'urn:agency:157');
  assert.equal(agencyLink(index, 'BTS', 'Bureau of Transportation Statistics'), 'urn:agency:495');
  assert.equal(
    agencyLink(index, 'ACF', 'Administration for Children and Families'),
    'urn:agency:49'
  );
});

test('an office code without a published name is not proof of an agency', () => {
  const index = makeTestIndex();
  assert.equal(agencyLink(index, 'OST'), null);
  assert.equal(agencyLink(index, 'OST', 'OST'), null);
  assert.equal(agencyLink(index, 'EPA'), 'urn:agency:145');
});

test('tables and the activity feed compare agency codes with the name they show', () => {
  const index = makeTestIndex();
  const link = (key: string) => ({ kind: 'archetype', archetype: 'federal-agency', key }) as const;
  assert.equal(
    validateRowCellDestinations(
      index,
      { agency: 'Office of the Secretary' },
      { agency: link('OST') }
    ),
    undefined
  );
  assert.deepEqual(
    validateRowCellDestinations(index, { agency: 'Farm Service Agency' }, { agency: link('FSA') }),
    { agency: link('urn:agency:157') }
  );

  const item = {
    id: 'oira-2105-AE12',
    date: '2026-12-01',
    branch: 'executive',
    stream: 'rulemaking',
    title: 'Airline refunds',
    entityName: 'Office of the Secretary',
    entitySubtitle: '',
    outcome: 'Final Rule',
    tone: 'neutral',
    plainDetail: '',
    stafferCitation: '',
    ddkTable: 'oira_reviews',
    targetArchetype: 'federal-agency',
    targetKey: 'OST',
  } as const;
  assert.equal(validateActivityDestinations(index, [item])[0].targetKey, undefined);
});

test('names and malformed keys never pass as record identifiers', () => {
  const index: LinkValidationIndex = {
    ...makeTestIndex(),
    externalEntityIdMap: new Map([
      ['bioguide:p000197', 'person:pelosi'],
      ['courtlistener_court:scotus', 'org:6c6ab6a741ef4ab8'],
    ]),
    popularActs: [
      {
        name: 'Clean Water Act',
        name_key: 'clean water act',
        table3_key: '',
        usc_title: '33',
        usc_section: '1251',
        release_point: '',
        statutes_at_large_volume: '',
        statutes_at_large_page: '',
      },
    ],
  };
  const opens = (archetype: Parameters<typeof validateArchetypeDestination>[1], key: string) =>
    validateArchetypeDestination(index, archetype, key).kind === 'archetype';

  const good: Parameters<typeof opens>[] = [
    ['popular-act', 'Clean Water Act'],
    ['usc-section', '33-usc-1251'],
    ['member-of-congress', 'P000197'],
    ['federal-judge', '1391951'],
    ['federal-judge', 'courtlistener:8796'],
    ['federal-judge', 'dorina-ramos'],
    ['court', 'scotus'],
    ['bill-diff', '119-hr-1'],
    ['bill-diff', 'hr815-118'],
    ['federal-rule', '2060-AV09'],
    ['executive-order', '14008'],
    ['executive-order', 'C1-2010-27668'],
    ['court-case', '2023-015'],
    ['healthcare-provider', '1992903769'],
    ['foreign-principal', '6492::China National Tourist office NY'],
    ['pac-committee', 'C00535179'],
    ['nonprofit-527', '12-3456789'],
  ];
  for (const [archetype, key] of good) {
    assert.equal(opens(archetype, key), true, `${archetype}/${key} should open`);
  }

  const bad: Parameters<typeof opens>[] = [
    ['popular-act', 'Not A Real Act'],
    ['member-of-congress', 'Robert Menendez'],
    ['member-of-congress', 'Z999999'],
    ['federal-judge', 'James Maxwell Moody'],
    ['corporate-family', 'Southern Co'],
    ['court', 'Some Bankruptcy Court'],
    ['bill-diff', 'energy security'],
    ['federal-rule', 'medicare'],
    ['court-case', 'Smith v. United States'],
    ['healthcare-provider', 'Blake Moore'],
    ['foreign-principal', 'Huawei'],
  ];
  for (const [archetype, key] of bad) {
    assert.equal(opens(archetype, key), false, `${archetype}/${key} should stay plain text`);
  }
});

test('the lists alone settle a listed member, topic or law, but never an organization', () => {
  const lists: LinkValidationIndex = {
    ...makeTestIndex(),
    memberIds: new Set(['p000197']),
    topicNames: new Map([['taxation', 'taxation'], ['patents', ''], ['income tax', null]]),
    popularActs: [],
  };
  const settled: LinkedRecord[] = [
    { archetype: 'member-of-congress', key: 'P000197' },
    { archetype: 'member-of-congress', key: 'X999999' },
    { archetype: 'atlas-concept', key: 'Taxation' },
    { archetype: 'atlas-concept', key: 'Patents' },
    { archetype: 'atlas-concept', key: 'Income tax' },
    { archetype: 'congressional-committee', key: 'hsif00' },
    { archetype: 'popular-act', key: 'Not A Real Act' },
  ];
  const open: LinkedRecord[] = [
    { archetype: 'member-of-congress', key: 'person:6c6ab6a741ef4ab8' },
    { archetype: 'atlas-concept', key: 'Unlisted subject' },
    { archetype: 'court', key: 'org:6c6ab6a741ef4ab8' },
  ];
  for (const record of settled) assert.ok(isSettledByLists(lists, record), record.key);
  for (const record of open) assert.ok(!isSettledByLists(lists, record), record.key);
});

test('a listed name leads to its topic page, to the page of the term, or nowhere', () => {
  const lists: LinkValidationIndex = {
    ...makeTestIndex(),
    topicNames: new Map([['taxation', 'taxation'], ['patents', ''], ['income tax', null]]),
  };
  const linkOf = (key: string) => validateArchetypeDestination(lists, 'atlas-concept', key);
  assert.deepEqual(linkOf('Taxation'), { kind: 'topic', topicId: 'taxation' });
  assert.deepEqual(linkOf('Patents'), { kind: 'archetype', archetype: 'atlas-concept', key: 'Patents' });
  assert.deepEqual(linkOf('Income tax'), { kind: 'none' });
});

test('a link to a law asks for the index of laws, and is plain text without it', () => {
  const law = { kind: 'archetype', archetype: 'popular-act', key: 'Clean Water Act' } as const;
  const tables = [
    { id: 't', title: 'T', subtitle: '', columns: [], rows: [{ id: 'a', cells: { act: 'Clean Water Act' }, cellDestinations: { act: law } }] },
  ];
  const records = linkedRecords({ identifiers: [], tables });
  assert.deepEqual(linkedRecords({ identifiers: [{ label: 'Law', value: law.key, destination: law }], tables: [] }), records);
  assert.deepEqual(listsForLinks(records), { withTopicNames: false, withPopularActs: true });
  assert.deepEqual(listsForLinks([]), { withTopicNames: false, withPopularActs: false });
  assert.deepEqual(validateArchetypeDestination(makeTestIndex(), 'popular-act', law.key), { kind: 'none' });
});

test('each linked record is listed once, with those that a cell only names by ID', () => {
  const member = { kind: 'archetype', archetype: 'member-of-congress', key: 'P000197' } as const;
  const rows = [
    { id: 'a', cells: { name: 'Pelosi', company: 'org:0a84630e62b97cf8' }, cellDestinations: { name: member } },
    { id: 'b', cells: { name: 'Pelosi', company: '119-hr-1' }, rowDestination: member },
  ];
  assert.deepEqual(linkedRecords({ identifiers: [], tables: [{ id: 't', title: 'T', subtitle: '', columns: [], rows }] }), [
    { archetype: 'member-of-congress', key: 'P000197' },
    { archetype: 'corporate-family', key: 'org:0a84630e62b97cf8' },
  ]);
});

test('a listed court and a U.S. Code section link without another file', () => {
  const lists: LinkValidationIndex = { ...makeTestIndex(), courtIds: new Set(['cand']) };
  const court: LinkedRecord = { archetype: 'court', key: 'cand' };
  assert.ok(isSettledByLists(lists, court));
  assert.ok(!isSettledByLists(lists, { archetype: 'court', key: 'nysd' }));
  assert.equal(validateArchetypeDestination(lists, 'court', 'cand').kind, 'archetype');
  assert.equal(validateArchetypeDestination(lists, 'usc-section', '5-usc-702').kind, 'archetype');
  assert.equal(validateArchetypeDestination(lists, 'usc-section', 'Clean Water Act').kind, 'none');
  const identifiers = [{ label: 'Law cited', value: '5 U.S.C. 702', destination: { kind: 'archetype' as const, archetype: 'usc-section' as const, key: '5-usc-702' } }];
  assert.equal(linkedRecords({ tables: [], identifiers }).length, 0, 'no list of laws is read for it');
});
