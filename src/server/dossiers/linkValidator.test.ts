import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_22_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import { DASHBOARD_CATALOG_26 } from '../../data/dashboardCatalog.ts';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../data/dashboardDirectory.ts';
import type { InsightDashboard, LiveArchetypeDossier, LiveSearchMatch } from '../../types/entities.ts';
import { getDashboardNextQuestions } from '../../utils/dashboardNextQuestions.ts';
import { parseAppHashRoute } from '../../utils/destinationModel.ts';
import { normalizeCongressionalDistrictKey } from '../../utils/districtParser.ts';
import { createAtlas } from '../../utils/graphKernel.ts';
import { extractSourceTableFromNote } from '../../utils/homepageFormatting.ts';
import { buildProfileAtAGlance } from '../../utils/profileAtAGlance.ts';
import { buildRecordNextQuestions } from '../../utils/recordNextQuestions.ts';
import { rankAndDedupeSearchMatches } from '../../utils/searchIntelligence.ts';
import { committeeIndex } from '../directory.ts';
import { archetypeForOrgKind, formatOrgKindLabel } from '../graph/graphIndexBuilders.ts';
import type { OrgEntityMeta, RefspecAgencyRow } from '../graph/graphTypes.ts';
import { buildCanonicalDashboardFromParts } from '../insights/mergedInsights.ts';
import {
  validateArchetypeDestination,
  validateDossierDestinations,
  validateRowCellDestinations,
  type LinkValidationIndex,
} from './linkValidator.ts';
import { DOSSIER_REGISTRY } from './registry.ts';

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
  const agencies = [epa];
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
        scheme: 'urn:s:crs',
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

  // Valid agency and valid atlas concept still pass through
  assert.deepEqual(validateArchetypeDestination(index, 'federal-agency', 'EPA'), {
    kind: 'archetype',
    archetype: 'federal-agency',
    key: 'urn:agency:145',
  });
  assert.deepEqual(validateArchetypeDestination(index, 'atlas-concept', 'Health'), {
    kind: 'archetype',
    archetype: 'atlas-concept',
    key: 'Health',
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
    archetype: 'corporate-family',
    key: 'org:sub1',
  });
  assert.deepEqual(
    validateArchetypeDestination(index, 'corporate-family', 'org:0a84630e62b97cf8'),
    { kind: 'archetype', archetype: 'corporate-family', key: 'org:0a84630e62b97cf8' }
  );
  assert.deepEqual(
    validateArchetypeDestination(index, 'federal-agency', 'org:fed4a8fb97e99821'),
    { kind: 'none' }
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
    identifiers: [],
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
    live: { kind: 'archetype', archetype: 'atlas-concept', key: 'Health' },
  });
});

test('Section I org_kind mapping and labels avoid regex classification', () => {
  assert.equal(archetypeForOrgKind('court', false), 'court');
  assert.equal(formatOrgKindLabel('court', false), 'Court');

  for (const kind of [
    'postsecondary_institution',
    'postsecondary_system',
    'education_organization',
    'healthcare_organization',
  ]) {
    assert.equal(archetypeForOrgKind(kind, false), 'hospital-research');
  }

  for (const kind of [
    'federal_agency_unit',
    'federal_agency_registration',
    'federal_government_registration',
  ]) {
    assert.equal(archetypeForOrgKind(kind, false), 'corporate-family');
    assert.equal(formatOrgKindLabel(kind, false), 'Federal office');
    assert.equal(archetypeForOrgKind(kind, true), 'federal-agency');
    assert.equal(formatOrgKindLabel(kind, true), 'Federal agency');
  }

  assert.equal(archetypeForOrgKind('sam_registrant', false), 'corporate-family');
  assert.equal(formatOrgKindLabel('sam_registrant', false), 'SAM.gov registrant');
  assert.equal(archetypeForOrgKind('fec_noncommittee_filer', false), 'pac-committee');
  assert.equal(archetypeForOrgKind('irs_exempt_organization', false), 'nonprofit-527');

  const samCourtNameDossier: LiveArchetypeDossier = {
    key: 'org:0a84630e62b97cf8',
    archetype: 'corporate-family',
    archetypeLabel: 'SAM.gov registrant',
    engineGroup: 'organizations',
    title: 'TEP FLINT BANKRUPTCY COURT LLC',
    subtitle: 'SAM.gov registrant',
    catalogSources: ['spicyentities'],
    servingTable: 'organizations',
    rollupMode: 'parent',
    supportsParentRollup: false,
    conflictCount: 0,
    plainSummary: '',
    whyItMatters: '',
    identifiers: [{ label: 'UEI', value: 'EMNJU3TEBLS7', system: 'plain' }],
    stats: [],
    relationships: [],
    tables: [],
    ddkTables: [],
  };
  const summary = buildProfileAtAGlance(samCourtNameDossier);
  assert.doesNotMatch(summary, /bankruptcy court\b/i);
  assert.match(summary, /SAM\.gov registrant/i);
});

test('V1 extractSourceTableFromNote and mergedInsights preserve per-stat source tables and dedupe', () => {
  assert.equal(
    extractSourceTableFromNote('Total rows in senate_disclosure_transactions'),
    'senate_disclosure_transactions'
  );
  assert.equal(
    extractSourceTableFromNote('Total rows in house_disclosure_filings'),
    'house_disclosure_filings'
  );
  assert.equal(
    extractSourceTableFromNote('Total rows from court_financial_disclosures'),
    'court_financial_disclosures'
  );

  const basePart = (id: string, stats: InsightDashboard['stats'], tableName: string): InsightDashboard => {
    const seed = DASHBOARD_DIRECTORY_BY_ID.get(id);
    assert.ok(seed, `Missing seed for ${id}`);
    return {
      ...seed,
      dataSource: 'live',
      stats,
      ddkTables: [{ tableName, plainRole: tableName, whereSql: '1=1' }],
      tables: [],
    };
  };

  const mergedDisclosures = buildCanonicalDashboardFromParts(
    'official-financial-disclosures',
    DASHBOARD_DIRECTORY_BY_ID.get('insight-three-branch-trading')!,
    new Map([
      [
        'insight-three-branch-trading',
        basePart(
          'insight-three-branch-trading',
          [
            {
              label: 'Executive transactions',
              value: '10',
              plainNote: 'Executive branch transactions',
              stafferNote: 'Total rows in executive_disclosure_transactions',
            },
            {
              label: 'Senate transactions',
              value: '20',
              plainNote: 'Senate trades',
              stafferNote: 'Total rows in senate_disclosure_transactions',
            },
            {
              label: 'House filings',
              value: '30',
              plainNote: 'House filings',
              stafferNote: 'Total rows in house_disclosure_filings',
            },
          ],
          'executive_disclosure_transactions'
        ),
      ],
      [
        'insight-judicial-recusal',
        basePart(
          'insight-judicial-recusal',
          [
            {
              label: 'Judge disclosures',
              value: '40',
              plainNote: 'Judicial reports',
              stafferNote: 'Total rows in court_financial_disclosures',
            },
          ],
          'court_financial_disclosures'
        ),
      ],
    ])
  );
  assert.ok(mergedDisclosures);
  const extracted = mergedDisclosures.stats.map((s) => extractSourceTableFromNote(s.stafferNote));
  assert.equal(new Set(extracted).size, 4);
  assert.ok(extracted.includes('senate_disclosure_transactions'));
  assert.ok(extracted.includes('house_disclosure_filings'));
  assert.ok(extracted.includes('court_financial_disclosures'));

  const mergedHearings = buildCanonicalDashboardFromParts(
    'hearings-and-witnesses',
    DASHBOARD_DIRECTORY_BY_ID.get('insight-hearing-intelligence')!,
    new Map([
      [
        'insight-hearing-intelligence',
        basePart(
          'insight-hearing-intelligence',
          [
            { label: 'Accepted match decisions', value: '5', plainNote: 'Matches', stafferNote: 'witness_match_decisions' },
            { label: 'Witness appearances', value: '12', plainNote: 'Witnesses', stafferNote: 'witness_appearances' },
            { label: 'Accepted match decisions', value: '5', plainNote: 'Matches', stafferNote: 'witness_match_decisions' },
          ],
          'hearings'
        ),
      ],
    ])
  );
  assert.ok(mergedHearings);
  const hearingLabels = mergedHearings.stats.map((s) => s.label);
  assert.equal(new Set(hearingLabels).size, hearingLabels.length);
});

test('V2 all 26 dashboards and court-case/court profiles have non-template next questions', () => {
  assert.equal(DASHBOARD_CATALOG_26.length, 26);
  for (const entry of DASHBOARD_CATALOG_26) {
    const questions = getDashboardNextQuestions(entry.slug);
    assert.ok(questions.length >= 2 && questions.length <= 3, `Expected 2–3 questions for ${entry.slug}`);
    for (const q of questions) {
      assert.doesNotMatch(q.question, /^What does .* show\?$/i, `Template question on ${entry.slug}: ${q.question}`);
    }
  }

  const courtCaseDossier: LiveArchetypeDossier = {
    key: '1954-054',
    archetype: 'court-case',
    archetypeLabel: 'Supreme Court case',
    engineGroup: 'legal-policy',
    title: 'Brown v. Board of Education',
    subtitle: 'SCDB 1954',
    catalogSources: ['spicygov'],
    servingTable: 'scdb_cases',
    rollupMode: 'parent',
    supportsParentRollup: false,
    conflictCount: 0,
    plainSummary: '',
    whyItMatters: '',
    identifiers: [],
    stats: [],
    relationships: [],
    ddkTables: [],
    tables: [
      {
        id: 'scdb-profile',
        title: 'Supreme Court decision profile',
        subtitle: '',
        columns: [{ key: 'field', label: 'Field' }],
        rows: [{ id: '1', cells: { field: '9-0' } }],
      },
    ],
  };
  const courtCaseQs = buildRecordNextQuestions(courtCaseDossier);
  assert.ok(courtCaseQs.length >= 2);
  for (const q of courtCaseQs) {
    assert.doesNotMatch(q.question, /profile\?$/i, `Awkward profile? phrasing: ${q.question}`);
  }
});

test('P1 every server record type parses as a valid frontend route', () => {
  const registryIds = Object.keys(DOSSIER_REGISTRY);
  const specIds = ALL_22_ARCHETYPES.map((a) => a.id);
  assert.ok(registryIds.includes('court'), 'DOSSIER_REGISTRY must include court');
  assert.ok(specIds.includes('court'), 'ALL_22_ARCHETYPES must include court');

  for (const id of new Set([...registryIds, ...specIds])) {
    const parsed = parseAppHashRoute(`#/entity/${id}/org%3A6c6ab6a741ef4ab8`);
    assert.deepEqual(
      parsed,
      { kind: 'archetype', archetype: id, key: 'org:6c6ab6a741ef4ab8' },
      `Archetype "${id}" must parse cleanly as a frontend route`
    );
  }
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

test('P3 & P4 moved education/health orgs never claim Medicare-certified and emit computed lead insights with source and date', () => {
  const georgetown: LiveArchetypeDossier = {
    key: 'org:d96dad9ec8acc521',
    archetype: 'hospital-research',
    archetypeLabel: 'College or university',
    engineGroup: 'organizations',
    title: 'Georgetown University',
    subtitle: 'College or university',
    catalogSources: ['spicyentities'],
    servingTable: 'S04 graph_edges_by_subject',
    rollupMode: 'parent',
    supportsParentRollup: false,
    conflictCount: 0,
    plainSummary: 'Georgetown University (College or university) has 82 linked records (as of Nov 22, 2026).',
    whyItMatters: '',
    identifiers: [
      { label: 'IRS EIN', value: '530196603', system: 'ein' },
      { label: 'State', value: 'DC', system: 'plain' },
    ],
    stats: [
      { label: 'Linked records', value: '82', scopeNote: 'As of Nov 22, 2026', plainNote: '', stafferNote: '' },
      { label: 'Congressional testimony', value: '82', scopeNote: 'As of Nov 22, 2026', plainNote: '', stafferNote: '' },
    ],
    relationships: [
      {
        key: 'r1',
        relationshipType: 'testified_representing',
        subjectId: 'person:a',
        subjectLabel: 'Jeffrey Huther',
        subjectKind: 'person',
        objectId: 'org:d96dad9ec8acc521',
        objectLabel: 'Georgetown University',
        objectKind: 'organization',
        validFrom: '2026-03-18',
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
      {
        key: 'r2',
        relationshipType: 'testified_representing',
        subjectId: 'person:b',
        subjectLabel: 'Laura K. Cooper',
        subjectKind: 'person',
        objectId: 'org:d96dad9ec8acc521',
        objectLabel: 'Georgetown University',
        objectKind: 'organization',
        validFrom: '2025-12-16',
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
    ],
    tables: [],
    ddkTables: [],
  };

  const guSummary = buildProfileAtAGlance(georgetown);
  assert.doesNotMatch(guSummary, /medicare-certified/i);
  assert.doesNotMatch(guSummary, /in this release/i);
  assert.match(guSummary, /College or university/i);
  assert.match(guSummary, /testified before Congress 82 times/i);
  assert.match(guSummary, /Mar 18, 2026/);
  assert.match(guSummary, /Nov 22, 2026/);

  const cmsHospital: LiveArchetypeDossier = {
    ...georgetown,
    key: '050454',
    title: 'UCSF Medical Center',
    archetypeLabel: 'University, hospital, or research center',
    servingTable: 'hospital_cost_reports',
    identifiers: [{ label: 'CMS CCN', value: '050454', system: 'plain' }],
    stats: [{ label: 'Cost reports', value: '5', plainNote: '', stafferNote: '' }],
    relationships: [],
  };
  assert.match(buildProfileAtAGlance(cmsHospital), /Medicare-certified hospital \(CMS CCN 050454\)/);

  const scotus: LiveArchetypeDossier = {
    ...georgetown,
    key: 'org:6c6ab6a741ef4ab8',
    archetype: 'court',
    archetypeLabel: 'Court',
    title: 'Supreme Court of the United States',
    identifiers: [],
    stats: [{ label: 'Linked records', value: '141', scopeNote: 'As of Nov 22, 2026', plainNote: '', stafferNote: '' }],
    relationships: [
      {
        key: 'j1',
        relationshipType: 'judge_of',
        subjectId: 'person:kbj',
        subjectLabel: 'Ketanji Brown Jackson',
        subjectKind: 'person',
        objectId: 'org:6c6ab6a741ef4ab8',
        objectLabel: 'Supreme Court of the United States',
        objectKind: 'organization',
        validFrom: '2022-04-08',
        isCurrent: true,
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
      {
        key: 'j2',
        relationshipType: 'judge_of',
        subjectId: 'person:breyer',
        subjectLabel: 'Stephen Breyer',
        subjectKind: 'person',
        objectId: 'org:6c6ab6a741ef4ab8',
        objectLabel: 'Supreme Court of the United States',
        objectKind: 'organization',
        validFrom: '1994-08-03',
        validThrough: '2022-06-30',
        isCurrent: false,
        roleDetail: 'Retired (senior status 2022-06-30)',
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
      {
        key: 't1',
        relationshipType: 'testified_representing',
        subjectId: 'person:w1',
        subjectLabel: 'Chief Justice Witness',
        subjectKind: 'person',
        objectId: 'org:6c6ab6a741ef4ab8',
        objectLabel: 'Supreme Court of the United States',
        objectKind: 'organization',
        validFrom: '2026-07-14',
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
    ],
  };
  const scSummary = buildProfileAtAGlance(scotus);
  assert.doesNotMatch(scSummary, /in this release/i);
  assert.match(scSummary, /Links 2 federal judges \(1 currently serving\b/i);
  assert.match(scSummary, /latest appointment Apr 8, 2022/);
  assert.match(scSummary, /Federal Judicial Center/i);
  assert.match(scSummary, /Nov 22, 2026/);
});

test('P5 ranks Supreme Court and Georgetown University #1 and groups same-name SAM.gov registrations', () => {
  const scMatches: LiveSearchMatch[] = [
    {
      key: 'Supreme Court',
      archetype: 'atlas-concept',
      archetypeLabel: 'Policy topic',
      engineGroup: 'legal-policy',
      title: 'Supreme Court',
      subtitle: 'CRS Legislative Subject Terms',
      catalog: 'refspec',
    },
    {
      key: 'org:ohio',
      archetype: 'corporate-family',
      archetypeLabel: 'SAM.gov registrant',
      engineGroup: 'organizations',
      title: 'Supreme Court of Ohio',
      subtitle: 'UEI RKBVM1DEMS69 · OH · 1 linked record',
      catalog: 'spicyentities',
    },
    {
      key: 'org:6c6ab6a741ef4ab8',
      archetype: 'court',
      archetypeLabel: 'Court',
      engineGroup: 'organizations',
      title: 'Supreme Court of the United States',
      subtitle: 'Short name “Supreme Court” · 141 linked records',
      catalog: 'spicyentities',
    },
  ];
  const rankedSc = rankAndDedupeSearchMatches('supreme court', scMatches);
  assert.equal(rankedSc[0].key, 'org:6c6ab6a741ef4ab8');
  assert.equal(rankedSc[0].archetype, 'court');

  const guMatches: LiveSearchMatch[] = [
    {
      key: 'org:sam1',
      archetype: 'corporate-family',
      archetypeLabel: 'SAM.gov registrant',
      engineGroup: 'organizations',
      title: 'Georgetown University',
      subtitle: 'Federal contractor (SAM.gov) · UEI TF2CMKY1HMX9 · DC · 1 linked record',
      catalog: 'spicyentities',
    },
    {
      key: 'org:sam2',
      archetype: 'corporate-family',
      archetypeLabel: 'SAM.gov registrant',
      engineGroup: 'organizations',
      title: 'Georgetown University',
      subtitle: 'Federal contractor (SAM.gov) · UEI ZJEJMZ7MZ1F7 · DC · No linked public records found',
      catalog: 'spicyentities',
    },
    {
      key: 'org:sam3',
      archetype: 'corporate-family',
      archetypeLabel: 'SAM.gov registrant',
      engineGroup: 'organizations',
      title: 'Georgetown University',
      subtitle: 'Federal contractor (SAM.gov) · UEI HYNALLQ5HNL4 · DC · No linked public records found',
      catalog: 'spicyentities',
    },
    {
      key: 'org:d96dad9ec8acc521',
      archetype: 'hospital-research',
      archetypeLabel: 'College or university',
      engineGroup: 'organizations',
      title: 'Georgetown University',
      subtitle: 'EIN 530196603 · DC · 82 linked records',
      catalog: 'spicyentities',
    },
  ];
  const rankedGu = rankAndDedupeSearchMatches('georgetown university', guMatches);
  assert.equal(rankedGu.length, 1);
  assert.equal(rankedGu[0].key, 'org:d96dad9ec8acc521');
  assert.equal(rankedGu[0].archetype, 'hospital-research');
  assert.equal(rankedGu[0].groupedSamRegistrations?.length, 3);
  assert.match(rankedGu[0].subtitle, /\+3 SAM\.gov registrations/);
});
