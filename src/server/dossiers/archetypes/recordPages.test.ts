import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import type { EntityArchetypeId } from '../../../types/navigation.ts';
import { readBillSummary, selectBestBillSummary, summarizeSectionChanges, transformBillDiffDossier, buildBillDiffDossier } from './billDiffDossier.ts';
import { transformCorporateFamilyEnrichment } from './corporateFamilyEnricher.ts';
import { transformCourtCaseDossier } from './courtCaseDossier.ts';
import { assembleExecutiveOrderDossier, matchExecutiveOrderByKey } from './executiveOrderDossier.ts';
import { transformFederalRuleDossier } from './federalRuleDossier.ts';
import { buildFederalAwardTotals } from './federalAwardTotals.ts';
import { transformForeignPrincipalDossier } from './foreignPrincipalDossier.ts';
import { transformPartDDrugDossier } from './partDDrugDossier.ts';

const specOf = (id: EntityArchetypeId) => ALL_ARCHETYPES.find((a) => a.id === id)!;

describe('court case pages', () => {
  const scdb = (row: Record<string, unknown>) => ({
    chief: 'Fuller', maj_votes: 9, min_votes: 0, precedent_alteration: 0, issue_area: 8, decision_direction: 2, ...row,
  });
  const cases = [
    scdb({ case_id: '1874-010', term: 1874, docket: '51', case_name: 'HEARNE v. MARINE INSURANCE COMPANY', date_decision: '1874-11-23', us_cite: '87 U.S. 488' }),
    scdb({ case_id: '1890-020', term: 1890, docket: '51', case_name: 'SMITH v. UNITED STATES', date_decision: '1890-12-01' }),
    scdb({ case_id: '1890-021', term: 1890, docket: '90', case_name: 'DOE v. ROE', date_decision: '1891-01-05', precedent_alteration: 1 }),
    scdb({ case_id: '1890-022', term: 1890, docket: '91', case_name: 'BLANK v. FLAG', date_decision: '1891-05-25', precedent_alteration: null, issue_area: null }),
  ];
  const open = (key: string) => transformCourtCaseDossier(specOf('court-case'), key, 'legal', cases);
  const precedent = (key: string) =>
    open(key)?.stats.find((x) => x.label === 'Effect on earlier rulings')?.value;

  it('writes the term in words, not as "OT 1890"', () => {
    const page = open('1890-020');
    assert.equal(page?.identifiers.find((i) => i.label === 'Term')?.value, 'October Term 1890');
    assert.doesNotMatch(JSON.stringify(page), /\bOT \d/);
  });

  it('lists every case under a reused docket number', () => {
    const dossier = open('51');
    assert.equal(dossier?.notFound, undefined);
    assert.deepEqual(
      dossier?.tables[0].rows.map((r) => {
        const dest = r.cellDestinations?.name;
        return dest?.kind === 'archetype' ? dest.key : null;
      }),
      ['1874-010', '1890-020']
    );
  });

  it('opens a case by its ID, its only docket, or its full name, never by part of a name', () => {
    assert.equal(open('1890-020')?.key, '1890-020');
    assert.equal(open('90')?.key, '1890-021');
    assert.equal(open('Hearne v. Marine Insurance Company')?.key, '1874-010');
    assert.equal(open('marine insurance'), null);
  });

  it('never says the Court upheld precedent when no change was recorded', () => {
    assert.equal(precedent('1890-020'), 'No change recorded');
    assert.equal(precedent('1890-021'), 'Altered');
    assert.equal(precedent('1890-022'), 'Not reported');
    assert.doesNotMatch(JSON.stringify(open('1890-020')), /maintained|companion/i);
  });

  it('describes the case itself and lists the nearest other decisions of the term', () => {
    const dossier = open('1890-021');
    assert.equal(dossier?.whyItMatters, '');
    assert.match(dossier?.plainSummary ?? '', /Issue area: Economic activity/);
    const others = dossier?.tables.find((t) => t.id === 'same-term-cases');
    assert.equal(others?.totalMatches, 2);
    assert.equal(others?.rows[0].cells.docket, '51');
  });

  it('surfaces S. Ct. citation and distinguishes Opinion of the Court from concurrences and dissents', () => {
    const votes = {
      rows: [
        { case_id: '2020-001', justice: 111, justice_name: 'JGRoberts', vote: 1, opinion: 2, majority: 2 },
        { case_id: '2020-001', justice: 112, justice_name: 'CThomas', vote: 3, opinion: 2, majority: 2 },
        { case_id: '2020-001', justice: 113, justice_name: 'SSotomayor', vote: 2, opinion: 2, majority: 1 },
      ],
      coverage: { state: 'complete' as const, count: 3 },
    };
    const dossier = transformCourtCaseDossier(
      specOf('court-case'),
      '2020-001',
      'legal',
      [scdb({ case_id: '2020-001', term: 2020, docket: '19-1257', case_name: 'AMERICANS FOR PROSPERITY FOUNDATION v. BONTA', date_decision: '2021-07-01', us_cite: '594 U.S. 595', sct_cite: '141 S. Ct. 2373' })],
      { state: 'complete', count: 1 },
      votes
    );
    assert.equal(dossier?.identifiers.find((i) => i.label === 'S. Ct. citation')?.value, '141 S. Ct. 2373');
    assert.equal(dossier?.identifiers.find((i) => i.label === 'Opinion of the Court')?.value, 'Justice Roberts');
    const voteRows = dossier?.tables.find((t) => t.id === 'justice-votes')?.rows ?? [];
    assert.deepEqual(
      voteRows.map((r) => [r.cells.justice, r.cells.opinion]),
      [
        ['Roberts', 'Opinion of the Court'],
        ['Thomas', 'Concurring opinion'],
        ['Sotomayor', 'Dissenting opinion'],
      ]
    );
  });
});

describe('federal rule pages', () => {
  const review = (rin: string, title: string, received: string, concluded: string | null) => ({
    rin, title, received_date: received, concluded_date: concluded, stage: 'Final Rule',
    review_status: concluded ? 'Concluded' : 'Under Review', agency_name: 'Centers for Medicare & Medicaid Services', economically_significant: 'No',
  });
  const reviews = [
    review('0938-AW27', 'Medicare Advantage technology', '2026-12-10', null),
    review('0938-AV11', 'Medicare physician fees', '2024-05-01', '2024-06-20'),
    review('0938-AU50', 'Medicare drug prices', '2023-11-20', '2024-01-30'),
  ];
  const meeting = (rin: string, date: string, status = 'Completed') => ({ rin, meeting_date: date, meeting_status: status, requestor_organization: 'AARP' });
  const log = [meeting('0910-AI80', '2024-01-02'), meeting('0910-AI80', '2024-12-20'), meeting('0938-AU50', '2024-01-15', 'No Show')];
  const open = (key: string, meetings = log) =>
    transformFederalRuleDossier(specOf('federal-rule'), key, 'legal', reviews, meetings);
  const meetingState = (key: string) =>
    open(key)?.stats.find((x) => x.label === 'Meetings with outside groups')?.coverage;

  it('does not claim zero meetings for a rule reviewed outside the log', () => {
    const coverage = meetingState('0938-AW27');
    assert.equal(coverage?.state, 'not_covered');
    assert.equal(coverage?.state === 'not_covered' ? coverage.coveredRange : '', '2024');
    assert.doesNotMatch(open('0938-AW27')?.plainSummary ?? '', /\b0\b|no (?:stakeholder )?meetings/i);
  });

  it('confirms zero only when a review was open while the log ran', () => {
    assert.equal(meetingState('0938-AV11')?.state, 'confirmed_empty');
    // The only entry is a requester who never came.
    assert.equal(meetingState('0938-AU50')?.state, 'confirmed_empty');
    assert.equal(open('0938-AU50')?.tables.length, 2);
  });

  it('does not take the reviews of a shared number for one rule', () => {
    const none = { rows: [], coverage: { state: 'confirmed_empty' as const } };
    const page = transformFederalRuleDossier(specOf('federal-rule'), '0938-AV11', 'legal', reviews, log, undefined, undefined, { agenda: none, gaoReports: none, isSharedNumber: true });
    assert.equal(page?.title, 'Rule number 0938-AV11, used for many rules');
    assert.match(page?.plainSummary ?? '', /^The Centers for Medicare & Medicaid Services uses this number for many separate rules\./);
    assert.equal(page?.identifiers.some(({ label }) => label === 'Latest stage'), false);
  });

  it('opens by rule number only', () => {
    assert.equal(open('medicare'), null);
    assert.equal(open('0938-av11')?.key, '0938-AV11');
    assert.equal(open('0938-AV11')?.tables[0].rows.length, 1);
  });

  it('links by rule number, not to one edition of the agenda', () => {
    const links = JSON.stringify([open('0938-AW27')?.externalLinks, open('0938-AW27')?.identifiers]);
    assert.match(links, /0938-AW27/);
    assert.doesNotMatch(links, /pubId/);
  });
});

describe('foreign principal pages', () => {
  const principal = (id: string, reg: string, name: string, country: string, status = 'terminated') => ({
    source_record_id: id, registration_number: reg, principal_name: name, country, relationship_status: status, registration_date: '2020-01-01',
  });
  const principals = [
    principal('p1', '6840', 'Huawei Technologies Co., Ltd.', 'CHINA', 'no_termination_reported'),
    principal('p2', '6840', 'NEOM Company', 'SAUDI ARABIA'),
    principal('p3', '100', 'Peru', 'PERU'),
    principal('p4', '101', 'PromPeru', 'PERU'),
    principal('p5', '102', 'PERU', 'SWITZERLAND'),
    principal('p6', '103', 'Ministry of Economic Affairs', 'CHINA'),
    principal('p7', '104', 'Ministry of Economic Affairs', 'TAIWAN'),
  ];
  const registrants = [{ registration_number: '6840', registrant_name: 'Ruder Finn' }];
  const filing = (reg: string, name: string | null, id: string | null = null) => ({
    registration_number: reg, principal_name: name, foreign_principal_observation_id: id, document_type: 'Exhibit AB', stamped_date: '2024-02-01',
  });
  const filings = [
    filing('6840', 'Huawei Technologies Co., Ltd.', 'p1'),
    filing('6840', 'Huawei Technologies Co Ltd', 'p1'),
    filing('6840', 'NEOM Company', 'p2'),
    ...Array.from({ length: 20 }, () => filing('6840', null)),
  ];
  const open = (key: string) =>
    transformForeignPrincipalDossier(specOf('foreign-principal'), key, 'legal', principals, registrants, filings);
  const filingStat = (key: string) => open(key)?.stats.find((x) => x.label === 'DOJ filings');

  it('counts filings that name the client, not everything its agent filed', () => {
    const stat = filingStat('6840::Huawei Technologies Co., Ltd.');
    assert.equal(stat?.value, '2');
    assert.match(stat?.scopeNote ?? '', /20 documents that name no client/);
  });

  it('gathers every U.S. firm of one client on its page and names them', () => {
    const page = transformForeignPrincipalDossier(
      specOf('foreign-principal'), '100::Peru', 'legal',
      [...principals, principal('p8', '105', 'PERU', 'PERU', 'no_termination_reported')],
      [...registrants, { registration_number: '100', registrant_name: 'Old Firm' }, { registration_number: '105', registrant_name: 'New Firm' }],
      []
    );
    assert.match(
      page?.plainSummary ?? '',
      /^New Firm and Old Firm registered with the Justice Department as U\.S\. agents of Peru\.$/i
    );
  });

  it('titles a shared registration number after the firm', () => {
    assert.equal(open('6840')?.title, 'Ruder Finn');
    assert.equal(open('6840')?.key, '6840');
    assert.equal(filingStat('6840')?.value, '23');
  });

  it('lists the clients on the page of a firm, without naming the firm on every row', () => {
    const firm = open('6840');
    const [clients] = firm?.tables ?? [];
    assert.deepEqual(clients.columns.map((c) => c.key), ['principal', 'country', 'registered', 'status']);
    assert.equal(firm?.stats.find((x) => x.label === 'Foreign clients')?.value, '2');
    assert.equal(firm?.stats.some((x) => x.label === 'Registered U.S. agents'), false);
  });

  it('builds a country page only from rows of that country', () => {
    const peru = open('Peru');
    assert.equal(peru?.title, 'Peru');
    assert.equal(peru?.stats[0].value, '2');
    assert.doesNotMatch(JSON.stringify(peru?.tables), /102::/);
  });

  it('asks which one when two countries have a client of the same name', () => {
    assert.equal(open('Ministry of Economic Affairs')?.tables[0].rows.length, 2);
  });

  it('shows plain status words', () => {
    const words = open('6840')?.tables[0].rows.map((r) => r.cells.status);
    assert.deepEqual(words, ['No termination reported', 'Terminated']);
  });
});

describe('company records', () => {
  const meeting = (org: string) => ({ requestor_organization: org, meeting_date: '2024-03-01', title: 'Rule', rin: '2060-AA00' });
  const meetingsFor = (name: string, orgs: string[]) =>
    transformCorporateFamilyEnrichment({ name }, [], [], orgs.map(meeting)).tables[0]?.rows.map((r) => r.cells.org) ?? [];

  it('says that a company that lobbies has no meeting, and which days the log covers', () => {
    const statsOf = (lobbies: boolean, orgs = ['Other Inc']) =>
      transformCorporateFamilyEnrichment({ name: 'Pfizer Inc.' }, [], [], orgs.map(meeting), undefined, undefined, undefined, lobbies).stats;
    assert.deepEqual(statsOf(true).map(({ value, scopeNote }) => [value, scopeNote]), [['None found', 'The log covers Mar 1, 2024']]);
    assert.deepEqual(statsOf(false), []);
    assert.deepEqual(statsOf(true, ['Pfizer Inc']), []);
    assert.deepEqual(statsOf(true, []), []);
  });

  it('accepts a different spelling of the legal form and nothing looser', () => {
    assert.deepEqual(
      meetingsFor('SOUTHERN CO', ['Southern Environmental Law Center', 'Southern Company', 'Southern', 'The Southern Company']),
      ['Southern Company', 'The Southern Company']
    );
    assert.deepEqual(meetingsFor('Cohen & Co', ['Congressman Steve Cohen', 'Cohen', 'Cohen and Company']), ['Cohen and Company']);
    assert.deepEqual(meetingsFor('Lindsay Corp', ['Lindsay Blanchard', 'Lindsay']), []);
    assert.deepEqual(meetingsFor('People Inc', ['American Association of People with Disabilities']), []);
    assert.deepEqual(meetingsFor('Premier Holdings, LLC', ['Premier Inc.']), []);
    assert.deepEqual(meetingsFor('INVARIANT CORPORATION', ['Invariant']), []);
  });

  const award = (uei: string, name: string, amount: number) => ({
    recipient_uei: uei, recipient_name: name, awarding_agency_code: '513', federal_action_obligation: amount, action_date: '2025-09-26',
    raw_cells_json: JSON.stringify({ awarding_agency_name: 'Denali Commission', transaction_description: 'DENTAL EXPANSION PROJECT', usaspending_permalink: 'https://www.usaspending.gov/award/ASST_NON_01988_513/' }),
  });
  const awards = [award('YLNGDQKYAT95', 'BETHEL FAMILY CLINIC', 800000), award('ZZZZZZZZZZZ1', 'BETHEL FAMILY CLINIC', 5000000)];

  it('finds awards by federal registration number, never by name', () => {
    const own = transformCorporateFamilyEnrichment({ name: 'Bethel Family Clinic', uei: 'YLNGDQKYAT95' }, [], awards, []);
    assert.deepEqual(own.tables[0].rows.map((r) => r.cells.amount), ['$800K']);
    assert.deepEqual(transformCorporateFamilyEnrichment({ name: 'Bethel Family Clinic' }, [], awards, []).tables, []);
  });

  it('gives no award total and says how small the extract is', () => {
    const { stats, tables } = transformCorporateFamilyEnrichment({ name: 'x', uei: 'YLNGDQKYAT95' }, [], awards, []);
    assert.deepEqual(stats, []);
    assert.match(tables[0].scopeNote ?? '', /2 USAspending transactions from 1 agency/);
    assert.deepEqual(tables[0].rows[0].cells.agency, 'Denali Commission');
    assert.doesNotMatch(JSON.stringify(tables[0].rows[0].cells), /513|ASST_/);
  });
});

// Real rows of USAspending's recipient list, trailing 12 months, catalog of Dec 22, 2026.
describe('federal award totals of a company', () => {
  const total = (uei: string, recipient_level: string, total_award_amount: number, hash = 'b97d19b0-833c-8d8f-3a2c-157d04ea55ef') => ({
    uei, recipient_level, total_award_amount, recipient_id: `${hash}-${recipient_level}`,
  });
  const rows = [
    total('ZFN2JJXBLZT3', 'P', 50595762148.03),
    total('NU2UC8MX6NK1', 'P', 22315345736.49),
    total('NU2UC8MX6NK1', 'C', 194529),
    total('F863WQVMZSK7', 'R', 74727537312.94),
    total('F863WQVMZSK7', 'C', 782022.47),
    total('F863WQVMZSK7', 'P', 782022.47),
    total('E7BEKJ4V9528', 'C', 23164331560.83),
    total('E7BEKJ4V9528', 'P', 6983839132.63),
  ];
  const read = { rows, coverage: { state: 'complete' as const, count: rows.length }, catalogDate: 'Dec 22, 2026' };
  const statsOf = (uei: string) =>
    buildFederalAwardTotals(uei, read).stats.map((x) => [x.label, x.value]);

  it('shows the total of the exact registration number and says what it covers', () => {
    const lockheed = buildFederalAwardTotals('zfn2jjxblzt3', read);
    assert.deepEqual(lockheed.stats.map((x) => x.numericValue), [50595762148.03]);
    assert.equal(lockheed.stats[0].value, '$50.60B');
    assert.match(lockheed.stats[0].scopeNote ?? '', /^Trailing 12 months, catalog of Dec 22, 2026$/);
    assert.match(lockheed.stats[0].plainNote, /grants, loans/);
    assert.match(lockheed.tables[0].rows[0].cellHrefs?.level.url ?? '', /recipient\/b97d19b0-.*-P\/latest$/);
  });

  it('never adds a parent total to the child total inside it', () => {
    assert.deepEqual(statsOf('NU2UC8MX6NK1'), [
      ['Federal awards, subsidiaries included', '$22.32B'],
      ['Federal awards, this organization', '$195K'],
    ]);
    // 74,727,537,312.94 without a parent plus 782,022.47 once, not twice.
    const [only, ...rest] = buildFederalAwardTotals('F863WQVMZSK7', read).stats;
    assert.equal(only.numericValue, 74728319335.41);
    assert.equal(rest.length, 0);
  });

  it('does not call a smaller figure "subsidiaries included"', () => {
    // Most Electric Boat awards are recorded under its own parent company.
    assert.deepEqual(statsOf('E7BEKJ4V9528'), [['Federal awards, this organization', '$23.16B']]);
    assert.equal(buildFederalAwardTotals('E7BEKJ4V9528', read).tables[0].rows.length, 2);
  });

  it('says "Not reported", never $0, when the number is not in the list', () => {
    const missing = buildFederalAwardTotals('ZZZZZZZZZZZ1', read);
    assert.deepEqual(missing.stats.map((x) => [x.value, x.numericValue]), [['Not reported', undefined]]);
    assert.deepEqual(missing.tables, []);
    const failed = buildFederalAwardTotals('ZFN2JJXBLZT3', { rows: [], coverage: { state: 'failed', reason: 'down' } });
    assert.equal(failed.stats[0].value, 'Couldn’t load');
  });
});

describe('Medicare drug pages', () => {
  const row = (year: string, brand: string, generic: string, spend: number, maker = 'Overall') => ({
    benefit_year: year, brand_name: brand, generic_name: generic, manufacturer_name: maker,
    aggregation_level: maker === 'Overall' ? 'all_manufacturers' : 'manufacturer', total_spending_usd: spend,
  });
  const rows = [
    row('2020', 'Humira', 'Adalimumab', 3_000_000_000),
    row('2024', 'Humira', 'Adalimumab', 900_000_000),
    row('2024', 'Humira', 'Adalimumab', 900_000_000, 'AbbVie'),
    row('2024', 'Hadlima', 'Adalimumab', 100_000_000),
  ];
  const open = (key: string) => transformPartDDrugDossier(specOf('atlas-concept'), key, 'legal', rows);

  it('shows the newest year, not the year with the highest spending', () => {
    const [spending, year] = open('humira')?.stats ?? [];
    assert.equal(spending.numericValue, 900_000_000);
    assert.equal(spending.value, '$900M');
    assert.equal(year.value, '2024');
  });

  it('adds up every brand of a generic drug instead of opening one of them', () => {
    const generic = open('Adalimumab');
    assert.equal(generic?.title, 'Adalimumab');
    assert.equal(generic?.stats[0].numericValue, 1_000_000_000);
    assert.equal(generic?.tables[0].rows.length, 2);
  });
});

describe('bill pages', () => {
  it('picks the enacted summary, then the newest one, whatever the row order', () => {
    // Order as published for H.R. 5376 (117th Congress).
    const rows = [
      { action_date: '2022-08-12', action_desc: 'House agreed to Senate amendment' },
      { action_date: '2022-08-16', action_desc: 'Public Law' },
      { action_date: '2022-08-07', action_desc: 'Passed Senate' },
      { action_date: '2021-11-19', action_desc: 'Passed House' },
      { action_date: '2021-09-27', action_desc: 'Introduced in House' },
    ];
    assert.equal(selectBestBillSummary(rows)?.action_desc, 'Public Law');
    assert.equal(selectBestBillSummary(rows.filter((r) => r.action_desc !== 'Public Law'))?.action_date, '2022-08-12');
    assert.equal(selectBestBillSummary([]), null);
  });

  it('never opens a bill from words in its title', async () => {
    assert.equal(await buildBillDiffDossier(specOf('bill-diff'), 'energy security', 'legal'), null);
  });

  const step = (from: string, to: string, added: number, modified: number, removed: number) => ({
    bill_id: '119-hr-1', from_version_code: from, to_version_code: to, added_count: added, modified_count: modified, removed_count: removed,
  });

  it('says that step-by-step edits are added up', () => {
    // Real counts for H.R. 1 (119th Congress).
    const steps = [
      step('placed-on-calendar-senate', 'engrossed-amendment-senate', 571, 11, 765),
      step('engrossed-in-house', 'placed-on-calendar-senate', 0, 82, 0),
      step('reported-in-house', 'engrossed-in-house', 50, 148, 136),
      step('engrossed-amendment-senate', 'enrolled-bill', 3, 72, 0),
    ];
    const summed = summarizeSectionChanges(steps);
    assert.equal(summed.count, 1838);
    assert.notEqual(summed.label, 'Changed sections');
    assert.match(summed.note, /counts twice/);

    const direct = summarizeSectionChanges([...steps, step('reported-in-house', 'enrolled-bill', 400, 90, 10)]);
    assert.deepEqual([direct.label, direct.count], ['Changed sections', 500]);
  });

  it('says where the count of edits stops when a later text was not compared', () => {
    const early = [{ ...step('introduced-in-house', 'engrossed-in-house', 0, 1, 0), from_version_date: '2009-09-17', to_version_date: '2009-10-08' }];
    const cut = summarizeSectionChanges(early, '2009-12-24');
    assert.equal(cut.label, 'Changed sections through Oct 8, 2009');
    assert.match(cut.note, /Later texts of the bill were not compared/);
    const toFinal = [{ ...early[0], to_version_code: 'enrolled-bill', to_version_date: null }];
    assert.equal(summarizeSectionChanges(toFinal, '2009-12-24').label, 'Changed sections');
    assert.equal(summarizeSectionChanges(early, '2009-10-08').label, 'Changed sections');
  });

  it('writes one full stop, the right ordinal, and only sections that changed', () => {
    const dossier = transformBillDiffDossier(
      specOf('bill-diff'), 'legal', '103-hr-1',
      { bill_id: '103-hr-1', congress: 103, bill_type: 'hr', bill_number: '1', title: 'Family and Medical Leave Act', latest_action_text: 'Became Public Law No: 103-3.', latest_action_date: '1993-02-05', cosponsor_count: null },
      [], [], [], [], [],
      [{ bill_id: '103-hr-1', op: 'unchanged', seq: 1 }, { bill_id: '103-hr-1', op: 'added', seq: 2, heading: 'Leave' }]
    );
    assert.match(dossier.plainSummary, /103-3\.$/);
    assert.doesNotMatch(dossier.plainSummary, /\.\.$/);
    assert.equal(dossier.externalLinks?.[0].url, 'https://www.congress.gov/bill/103rd-congress/house-bill/1');
    assert.equal(dossier.tables.find((t) => t.id === 'bill-section-changes')?.totalMatches, 1);
    assert.equal(dossier.stats.find((x) => x.label === 'Cosponsors')?.value, 'Not reported');
  });

  it('keeps every changed section, because the table can only filter the rows it has', () => {
    const items = Array.from({ length: 2435 }, (_, seq) => ({
      bill_id: '119-hr-1', op: 'modified', seq, heading: seq === 2000 ? 'No tax on tips' : `Heading ${seq}`,
    }));
    const dossier = transformBillDiffDossier(
      specOf('bill-diff'), 'legal', '119-hr-1', undefined, [], [], [], [], [], items
    );
    const table = dossier.tables.find((t) => t.id === 'bill-section-changes');
    assert.equal(table?.rows.findIndex((row) => row.cells.heading.includes('tips')), 2000);
    assert.equal(table?.rows.length, 2435);
    assert.equal(table?.totalMatches, 2435);
    assert.equal(table?.scopeNote, undefined, 'nothing says that some rows are left out');
  });
});

describe('executive order pages', () => {
  const order = (eoNumber: string, documentNumber: string, title: string, president: string, bodyText = '') => ({
    eoNumber, documentNumber, title, president, bodyText, signingDate: '2009-12-29', publicationDate: '2010-01-05', rawMetadataJson: '', htmlUrl: `https://www.federalregister.gov/d/${documentNumber}`,
  });

  it('leaves the president out when the source names none', () => {
    const matched = order('', '95-23442', 'Continuation of Emergency With Respect to UNITA', 'White House');
    const dossier = assembleExecutiveOrderDossier(specOf('executive-order'), 'executive-order', '95-23442', 'legal', matched, []);
    assert.doesNotMatch(JSON.stringify([dossier.subtitle, dossier.plainSummary, dossier.identifiers]), /President|White House/);
    assert.match(dossier.subtitle, /^Signed 2009-12-29/);
  });

  it('opens the order rather than a correction notice, and no order for a repeated title', () => {
    const orders = [
      order('13526', 'C1-2009-31418', 'Correction', 'Barack Obama', 'In the third column'),
      order('13526', 'E9-31418', 'Classified National Security Information', 'Barack Obama', 'Section 1. '.repeat(50)),
      order('13525', 'E9-31417', 'Adjustments of Certain Rates of Pay', 'Barack Obama'),
      order('13483', 'E8-30000', 'Adjustments of Certain Rates of Pay', 'George W. Bush'),
    ];
    assert.equal(matchExecutiveOrderByKey(orders, 'EO 13526').matched?.documentNumber, 'E9-31418');
    assert.equal(matchExecutiveOrderByKey(orders, 'Adjustments of Certain Rates of Pay').matched, undefined);
  });

  it('opens the order by the number of its correction, and lists that correction', () => {
    const corrected = {
      ...order('14400', '2026-03100', 'Securing the Grid', 'Donald J. Trump'),
      corrections: [{ documentNumber: 'R1-2026-03829', publicationDate: '2026-03-04', htmlUrl: 'https://www.federalregister.gov/d/R1-2026-03829' }],
    };
    assert.equal(matchExecutiveOrderByKey([corrected], 'R1-2026-03829').matched, corrected);
    const page = assembleExecutiveOrderDossier(specOf('executive-order'), 'executive-order', '14400', 'legal', corrected, []);
    assert.equal(page.identifiers.find((i) => i.label === 'Corrected')?.value, '2026-03-04');
    assert.ok(page.externalLinks?.some((l) => l.url.endsWith('/R1-2026-03829')));
  });
});

it('a bill summary starts with what the bill does', () => {
  const says = 'This bill lowers the cost of housing.';
  assert.equal(readBillSummary(`<p><strong>Housing Act</strong></p><p>${says}</p>`), says);
  assert.equal(readBillSummary(`<p><b>Housing Act</b></p><p>The following analysis is based on draft bill text posted by the committee. ${says}</p>`), says);
  assert.equal(readBillSummary('<p><strong>Only a title</strong></p>'), 'Only a title');
});
