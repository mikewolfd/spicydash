import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_CATALOG_26 } from '../../data/dashboardCatalog.ts';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../data/dashboardDirectory.ts';
import type { InsightDashboard, LiveArchetypeDossier } from '../../types/entities.ts';
import { getDashboardNextQuestions } from '../../utils/dashboardNextQuestions.ts';
import { createAtlas } from '../../utils/graphKernel.ts';
import { extractSourceTableFromNote } from '../../utils/homepageFormatting.ts';
import { buildProfileAtAGlance } from '../../utils/profileAtAGlance.ts';
import { buildRecordNextQuestions } from '../../utils/recordNextQuestions.ts';
import { committeeIndex } from '../directory.ts';
import { archetypeForOrgKind, formatOrgKindLabel } from '../graph/graphIndexBuilders.ts';
import type { OrgEntityMeta, RefspecAgencyRow } from '../graph/graphTypes.ts';
import { buildCanonicalDashboardFromParts } from '../insights/mergedInsights.ts';
import {
  validateArchetypeDestination,
  validateDossierDestinations,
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
  return {
    agencies,
    agencyByOrg: new Map([['org:epa', epa]]),
    orgMetaById,
    orgIdByExternalId: new Map(),
    committees,
    committeeOrgIdByCode,
    atlas,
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
