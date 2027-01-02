import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import {
  parseDossierSortableDate,
  stripDossierHtml,
} from './dossierHelpers.ts';
import { DIRECTORY_RECORDS, STANDALONE_RECORDS } from './registry.ts';
import { assemblePopularActDossier } from './archetypes/popularActDossier.ts';
import {
  assembleExecutiveOrderDossier,
  matchExecutiveOrderByKey,
} from './archetypes/executiveOrderDossier.ts';
import {
  buildAgencyHierarchyTable,
  humanizeAgencyRelatedEdges,
} from './archetypes/federalAgencyMatching.ts';
import {
  matchMemberRecord,
  transformMemberOfCongressDossier,
} from './archetypes/memberOfCongressDossier.ts';
import {
  transformCourtPeopleDossier,
  transformFjcJudgeDossier,
} from './archetypes/federalJudgeDossier.ts';
import { findFjcJudgeMatches } from './archetypes/judgeIdentity.ts';
import { transformHealthcareProviderDossier } from './archetypes/healthcareProviderDossier.ts';
import { transformNonprofit527Dossier } from './archetypes/nonprofit527Dossier.ts';
import { transformHospitalResearchDossier } from './archetypes/hospitalResearchDossier.ts';
import { transformForeignPrincipalDossier } from './archetypes/foreignPrincipalDossier.ts';
import {
  matchBillRecordAndSubjects,
  transformBillDiffDossier,
} from './archetypes/billDiffDossier.ts';
import { transformCourtCaseDossier } from './archetypes/courtCaseDossier.ts';
import { transformHearingVideoDossier } from './archetypes/hearingVideoDossier.ts';
import { transformPlaceDistrictDossier } from './archetypes/placeDistrictDossier.ts';
import { transformFederalRuleDossier } from './archetypes/federalRuleDossier.ts';
import { transformPacCommitteeEnrichment } from './archetypes/pacCommitteeDossier.ts';
import { transformCorporateFamilyEnrichment } from './archetypes/corporateFamilyEnricher.ts';
import { joinMemberScorecardRatings } from './archetypes/memberScorecards.ts';
import { buildMemberCampaignMoney } from './archetypes/memberCampaignMoney.ts';
import { transformPartDDrugDossier } from './archetypes/partDDrugDossier.ts';
import { buildTopicTables } from '../crsTopicTables.ts';
import { tableForCsv } from '../../utils/tableCsv.ts';

const specById = (id: string) => {
  const found = ALL_ARCHETYPES.find((a) => a.id === id);
  assert.ok(found, `Missing archetype spec for ${id}`);
  return found;
};

test('every record type is built in exactly one way', () => {
  const keys = [...Object.keys(DIRECTORY_RECORDS), ...Object.keys(STANDALONE_RECORDS)].sort();
  const expected = ALL_ARCHETYPES.map((a) => a.id).sort();
  assert.deepEqual(keys, expected);
});

test('dossierHelpers parse dates and strip HTML cleanly', () => {
  assert.equal(parseDossierSortableDate('2024-03-15'), Date.UTC(2024, 2, 15));
  assert.equal(parseDossierSortableDate('03/15/2024'), Date.UTC(2024, 2, 15));
  assert.equal(parseDossierSortableDate('20240315'), Date.UTC(2024, 2, 15));
  assert.equal(stripDossierHtml('<p>Hello &amp; <b>world</b>&nbsp;!</p>'), 'Hello & world !');
  // An escaped entity is text about markup, not markup.
  assert.equal(stripDossierHtml('Use &amp;lt;b&amp;gt; &lt;5% &quot;AT&amp;T&quot;'), 'Use &lt;b&gt; <5% "AT&T"');
});

test('transformMemberOfCongressDossier joins terms, bills, and scorecard ratings', () => {
  const member = matchMemberRecord(
    [
      {
        bioguide_id: 'P000197',
        name_official_full: 'Nancy Pelosi',
        name_first: 'Nancy',
        name_last: 'Pelosi',
        current_term_type: 'rep',
        current_term_state: 'CA',
        current_term_party: 'Democrat',
        current_term_district: '11',
      },
    ],
    'p000197'
  );
  assert.ok(member);
  const ratings = joinMemberScorecardRatings(
    'P000197',
    [{ scorecard_id: 'sc1', publisher_member_key: 'm1', bioguide_id: 'P000197' }],
    [{ scorecard_id: 'sc1', publisher_name_text: 'LCV', title: 'LCV Scorecard', year_text: '2024', source_url: 'https://example.org' }],
    [
      { scorecard_id: 'sc1', metric_id: 'score', publisher_member_key: 'm1', value_number: 98 },
      { scorecard_id: 'sc1', metric_id: 'max_score', publisher_member_key: 'm1', value_number: 100 },
    ]
  );
  assert.equal(ratings.length, 1);
  assert.equal(ratings[0].score, '98');

  const dossier = transformMemberOfCongressDossier(
    specById('member-of-congress'),
    'legal',
    member,
    [{ bioguide_id: 'P000197', term_type: 'rep', term_start: '2023-01-03', term_end: '2025-01-03', term_state: 'CA', term_party: 'Democrat', term_district: '11' }],
    [{ bill_id: 'hr1-118', congress: 118, bill_type: 'hr', bill_number: '1', title: 'Sample Act', introduced_date: '2023-01-10', sponsor_bioguide_id: 'P000197', cosponsor_count: 5 }],
    {
      ratings: joinMemberScorecardRatings(
        'P000197',
        [{ scorecard_id: 'sc1', publisher_member_key: 'm1', bioguide_id: 'P000197' }],
        [{ scorecard_id: 'sc1', publisher_name_text: 'LCV', title: 'LCV Scorecard', year_text: '2024', source_url: 'https://example.org' }],
        [{ scorecard_id: 'sc1', metric_id: 'score', publisher_member_key: 'm1', value_number: 98 }]
      ),
    }
  );
  assert.equal(dossier.key, 'P000197');
  assert.equal(dossier.tables.length, 3);
  assert.equal(dossier.tables[0].id, 'member-sponsored-bills');
  assert.equal(dossier.tables[1].id, 'member-terms');
  assert.equal(dossier.tables[2].id, 'member-scorecards');
});

test('federalJudgeDossier handles FJC matches and CourtListener fallback', () => {
  const [fjcRow] = findFjcJudgeMatches(
    [{ nid: '1234', first_name: 'John', middle_name_raw: 'G.', last_name: 'Roberts', suffix_raw: 'Jr.' }],
    'John Roberts'
  );
  assert.ok(fjcRow);
  const fjcDossier = transformFjcJudgeDossier(
    specById('federal-judge'),
    'legal',
    fjcRow,
    [{ nid: '1234', service_ordinal: 2, appointment_title_raw: 'Chief Justice', appointing_president_raw: 'George W. Bush', appointing_president_party_raw: 'Republican', nomination_date: '2005-09-06' }],
    [{ nid: '1234', service_ordinal: 2 }],
    [{ person_id: '99', fjc_id: '1234', name_first: 'John', name_last: 'Roberts' }],
    [{ financial_disclosure_id: 'd1', year: '2023', person_id: '99' }],
    [{ financial_disclosure_id: 'd1', source: 'Law School', location: 'DC', purpose: 'Lecture' }],
    []
  );
  assert.equal(fjcDossier.key, '1234');
  // Appointments, travel, and the disclosure reports themselves.
  assert.deepEqual(
    fjcDossier.tables.map((t) => t.id),
    ['judge-appointments', 'judge-reimbursements', 'judge-disclosures']
  );

  const fallback = transformCourtPeopleDossier(
    specById('federal-judge'),
    'legal',
    { person_id: '500', slug: 'jane-doe', name_first: 'Jane', name_last: 'Doe' },
    [{ financial_disclosure_id: 'd2', year: '2024', person_id: '500', report_type: 'Annual' }],
    [],
    [{ financial_disclosure_id: 'd2', source: 'Bar Assoc', description: 'Plaque', value: '$50' }]
  );
  assert.equal(fallback.key, 'courtlistener:500');
  assert.equal(fallback.servingTable, 'court_people');
  assert.equal(fallback.tables.length, 2);
});

test('billDiffDossier matches bill subjects and builds section diffs', () => {
  const matched = matchBillRecordAndSubjects(
    'hr815-118',
    [{ bill_id: 'hr815-118', congress: 118, bill_type: 'hr', bill_number: '815', title: 'Security Act', policy_area: 'Armed Forces', introduced_date: '2023-02-02', action_count: 10 }],
    [{ bill_id: 'hr815-118', from_version_code: 'ih', to_version_code: 'eh', added_count: 2, modified_count: 3, removed_count: 1 }],
    [{ bill_id: 'hr815-118', subjects: ['Defense', 'Appropriations'] }]
  );
  assert.ok(matched.matchedBill);
  assert.deepEqual(matched.billSubjects, ['Appropriations', 'Defense']);

  const dossier = transformBillDiffDossier(
    specById('bill-diff'),
    'legal',
    'hr815-118',
    matched.matchedBill,
    matched.matchedDiffs,
    matched.billSubjects,
    // Real order in the source: the law is not the last row and the first draft is.
    [
      { bill_id: 'hr815-118', action_date: '2024-02-13', action_desc: 'Passed Senate', summary_html: '<p>Senate text.</p>' },
      { bill_id: 'hr815-118', action_date: '2024-04-24', action_desc: 'Public Law', summary_html: '<p>Funds national defense.</p>' },
      { bill_id: 'hr815-118', action_date: '2023-02-02', action_desc: 'Introduced in House', summary_html: '<p>Veterans emergency care.</p>' },
    ],
    [{ bill_id: 'hr815-118', action_date: '2024-04-24', chamber: 'Senate', action_text: 'Became Public Law' }],
    [{ bill_id: 'hr815-118', name: 'Appropriations' }],
    [{ bill_id: 'hr815-118', seq: 1, op: 'modified', section_number: '101', heading: 'Funding', financial_amounts_changed: true }]
  );
  assert.equal(dossier.key, 'hr815-118');
  assert.equal(dossier.tables.length, 4);
  assert.equal(dossier.plainSummary, 'Funds national defense.');
});

test('remaining specialized dossier transforms return structured LiveArchetypeDossier', () => {
  const provider = transformHealthcareProviderDossier(
    specById('healthcare-provider'),
    '1234567890',
    'legal',
    [{ npi: '1234567890', first_name: 'Alice', last_or_organization_name: 'Smith', specialty: 'Cardiology', city: 'Boston', state: 'MA', beneficiaries: 100, services: 250, medicare_payment_usd: 50000, benefit_year: '2022' }],
    [{ npi: '1234567890', name: 'Alice Smith', program_year: '2022', payment_category: 'Speaking', general_amount_usd: 1000, research_amount_usd: 0, category_amount_usd: 1000 }]
  );
  assert.ok(provider);
  assert.equal(provider.tables.length, 2);

  const np527 = transformNonprofit527Dossier(
    specById('nonprofit-527'),
    'legal',
    { ein: '12-3456789', organization_name: 'CIVIC ACTION 527', mailing_address_city: 'Austin', mailing_address_state: 'TX', established_date: '2020-01-01' },
    [{ ein: '123456789', form_id_number: 'F1', period_begin_date: '2024-01-01', period_end_date: '2024-06-30', total_sched_a: 250000, total_sched_b: 120000 }],
    [],
    []
  );
  assert.equal(np527.key, '12-3456789');
  assert.equal(np527.tables.length, 1);

  const hosp = transformHospitalResearchDossier(
    specById('hospital-research'),
    '050001',
    'legal',
    [{ ccn: '050001', report_id: 'R1', form: '2552-10', cohort_year: '2010' }],
    [{ ccn: '050001', measure: 'total_beds', unit: 'beds', value: 300, fiscal_begin: '2010-01-01', fiscal_end: '2010-12-31' }]
  );
  assert.ok(hosp);
  assert.equal(hosp.key, '050001');

  const fara = transformForeignPrincipalDossier(
    specById('foreign-principal'),
    'Japan',
    'legal',
    [{ registration_number: '100', principal_name: 'Embassy of Japan', country: 'Japan', registration_date: '2020-01-01', relationship_status: 'Active' }],
    [{ registration_number: '100', registrant_name: 'Beltway Advisors LLC' }],
    [{ registration_number: '100', principal_name: 'Embassy of Japan', document_type: 'Exhibit AB', stamped_date: '2024-02-01' }]
  );
  assert.ok(fara);
  assert.equal(fara.tables.length, 2);

  const courtCase = transformCourtCaseDossier(
    specById('court-case'),
    '2023-001',
    'legal',
    [{ case_id: '2023-001', docket: '22-451', term: '2023', chief: 'Roberts', case_name: 'LOPER BRIGHT ENTERPRISES v. RAIMONDO', date_decision: '2024-06-28', maj_votes: '6', min_votes: '3', precedent_alteration: '1' }]
  );
  assert.ok(courtCase);
  assert.equal(courtCase.stats[1].value, 'Altered');

  const hearing = transformHearingVideoDossier(
    specById('hearing-video'),
    'CHRG-118shrg12345',
    'legal',
    [{ package_id: 'CHRG-118shrg12345', congress: '118', chamber: 'Senate', title: 'AI Oversight Hearing', held_date: '2024-05-01', body_text: 'The committee will come to order.' }]
  );
  assert.ok(hearing);
  assert.equal(hearing.key, 'CHRG-118shrg12345');

  const place = transformPlaceDistrictDossier(
    specById('place-district'),
    'CA-12',
    'legal',
    [{ name: 'Congressional District 12, California', district_geoid: '0612', congressional_district: '12', measure: 'median_income', unit: 'usd', estimate: 95000, vintage: '2022' }],
    [{ state: 'CA', district: '12', office: 'H', candidate_name: 'Barbara Lee', party: 'DEM', votes: 200000, source_cycle: '2022', general_winner_raw: 'W' }],
    [{ state: 'CA', congressional_district: '12', location_code: 'CA100', city: 'Oakland', rentable_square_feet_raw: 25000 }]
  );
  assert.ok(place);
  assert.equal(place.tables.length, 3);

  const rule = transformFederalRuleDossier(
    specById('federal-rule'),
    '2060-AV00',
    'legal',
    [{ rin: '2060-AV00', agency_name: 'EPA', title: 'Clean Air Standard', stage: 'Final Rule', received_date: '2024-01-15', review_days: 45, economically_significant: 'Yes', review_status: 'Concluded' }],
    [{ rin: '2060-AV00', meeting_date: '2024-02-01', requestor_organization: 'Sierra Club', requestor_name: 'Alex Rivera' }]
  );
  assert.ok(rule);
  assert.equal(rule.tables.length, 2);

  const pacEnrich = transformPacCommitteeEnrichment(
    { name: 'Future Forward', fecCommitteeId: 'C00669259' },
    [{ spender_id: 'C00669259', spender_name: 'Future Forward', candidate_name: 'Candidate A', support_oppose: 'S', total: 5000000, source_cycle: '2024' }],
    [{ entity_id: 'C00669259', entity_name: 'Future Forward', source_cycle: '2024', receipts: 10000000, disbursements: 8000000, cash_on_hand: 2000000 }]
  );
  assert.equal(pacEnrich.tables.length, 2);

  const corpEnrich = transformCorporateFamilyEnrichment(
    { name: 'Boeing Co.', secCik: '0000012927', uei: 'NU2UC8MX6NK1' },
    [{ cik: '12927', form: '10-K', filing_date: '2024-01-31', accession: '0001-24-0001', filing_url: 'https://sec.gov/test' }],
    [{ recipient_uei: 'NU2UC8MX6NK1', awarding_agency_code: '097', federal_action_obligation: 12000000, action_date: '2024-03-01' }],
    [{ rin: '2120-AA01', meeting_date: '2024-02-10', requestor_organization: 'Boeing Company', requestor_name: 'Pat Smith', title: 'Aviation Safety' }]
  );
  assert.equal(corpEnrich.tables.length, 3);
});

test('assemblePopularActDossier resolves see_also cross-references and statutory placements', () => {
  const dossier = assemblePopularActDossier(
    specById('popular-act'),
    'popular-act',
    'Clean Water Act',
    'parent',
    [
      {
        name: 'Clean Water Act',
        name_key: 'clean water act',
        table3_key: '',
        usc_title: '',
        usc_section: '',
        see_also: 'Federal Water Pollution Control Act',
        see_also_key: 'federal water pollution control act',
        release_point: '119-10',
        statutes_at_large_volume: '',
        statutes_at_large_page: '',
      },
      {
        name: 'Federal Water Pollution Control Act',
        name_key: 'federal water pollution control act',
        table3_key: 'Pub. L. 92-500',
        usc_title: '33',
        usc_section: '1251',
        release_point: '119-10',
        statutes_at_large_volume: '86',
        statutes_at_large_page: '816',
      },
    ]
  );
  assert.equal(dossier.title, 'Clean Water Act');
  assert.equal(dossier.notFound, undefined);
  assert.equal(dossier.tables[0]?.rows.length, 1);
  assert.ok(dossier.plainSummary.includes('Federal Water Pollution Control Act'));
  // The number and the place are of the law it is listed under, which can be a later one.
  assert.equal(dossier.subtitle, 'Listed under the Federal Water Pollution Control Act');
  assert.equal(dossier.identifiersHeading, 'Statutory record of the Federal Water Pollution Control Act');
});

test('matchExecutiveOrderByKey and assembleExecutiveOrderDossier preserve stale status and identifiers', () => {
  const orders = [
    {
      eoNumber: '14008',
      documentNumber: '2021-02177',
      signingDate: '2021-01-27',
      publicationDate: '2021-02-01',
      title: 'Tackling the Climate Crisis at Home and Abroad',
      president: 'Joseph R. Biden Jr.',
      bodyText: 'Section 1. Policy. The Environmental Protection Agency shall lead.',
      rawMetadataJson: '',
      htmlUrl: 'https://www.federalregister.gov/d/2021-02177',
    },
  ];
  const { matched, cleanedNum } = matchExecutiveOrderByKey(orders, 'EO 14008');
  assert.ok(matched);
  assert.equal(cleanedNum, '14008');
  const dossier = assembleExecutiveOrderDossier(
    specById('executive-order'),
    'executive-order',
    'EO 14008',
    'parent',
    matched,
    []
  );
  assert.equal(dossier.title, 'Executive Order 14008: Tackling the Climate Crisis at Home and Abroad');
});

test('humanizeAgencyRelatedEdges and buildAgencyHierarchyTable transform agency records cleanly', () => {
  const edges = humanizeAgencyRelatedEdges([
    {
      key: 'e1',
      subjectId: '123456',
      subjectLabel: '123456',
      subjectKind: 'person',
      objectId: 'org:epa',
      objectLabel: 'EPA',
      objectKind: 'agency',
      relationshipType: 'former_official_of',
      isCurrent: false,
      conflict: false,
      sourceCatalog: 'spicyentities',
    },
  ]);
  assert.equal(edges[0]?.subjectLabel, 'Unnamed former official');

  const table = buildAgencyHierarchyTable(
    [
      {
        resource_iri: 'urn:ref:federal-register-agency:145',
        fr_id: '145',
        slug: 'environmental-protection-agency',
        name: 'Environmental Protection Agency',
        short_name: 'EPA',
        parent: '',
        regulations_gov_codes: ['EPA'],
        current_successors: [],
      },
      {
        resource_iri: 'urn:ref:federal-register-agency:999',
        fr_id: '999',
        slug: 'office-of-air',
        name: 'Office of Air and Radiation',
        short_name: 'OAR',
        parent: 'urn:ref:federal-register-agency:145',
        regulations_gov_codes: [],
        current_successors: [],
      },
    ],
    {
      resource_iri: 'urn:ref:federal-register-agency:145',
      fr_id: '145',
      slug: 'environmental-protection-agency',
      name: 'Environmental Protection Agency',
      short_name: 'EPA',
      parent: '',
      regulations_gov_codes: ['EPA'],
      current_successors: [],
    },
    []
  );
  assert.ok(table);
  assert.equal(table.rows.length, 1);
  assert.equal(table.rows[0]?.cells.kind, 'Component');
});

test('placeholder entity keys never resolve to a federal-rule profile', async () => {
  const { isPlaceholderEntityKey } = await import('../../utils/civicPrimitives.ts');
  for (const bad of ['', '   ', 'Unknown', 'unknown', 'N/A', 'na', 'none', 'null', '0', '0000-0000', '-', '—']) {
    assert.equal(isPlaceholderEntityKey(bad), true, `Expected placeholder for ${JSON.stringify(bad)}`);
  }
  assert.equal(isPlaceholderEntityKey('2060-AV01'), false);
  assert.equal(isPlaceholderEntityKey('111-hr-3590'), false);

  const spec = specById('federal-rule');
  const rows = [
    {
      rin: 'Unknown',
      agency_name: 'Department of Transportation',
      title: 'Policy Regarding Airport Rates and Charges',
      stage: 'Final Rule',
      received_date: '2025-01-10',
    },
    {
      rin: '2060-AV01',
      agency_name: 'Environmental Protection Agency',
      title: 'Real Clean Air Rule',
      stage: 'Final Rule',
      received_date: '2025-02-01',
    },
  ];
  for (const badKey of ['Unknown', 'N/A', '', '0']) {
    assert.equal(transformFederalRuleDossier(spec, badKey, 'parent', rows, []), null);
  }
  const real = transformFederalRuleDossier(spec, '2060-AV01', 'parent', rows, []);
  assert.ok(real);
  assert.equal(real.title, 'Real Clean Air Rule');
  assert.equal(real.key, '2060-AV01');
});

test('every money column on a record or topic page downloads full amounts', () => {
  const amount = 12_345_678.9;
  const failed = { state: 'failed' as const };
  const total = { firmIncomeUsd: amount, inHouseExpensesUsd: amount, filings: 2 };
  const tables = [
    ...(transformHealthcareProviderDossier(
      specById('healthcare-provider'), '1234567890', 'legal',
      [{ npi: '1234567890', medicare_payment_usd: amount }],
      [{ npi: '1234567890', general_amount_usd: amount, research_amount_usd: amount, associated_research_amount_usd: amount }]
    )?.tables ?? []),
    ...transformNonprofit527Dossier(
      specById('nonprofit-527'), 'legal', { ein: '123456789' },
      [{ ein: '123456789', total_sched_a: amount, total_sched_b: amount }],
      [{ ein: '123456789', contribution_amount: amount }],
      [{ ein: '123456789', expenditure_amount: amount }]
    ).tables,
    ...(transformHospitalResearchDossier(
      specById('hospital-research'), '050001', 'legal', [{ ccn: '050001' }],
      [{ ccn: '050001', measure: 'total_costs', unit: '$', value: amount }]
    )?.tables ?? []),
    ...transformPacCommitteeEnrichment(
      { name: 'Future Forward', fecCommitteeId: 'C00669259' },
      [{ spender_id: 'C00669259', support_oppose: 'S', total: String(amount), source_cycle: '2024' }],
      [{ entity_id: 'C00669259', receipts: amount, disbursements: amount, cash_on_hand: amount, debts_owed: amount }]
    ).tables,
    ...transformCorporateFamilyEnrichment(
      { name: 'Boeing Co.', secCik: '0000012927', uei: 'NU2UC8MX6NK1' }, [],
      [{ recipient_uei: 'NU2UC8MX6NK1', federal_action_obligation: amount }], []
    ).tables,
    ...buildMemberCampaignMoney(
      [{ entity_id: 'C1', receipts: amount, disbursements: amount, cash_on_hand: amount }],
      { state: 'complete', count: 1 }
    ).tables,
    ...(transformPartDDrugDossier(specById('atlas-concept'), 'humira', 'legal', [
      { brand_name: 'Humira', aggregation_level: 'all_manufacturers', benefit_year: '2024', total_spending_usd: amount },
    ])?.tables ?? []),
    ...buildTopicTables('Health', {
      rules: failed, reviews: failed, reports: failed,
      lobbying: { state: 'loaded', total, issues: [{ ...total, code: 'HCR', title: 'Health' }], periodStart: '', periodEnd: '' },
    }, [], '2026-12-23'),
  ];
  const headings = tables.flatMap((table) => tableForCsv(table.columns, table.rows).headings);
  assert.deepEqual(headings.filter((heading) => heading.includes('(rounded)')), []);
  assert.equal(headings.filter((heading) => heading.includes('(US dollars)')).length, 24);
});

test('SCOTUS legal copy uses vacated (set aside) and sent back, Joined opinion role, and Chief Justice Roberts (ss-tdmy)', async () => {
  const { transformCourtCaseDossier } = await import('./archetypes/courtCaseDossier.ts');
  const dossier = transformCourtCaseDossier(
    specById('court-case'),
    '2023-055',
    'legal',
    [
      {
        case_id: '2023-055',
        docket_id: '2023-055-01',
        term: '2023',
        chief: 'Roberts',
        docket: '22-451',
        case_name: 'LOPER BRIGHT ENTERPRISES v. RAIMONDO',
        date_decision: '2024-06-28',
        us_cite: '603 U.S. 369',
        issue_area: 9,
        decision_direction: 1,
        case_disposition: 5,
        precedent_alteration: 1,
        maj_votes: 6,
        min_votes: 3,
      },
    ],
    { state: 'complete', count: 1 },
    {
      rows: [
        { case_id: '2023-055', justice: 111, justice_name: 'JGRoberts', vote: 1, opinion: 2, majority: 2 },
        { case_id: '2023-055', justice: 112, justice_name: 'SAAlito', vote: 1, opinion: 1, majority: 2 },
        { case_id: '2023-055', justice: 113, justice_name: 'EKagan', vote: 2, opinion: 2, majority: 1 },
      ],
      coverage: { state: 'complete', count: 3 },
    }
  );
  assert.ok(dossier);
  assert.match(dossier.plainSummary, /vacated \(set aside\) and sent back/);
  assert.doesNotMatch(dossier.plainSummary, /canceled the lower ruling/i);
  const authorFact = dossier.identifiers.find((i) => i.label === 'Opinion of the Court');
  assert.equal(authorFact?.value, 'Chief Justice Roberts');
  const votesTable = dossier.tables.find((t) => t.id === 'justice-votes');
  const alitoRow = votesTable?.rows.find((r) => r.cells.justice === 'Alito');
  assert.equal(alitoRow?.cells.opinion, 'Joined');
});

test('CBO fiscal years parse cleanly in readSourceDate and Decade/Congress filters sort descending (ss-xzdl, ss-tdmy)', async () => {
  const { readSourceDate, createYearTally } = await import('../sources/yearTally.ts');
  const { newestFirstFilterOptions } = await import('../explorers/datasets/explorerDatasetHelpers.ts');
  assert.equal(readSourceDate('FY1962'), '1962');
  assert.equal(readSourceDate('FY 2025'), '2025');
  assert.equal(readSourceDate(2024), '2024');
  const tally = createYearTally({ earliestYear: 1962, latestDay: '2026-12-31' });
  tally.add('FY1962');
  tally.add('FY2025');
  assert.equal(tally.result().unusable, 0);
  assert.equal(tally.result().newest, '2025');

  const decades = newestFirstFilterOptions(['1990s', '2020s', '1990s', '2000s', '2010s', 'Not reported']);
  assert.deepEqual(decades.map((o) => o.value), ['2020s', '2010s', '2000s', '1990s', 'Not reported']);

  const congresses = newestFirstFilterOptions(['117th Congress', '118th Congress', '118th Congress', '119th Congress', 'Not reported']);
  assert.deepEqual(congresses.map((o) => o.value), ['119th Congress', '118th Congress', '117th Congress', 'Not reported']);
});

test('federal-agency org: resolution resolves by agencyByOrg/name/alias, falls back to entity-graph for CISA, and suppresses duplicate search names (ss-0y7e)', async () => {
  const { buildEntityGraphDossier } = await import('./archetypes/entityGraphDossier.ts');
  const { loadAgencyDossier, resolveAgencyRecordForKey } = await import('./archetypes/agencyPage.ts');
  const { listSearchNames } = await import('../publish/searchNames.ts');

  const makeAgency = (id: string, name: string, shortName: string, slug: string) => ({
    resource_iri: `urn:ref:federal-register-agency:${id}`,
    fr_id: id,
    slug,
    name,
    short_name: shortName,
    parent: '',
    regulations_gov_codes: [shortName],
    current_successors: [] as string[],
  });
  const makeOrg = (orgId: string, canonicalName: string, orgKind = 'federal_agency') => ({
    orgId,
    canonicalName,
    orgKind,
    parentOrgId: '',
    secCik: '',
    fecCommitteeId: '',
    committeeSystemCode: '',
    uei: '',
    ein: '',
    state: '',
    edgeCount: 12,
  });
  const makeNames = (entries: [string, { label: string; kind: string }[]][] = []) => ({
    byId: new Map(entries),
    search: () => new Map(),
  });
  const baseDirectory = (overrides: Record<string, unknown> = {}) =>
    ({
      agencies: [],
      agencyAliases: [],
      agencyEvents: [],
      agencySuccessors: [],
      agencyByOrg: new Map(),
      agencyOrg: new Map(),
      atlasSchemes: [],
      atlasConcepts: [],
      atlasRelations: [],
      popularActs: [],
      congressionalCommittees: [],
      committees: { lookup: () => undefined, keyFor: () => '' },
      committeeOrgIdByCode: new Map(),
      people: { byId: new Map(), byExternal: new Map() },
      orgMetaById: new Map(),
      orgIdByExternalId: new Map(),
      externalEntityIdMap: new Map(),
      names: makeNames(),
      edges: [],
      edgeCountByEntityId: new Map(),
      csrIndex: { getNodeById: () => null },
      ...overrides,
    }) as unknown as Parameters<typeof listSearchNames>[0];

  const epa = makeAgency('145', 'Environmental Protection Agency', 'EPA', 'environmental-protection-agency');
  const dhs = makeAgency('227', 'Homeland Security Department', 'DHS', 'homeland-security-department');
  const names = makeNames([['org:alias123', [{ label: 'EPA', kind: 'short_name' }]]]);

  const resolvedData = baseDirectory({
    agencies: [epa, dhs],
    agencyByOrg: new Map([['org:dhs123', dhs]]),
    orgMetaById: new Map([
      ['org:epa-by-name', makeOrg('org:epa-by-name', 'Environmental Protection Agency')],
      ['org:alias123', makeOrg('org:alias123', 'U.S. Env. Protection Org')],
    ]),
    names,
  });
  assert.equal(resolveAgencyRecordForKey(resolvedData, 'org:dhs123')?.resource_iri, dhs.resource_iri);
  assert.equal(resolveAgencyRecordForKey(resolvedData, 'org:epa-by-name')?.resource_iri, epa.resource_iri);
  assert.equal(resolveAgencyRecordForKey(resolvedData, 'org:alias123')?.resource_iri, epa.resource_iri);

  const cisaOrg = makeOrg('org:fed4a8fb97e99821', 'Cybersecurity and Infrastructure Security Agency', 'federal_agency');
  const cisaData = baseDirectory({ orgMetaById: new Map([[cisaOrg.orgId, cisaOrg]]) });
  const cisaDossier = await loadAgencyDossier(
    {
      spec: specById('federal-agency'),
      archetype: 'federal-agency',
      key: cisaOrg.orgId,
      rollupMode: 'parent',
      data: cisaData,
    },
    buildEntityGraphDossier
  );
  assert.notEqual(cisaDossier.notFound, true);
  assert.equal(cisaDossier.archetype, 'federal-agency');
  assert.equal(cisaDossier.title, 'Cybersecurity and Infrastructure Security Agency');

  const dupEpaOrg = makeOrg('org:epa-dup-001', 'Environmental Protection Agency', 'federal_agency');
  const searchNames = listSearchNames(
    baseDirectory({
      agencies: [epa],
      orgMetaById: new Map([
        [dupEpaOrg.orgId, dupEpaOrg],
        [cisaOrg.orgId, cisaOrg],
      ]),
    })
  );
  const agencyKeys = searchNames.filter((n) => n.match.archetype === 'federal-agency').map((n) => n.match.key);
  assert.ok(agencyKeys.includes(epa.resource_iri));
  assert.ok(!agencyKeys.includes(dupEpaOrg.orgId));
  assert.ok(agencyKeys.includes(cisaOrg.orgId));
});
