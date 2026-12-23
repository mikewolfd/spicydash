import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import { SEARCH_ALIASES } from '../../data/searchAliases.ts';
import { buildCsrGraphIndex } from '../../utils/csrGraphIndex.ts';
import { attachGraphConnectionsToDossier } from './dossierContext.ts';
import { joinMemberScorecardRatings } from './archetypes/memberOfCongressDossier.ts';
import { transformFjcJudgeDossier } from './archetypes/federalJudgeDossier.ts';
import { selectBestBillSummary } from './archetypes/billDiffDossier.ts';
import { transformForeignPrincipalDossier } from './archetypes/foreignPrincipalDossier.ts';
import { transformCorporateFamilyEnrichment } from './archetypes/corporateFamilyEnricher.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import type { LiveArchetypeDossier } from '../../types/entities.ts';

const getArchetypeSpec = (id: string) => ALL_ARCHETYPES.find((a) => a.id === id);

describe('Batch 1 dossier correctness (H1, H3, H4, H8, H9, H10, H13)', () => {
  it('H1: attachGraphConnectionsToDossier does not fall back to title prefix/substring match when key ID is absent', () => {
    const edges = [
      {
        key: 'e-dad',
        subjectId: 'person:dad',
        subjectLabel: 'Robert Menendez Sr.',
        subjectKind: 'person',
        relationshipType: 'committee_member',
        objectId: 'committee:fr',
        objectLabel: 'Senate Foreign Relations Committee',
        objectKind: 'committee',
        conflict: false,
        sourceCatalog: 'test',
        validFrom: '2012-01-01',
        validThrough: '2014-01-01',
      },
    ];
    const csrIndex = buildCsrGraphIndex(edges);
    const data = { csrIndex, edges } as unknown as MultiCatalogDataCache;
    const dossier = {
      key: 'M001226',
      archetype: 'member-of-congress',
      archetypeLabel: 'Member of Congress',
      engineGroup: 'people',
      title: 'Robert Menendez',
      subtitle: 'NJ-08',
      catalogSources: [],
      servingTable: 'members',
      rollupMode: 'legal',
      supportsParentRollup: false,
      inConnectionGraph: false,
      notableTwoHopPaths: [],
      conflictCount: 0,
      plainSummary: '',
      whyItMatters: '',
      identifiersHeading: '',
      identifiers: [],
      stats: [],
      relationships: [],
      tables: [],
      ddkTables: [],
    } as LiveArchetypeDossier;

    const attached = attachGraphConnectionsToDossier(data, dossier);
    assert.equal(attached.inConnectionGraph, false);
    assert.equal(attached.relationships.length, 0);
  });

  it('H3: joinMemberScorecardRatings does not format raw vote counts or index scores as percentages', () => {
    const ratings = joinMemberScorecardRatings(
      'G000583',
      [{ bioguide_id: 'G000583', scorecard_id: 'sc1', publisher_member_key: 'm1' }],
      [{ scorecard_id: 'sc1', title: 'Test Scorecard', publisher_name_text: 'Pub', year_text: '2024' }],
      [
        { scorecard_id: 'sc1', publisher_member_key: 'm1', metric_id: 'votes_with', value_number: 18 },
        { scorecard_id: 'sc1', publisher_member_key: 'm1', metric_id: 'index_score', value_number: 42 },
        { scorecard_id: 'sc1', publisher_member_key: 'm1', metric_id: 'pct_support', value_number: 85 },
      ]
    );
    const byMetric = ratings.map((r) => r.score);
    assert.ok(byMetric.includes('18'), `Expected raw vote count "18", got ${JSON.stringify(byMetric)}`);
    assert.ok(byMetric.includes('42'), `Expected raw index score "42", got ${JSON.stringify(byMetric)}`);
    assert.ok(byMetric.includes('85%'), `Expected explicit pct metric "85%", got ${JSON.stringify(byMetric)}`);
  });

  it('H4: transformFjcJudgeDossier matches disclosures by exact fjc_id, never wrong same first/last name', () => {
    const spec = getArchetypeSpec('federal-judge')!;
    const johnKKane = {
      nid: '1383046',
      jid_raw: '1223',
      first_name: 'John',
      middle_name_raw: 'Kintzing',
      last_name: 'Kane',
      birth_year_raw: '1795',
    };
    const peopleRows = [
      { person_id: '1698', fjc_id: '1224', name_first: 'John', name_middle: 'L.', name_last: 'Kane', name_suffix: 'jr' },
      { person_id: '1697', fjc_id: '1223', name_first: 'John', name_middle: 'Kintzing', name_last: 'Kane', name_suffix: '' },
    ];
    const discRows = [{ financial_disclosure_id: 'fd-1', year: '2020', person_id: '1698', report_type: 'Annual' }];
    const reimbRows = [{ financial_disclosure_id: 'fd-1', source: 'Seminar', date_raw: '2020-01-01', location: 'DC', purpose: 'Talk' }];
    const dossier = transformFjcJudgeDossier(spec, 'legal', johnKKane, [], [], peopleRows, discRows, reimbRows, []);
    assert.equal(dossier.tables.find((t) => t.id === 'judge-reimbursements'), undefined);

    const browning = {
      nid: '1391951',
      jid_raw: '3023',
      first_name: 'James',
      middle_name_raw: 'O.',
      last_name: 'Browning',
      birth_year_raw: '1956',
    };
    const bPeople = [
      { person_id: '11679', fjc_id: null, name_first: 'James', name_middle: ' L., Jr.', name_last: 'Browning' },
      { person_id: '430', fjc_id: '3023', name_first: 'James', name_middle: 'O.', name_last: 'Browning' },
    ];
    const bDisc = [{ financial_disclosure_id: 'fd-b1', year: '2021', person_id: '430', report_type: 'Annual' }];
    const bReimb = [{ financial_disclosure_id: 'fd-b1', source: 'Conference', date_raw: '2021-05-01', location: 'NM', purpose: 'Panel' }];
    const bDossier = transformFjcJudgeDossier(spec, 'legal', browning, [], [], bPeople, bDisc, bReimb, []);
    assert.equal(bDossier.tables.find((t) => t.id === 'judge-reimbursements')?.rows.length, 1);
  });

  it('H8: selectBestBillSummary picks the Public Law summary, else the latest one, whatever the order of the rows', () => {
    const introduced = { action_date: '2021-09-27', action_desc: 'Introduced in House', summary_html: 'Build Back Better Act' };
    const passed = { action_date: '2022-08-07', action_desc: 'Passed Senate', summary_html: 'Inflation Reduction Act, as passed' };
    const enacted = { action_date: '2022-08-16', action_desc: 'Public Law', summary_html: 'Inflation Reduction Act of 2022' };
    assert.equal(selectBestBillSummary([introduced, enacted, passed]), enacted);
    assert.equal(selectBestBillSummary([enacted, { ...introduced, action_date: '2022-09-01' }]), enacted);
    assert.equal(selectBestBillSummary([introduced, passed]), passed);
    assert.equal(selectBestBillSummary([]), null);
  });

  it('H9: searchAliases no longer claims Roe v. Wade is missing from the indexed data', () => {
    const roeAliases = SEARCH_ALIASES.filter((a) => /^roe\s+vs?\.?\s+wade$/i.test(a.alias));
    assert.ok(roeAliases.length >= 2);
    for (const entry of roeAliases) {
      assert.equal(entry.missingNote, undefined);
    }
  });

  it('H10: transformForeignPrincipalDossier keys by registration_number::principal_name and scopes filings to that principal', () => {
    const spec = getArchetypeSpec('foreign-principal')!;
    const principals = [
      { registration_number: '6492', principal_name: 'TURISMO DE PORTUGAL, I.P.', country: 'PORTUGAL', relationship_status: 'no_termination_reported' },
      { registration_number: '6492', principal_name: 'China National Tourist office NY', country: 'CHINA', relationship_status: 'no_termination_reported' },
    ];
    const registrants = [{ registration_number: '6492', registrant_name: 'Example PR Firm' }];
    const filings = [
      { registration_number: '6492', principal_name: 'TURISMO DE PORTUGAL, I.P.', document_type: 'Supplemental Statement', stamped_date: '2025-01-01' },
      { registration_number: '6492', principal_name: 'China National Tourist office NY', document_type: 'Informational Materials', stamped_date: '2025-02-01' },
    ];
    const dossier = transformForeignPrincipalDossier(
      spec,
      '6492::China National Tourist office NY',
      'legal',
      principals,
      registrants,
      filings
    );
    assert.ok(dossier);
    assert.equal(dossier.title.toLowerCase(), 'china national tourist office ny');
    assert.equal(dossier.tables.find((t) => t.id === 'fara-filings')?.rows.length, 1);

    const countryDossier = transformForeignPrincipalDossier(spec, 'CHINA', 'legal', principals, registrants, filings);
    assert.ok(countryDossier);
    assert.equal(countryDossier.title, 'China');
  });

  it('H13: transformCorporateFamilyEnrichment does not match Southern Environmental Law Center to Southern Co.', () => {
    const res = transformCorporateFamilyEnrichment(
      { name: 'Southern Company' },
      [],
      [],
      [
        { requestor_organization: 'Southern Environmental Law Center', meeting_date: '2025-01-10', title: 'EPA Rule', agency_name: 'EPA', rin: '2060-AA00' },
        { requestor_organization: 'Southern Company', meeting_date: '2025-01-12', title: 'Energy Rule', agency_name: 'DOE', rin: '1904-AA00' },
      ]
    );
    const mtgs = res.tables.find((t) => t.id === 'corp-oira-meetings');
    assert.equal(mtgs?.rows.length, 1);
    assert.equal(mtgs?.rows[0].cells.rule, 'Energy Rule');
  });

  it('B6: oiraStream treats "No" as standard review (not Major rule) and finds the newest reviews by date', async () => {
    const { oiraStream, transformOiraActivityRows } = await import('../activity/streams/oiraStream.ts');
    assert.equal(oiraStream.newestBy, 'received_date');
    const items = transformOiraActivityRows([
      { rin: '0938-AA01', agency_code: 'CMS', agency_name: 'CMS', title: 'Standard Rule', stage: 'Final Rule', received_date: '2026-12-10', economically_significant: 'No' },
      { rin: '0938-AA02', agency_code: 'CMS', agency_name: 'CMS', title: 'Major Rule', stage: 'Final Rule', received_date: '2026-12-11', economically_significant: 'Yes' },
    ], '2026-12-22');
    assert.equal(items.find((i) => i.id === 'oira-0938-AA01')?.outcome, 'Final Rule');
    assert.equal(items.find((i) => i.id === 'oira-0938-AA02')?.outcome, 'Economically significant');
  });

  it('B9: hospitalResearchDossier shows Not reported for null measures and federalRuleDossier scopes meetings to covered years', async () => {
    const { transformHospitalResearchDossier } = await import('./archetypes/hospitalResearchDossier.ts');
    const hospSpec = getArchetypeSpec('hospital-research')!;
    const hosp = transformHospitalResearchDossier(
      hospSpec,
      '072006',
      'legal',
      [{ ccn: '072006', form: '2552-10', cohort_year: '2010' }],
      [
        { ccn: '072006', measure: 'net_patient_revenue', unit: 'USD', value: null, value_raw: null, fiscal_begin: '2010-01-01', fiscal_end: '2010-12-31' },
        { ccn: '072006', measure: 'beds', unit: 'count', value: 120, value_raw: '120', fiscal_begin: '2010-01-01', fiscal_end: '2010-12-31' },
      ]
    );
    assert.equal(hosp?.tables[0].rows[0].cells.value, 'Not reported');
    assert.equal(hosp?.tables[0].rows[1].cells.value, '120');

    const { transformFederalRuleDossier } = await import('./archetypes/federalRuleDossier.ts');
    const ruleSpec = getArchetypeSpec('federal-rule')!;
    const rule = transformFederalRuleDossier(
      ruleSpec,
      '2070-AK07',
      'legal',
      [{ rin: '2070-AK07', agency_name: 'EPA', title: 'Test Rule', stage: 'Final Rule', received_date: '2021-05-01' }],
      [{ rin: '9999-AA00', meeting_date: '2024-06-01' }]
    );
    const mtgStat = rule?.stats.find((s) => s.label === 'Meetings with outside groups');
    assert.equal(mtgStat?.value, 'Not covered');
    assert.match(mtgStat?.scopeNote ?? '', /2024/);
  });

  it('B10: scorecardsExplorer picks highest-priority rating metric over votes/presence and shows Not reported for missing values', async () => {
    const { transformScorecardExplorerRows } = await import('../explorers/datasets/scorecardsExplorer.ts');
    const rows = transformScorecardExplorerRows(
      [
        { scorecard_id: 'afp:1', metric_id: 'possible_score', publisher_member_key: 'm1', value_number: 12, value_text: '12' },
        { scorecard_id: 'afp:1', metric_id: 'presence_score', publisher_member_key: 'm1', value_number: 100, value_text: '100' },
        { scorecard_id: 'afp:1', metric_id: 'score', publisher_member_key: 'm1', value_number: 83, value_text: '83' },
        { scorecard_id: 'cpac:1', metric_id: 'annual:votes', publisher_member_key: 'm2', value_number: 25, value_text: '25' },
        { scorecard_id: 'cpac:1', metric_id: 'annual:rating', publisher_member_key: 'm2', value_number: null, value_text: '' },
      ],
      [
        { scorecard_id: 'afp:1', publisher_member_key: 'm1', bioguide_id: 'P000197' },
        { scorecard_id: 'cpac:1', publisher_member_key: 'm2', bioguide_id: 'S000033' },
      ],
      [
        { scorecard_id: 'afp:1', publisher_name_text: 'AFP', year_text: '2025' },
        { scorecard_id: 'cpac:1', publisher_name_text: 'CPAC', year_text: '2025' },
      ],
      [
        { bioguide_id: 'P000197', name_official_full: 'Nancy Pelosi', current_term_party: 'Democrat', current_term_state: 'CA' },
        { bioguide_id: 'S000033', name_official_full: 'Bernie Sanders', current_term_party: 'Independent', current_term_state: 'VT' },
      ]
    );
    const pelosi = rows.find((r) => r.cells.member.includes('Nancy Pelosi'));
    const sanders = rows.find((r) => r.cells.member.includes('Bernie Sanders'));
    assert.equal(pelosi?.cells.score, '83');
    assert.equal(sanders?.cells.score, 'Not reported');
    assert.equal(sanders?.sortValues, undefined);
  });

  it('B11: budgetExplorer history tab selects latest vintage from cbo_historical_budget', async () => {
    const { transformBudgetHistoryRows } = await import('../explorers/datasets/budgetExplorer.ts');
    const rows = transformBudgetHistoryRows([
      { vintage: '2024-02', date: 'FY2022', variable: 'outlays', value: 5900.4, unit: 'billions_of_dollars' },
      { vintage: '2026-02', date: 'FY2022', variable: 'outlays', value: 6273.261, unit: 'billions_of_dollars' },
      { vintage: '2026-02', date: 'FY2022', variable: 'revenues', value: 4897.339, unit: 'billions_of_dollars' },
      { vintage: '2026-02', date: 'FY2022', variable: 'deficit_total', value: -1375.922, unit: 'billions_of_dollars' },
      { vintage: '2026-02', date: 'FY2022', variable: 'debt_held_by_public', value: 24253.445, unit: 'billions_of_dollars' },
    ]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].cells.outlays, '$6,273.3B');
    assert.equal(rows[0].cells.revenues, '$4,897.3B');
    assert.equal(rows[0].cells.deficit, '-$1,375.9B');
  });
});
