import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import type { RefspecPopularActRow } from '../../graph/graphTypes.ts';
import { latestCopyPerHearing } from '../../../utils/hearingCopies.ts';
import { findHearingCandidates, transformHearingVideoDossier } from './hearingVideoDossier.ts';
import { parseHospitalIdentity, transformHospitalResearchDossier } from './hospitalResearchDossier.ts';
import { find527Candidates, transformNonprofit527Dossier } from './nonprofit527Dossier.ts';
import { transformPacCommitteeEnrichment } from './pacCommitteeDossier.ts';
import { transformPlaceDistrictDossier } from './placeDistrictDossier.ts';
import { assemblePopularActDossier, describeOpening } from './popularActDossier.ts';

const spec = (id: string) => {
  const found = ALL_ARCHETYPES.find((a) => a.id === id);
  assert.ok(found);
  return found;
};

describe('places', () => {
  const acs = (district: string, measure: string, estimate: number) => ({
    dataset: 'acs/acs5', vintage: 2024, name: `Congressional District ${Number(district)} (119th Congress), New Jersey`,
    congressional_district: district, district_geoid: `34${district}`, measure,
    unit: measure === 'population' ? 'persons' : 'USD; inflation-adjusted to vintage', estimate, margin_of_error: 555,
  });
  const census = [acs('05', 'population', 778374), acs('05', 'median_household_income', 132937), acs('06', 'population', 780000)];
  const vote = (over: Record<string, unknown>) => ({
    state: 'NJ', district: '05', office: 'house', source_cycle: 2022, seat_term: 'full', stage: 'general', round: 'reported',
    vote_basis: 'ballot_line', row_kind: 'candidate', candidate_id: 'H6NJ05171', candidate_name: 'Gottheimer, Josh', party: 'D',
    votes_status: 'exact', votes: 145559, votes_raw: '145559', percentage_raw: '0.54733157105093944', general_winner_raw: 'W', primary_winner_raw: 'W', ...over,
  });
  const votes = [
    vote({ stage: 'primary', votes: 31142, percentage_raw: '1' }),
    vote({}),
    vote({ stage: 'general_runoff', votes: null, votes_raw: null, votes_status: 'missing', percentage_raw: null }),
    vote({ round: 'rcv_2', vote_basis: 'ranked_choice_round', votes: 5 }),
    vote({ candidate_id: 'H0NJ05174', candidate_name: 'Pallota, Frank T.', party: 'R', votes: 117873, percentage_raw: '0.44322655606652556', general_winner_raw: null }),
  ];
  const lease = (over: Record<string, unknown>) => ({
    state: 'NJ', congressional_district: '3405', location_code: 'NJ1', city: 'HACKENSACK', asset_name: 'COURT PLAZA', rentable_square_feet_raw: '1000',
    lease_effective_date: '2019-01-01', lease_expiration_date: '2030-01-01', snapshot_date: '2026-11-06', ...over,
  });
  const leases = [lease({}), lease({ lease_expiration_date: '2026-01-31' }), lease({ congressional_district: '3406' })];
  const build = (key: string) =>
    transformPlaceDistrictDossier(spec('place-district'), key, 'legal', census, votes, leases, undefined, undefined, '2026-12-22');

  it('counts only leases in this district that are still running', () => {
    const d = build('NJ-05');
    assert.equal(d?.stats.find((s) => s.label === 'GSA federal leases')?.value, '1');
    assert.equal(d?.stats.find((s) => s.label === 'GSA federal leases')?.unit, 'in 1 building');
  });

  it('shows real results once, in words, with the share as a percent', () => {
    const d = build('NJ-05');
    const general = d?.tables.find((t) => t.id === 'district-elections');
    assert.deepEqual(
      general?.rows.map((r) => [r.cells.candidate, r.cells.votes, r.cells.pct, r.cells.result]),
      [['Josh Gottheimer', '145,559', '54.7%', 'Won'], ['Frank T. Pallota', '117,873', '44.3%', 'Did not win']]
    );
    const primary = d?.tables.find((t) => t.id === 'district-primary-elections');
    assert.deepEqual(primary?.rows.map((r) => [r.cells.votes, r.cells.result, r.cells.stage]), [['31,142', 'Advanced', 'Primary']]);
  });

  it('uses the combined count once for a candidate on two party lines', () => {
    const ny = { state: 'NY', district: '14', candidate_id: 'H8NY15148', candidate_name: 'Ocasio-Cortez, Alexandria' };
    const rows = [
      vote({ ...ny, party: 'D', votes: 74050 }),
      vote({ ...ny, party: 'WF', votes: 8403 }),
      vote({ ...ny, party: 'D', round: 'combined_party', vote_basis: 'combined_party_witness', votes: 82453, percentage_raw: '0.705' }),
      vote({ ...ny, party: 'Combined Parties:', round: 'combined_party', vote_basis: 'combined_party_witness', votes: 82453, percentage_raw: '0.705' }),
    ];
    const d = transformPlaceDistrictDossier(spec('place-district'), 'NY-14', 'legal', [], rows, []);
    const table = d?.tables.find((t) => t.id === 'district-elections');
    assert.deepEqual(table?.rows.map((r) => [r.cells.votes, r.cells.party]), [['82,453', 'Democratic, Working Families']]);
  });

  it('does not say a candidate lost when the source marks no winner', () => {
    const president = { office: 'president', district: 'P', source_cycle: 2024, candidate_id: null, party: null, percentage_raw: null, general_winner_raw: null };
    const rows = [vote({ ...president, candidate_name: 'HARRIS', votes: 2220713 }), vote({ ...president, candidate_name: 'TRUMP', votes: 1968215 })];
    const d = transformPlaceDistrictDossier(spec('place-district'), 'NJ', 'legal', [], rows, []);
    assert.deepEqual(d?.tables[0].rows.map((r) => r.cells.result), ['Winner not marked', 'Winner not marked']);
  });

  it('lists a building once however many leases it has, and never adds its size per lease', () => {
    const d = transformPlaceDistrictDossier(
      spec('place-district'), 'NJ-05', 'legal', [], [],
      [lease({}), lease({ lease_expiration_date: '2034-04-04' })], undefined, undefined, '2026-12-22'
    );
    const table = d?.tables.find((t) => t.id === 'district-leases');
    assert.deepEqual(table?.rows.map((r) => [r.cells.size, r.cells.leases, r.cells.ends]), [['1,000', '2', '2034-04-04']]);
  });

  it('names a state page after the state and gives each district its own census row', () => {
    const d = build('NJ');
    assert.equal(d?.title, 'New Jersey');
    assert.equal(d?.identifiers.some((i) => i.label === 'District GEOID'), false);
    const table = d?.tables.find((t) => t.id === 'district-demographics');
    assert.deepEqual(table?.rows.map((r) => [r.cells.district, r.cells.population]), [['NJ-05', '778,374'], ['NJ-06', '780,000']]);
    assert.equal(table?.rows[1].cells.median_household_income, 'Not reported');
    assert.equal(d?.stats.find((s) => s.label === 'Population')?.numericValue, 1558374);
  });

  it('opens nothing for a key that is not a place', () => {
    assert.equal(build('district'), null);
    assert.equal(build('3405')?.key, 'NJ-05');
  });
});

describe('political money', () => {
  it('never adds in another committee that has the same name', () => {
    const profiles = [
      { entity_id: 'C00836973', entity_name: 'CASEY FOR CONGRESS', source_cycle: 2026, receipts: '3.670000000', cash_on_hand: null },
      { entity_id: 'C00952663', entity_name: 'CASEY FOR CONGRESS', source_cycle: 2026, receipts: '7789228.860000000' },
    ];
    const byId = transformPacCommitteeEnrichment({ name: 'Casey for Congress', fecCommitteeId: 'C00836973' }, [], profiles);
    assert.equal(byId.stats[0].numericValue, 3.67);
    assert.equal(byId.tables[0].rows[0].cells.coh, 'Not reported');
    assert.equal(byId.tables[0].rows[0].cells.disbursements, 'Not reported');
    const byName = transformPacCommitteeEnrichment({ name: 'Casey for Congress' }, [], profiles);
    assert.deepEqual(byName.tables, []);
  });

  it('says outside spending covers only the candidates the source follows', () => {
    const spend = [
      { spender_id: 'C00571703', spender_name: 'SENATE LEADERSHIP FUND', candidate_id: 'S6OH00163', candidate_name: 'BROWN, SHERROD', support_oppose: 'O', total: '63683899.22', source_cycle: 2024 },
      { spender_id: 'C00000001', spender_name: 'OTHER', candidate_id: 'P80001571', candidate_name: 'TRUMP', support_oppose: 'S', total: '1', source_cycle: 2024 },
    ];
    const d = transformPacCommitteeEnrichment({ name: 'Senate Leadership Fund', fecCommitteeId: 'C00571703' }, spend, []);
    assert.equal(d.stats[0].value, '$63.68M');
    assert.match(d.stats[0].scopeNote ?? '', /only spending on the 2 federal candidates/);
  });

  const org = { ein: '113655877', organization_name: 'Republican Governors Association', established_date: '2002-10-04' };
  const report = (over: Record<string, unknown>) => ({
    ein: '113655877', form_id_number: '1', period_begin_date: '2010-01-01', period_end_date: '2010-03-31', amended_report_indicator: '0',
    insert_datetime_raw: '2010-04-15 10:00:00', total_sched_a: 9_000_000, total_sched_b: 4_000_000, ...over,
  });

  it('replaces an amended 527 report and hides itemized tables with no rows', () => {
    const partial = { state: 'partial_sample' as const, loadedRows: 18000, sourceTotalRows: 9995001, matchedInSample: 0, reason: 'bounded tail slice' };
    const d = transformNonprofit527Dossier(
      spec('nonprofit-527'), 'legal', org,
      [report({}), report({ form_id_number: '2', amended_report_indicator: '1', insert_datetime_raw: '2010-06-01 10:00:00', total_sched_a: 9_500_000 })],
      [], [], partial, partial
    );
    const receipts = d.stats.find((s) => s.label === 'Reported receipts');
    assert.equal(receipts?.numericValue, 9_500_000);
    assert.equal(receipts?.coverage, undefined);
    assert.deepEqual(d.tables.map((t) => t.id), ['irs527-reports']);
  });

  it('describes a file slice as file order, not as the most recent rows', () => {
    const partial = { state: 'partial_sample' as const, loadedRows: 18000, sourceTotalRows: 9995001, matchedInSample: 0, reason: 'bounded tail slice' };
    const d = transformNonprofit527Dossier(
      spec('nonprofit-527'), 'legal', org, [report({})],
      [{ ein: '113655877', contributor_name: 'ACME', contribution_amount: 5000, contribution_date: '2010-02-01' }], [], partial, partial
    );
    const note = d.tables.find((t) => t.id === 'irs527-contributions')?.scopeNote ?? '';
    assert.match(note, /last 18,000 of 9,995,001 rows in the IRS file, which is not in date order/);
    assert.doesNotMatch(note, /most recent/);
  });

  it('lists every 527 group with a shared name, once each', () => {
    const notices = [
      { ein: '111111111', organization_name: 'Patriot PAC', insert_datetime_raw: '2004-01-01' },
      { ein: '111111111', organization_name: 'Patriot PAC', insert_datetime_raw: '2006-01-01' },
      { ein: '222222222', organization_name: 'PATRIOT PAC', insert_datetime_raw: '2010-01-01' },
    ];
    assert.equal(find527Candidates(notices, 'patriot pac').matches.length, 2);
    assert.equal(find527Candidates(notices, '11-1111111').matches.length, 1);
  });
});

describe('hospitals', () => {
  const report = { report_id: '235', ccn: '492007', form: 'CMS-2552-10', cohort_year: 2010, fiscal_begin: '2010-06-01', fiscal_end: '2011-05-31' };
  const measure = (name: string, unit: string, value: number | null) => ({ report_id: '235', ccn: '492007', measure: name, unit, value, fiscal_begin: '2010-06-01', fiscal_end: '2011-05-31' });
  const cell = (line: string, column: string, value_raw: string) => ({ worksheet: 'S200001', line, column, value_raw });

  it('is titled with the hospital’s own name and leads with beds, revenue and costs', () => {
    const identity = parseHospitalIdentity([
      cell('00200', '00100', 'NORFOLK'), cell('00200', '00200', 'VA'), cell('00300', '00100', 'HOSPITAL FOR EXTENDED RECOVERY'),
    ]);
    const d = transformHospitalResearchDossier(
      spec('hospital-research'), '492007', 'legal', [report],
      [measure('hospital_beds', 'beds', 35), measure('net_patient_revenue', 'USD', null), measure('total_costs', 'USD', 10906280), measure('total_charges', 'USD', 28099723)],
      undefined, identity
    );
    assert.equal(d?.title, 'Hospital for Extended Recovery');
    assert.match(d?.plainSummary ?? '', /in Norfolk, VA reported 35 beds and \$10\.91M in costs/);
    assert.match(d?.plainSummary ?? '', /For every \$100 it billed before discounts, care cost it about \$39/);
    assert.equal(d?.stats.find((s) => s.label === 'Net patient revenue')?.value, 'Not reported');
  });

  it('takes the year and form from the report and never assumes them', () => {
    const later = transformHospitalResearchDossier(spec('hospital-research'), '492007', 'legal', [{ ...report, cohort_year: 2015, form: null }], []);
    assert.equal(later?.identifiers.find((i) => i.label === 'Report year')?.value, '2015');
    assert.equal(later?.identifiers.find((i) => i.label === 'Cost report form')?.value, 'Not reported');
    assert.match(later?.tables[0].scopeNote ?? '', /began in 2015/);
    const unknown = transformHospitalResearchDossier(spec('hospital-research'), '492007', 'legal', [{ ...report, cohort_year: null }], []);
    assert.equal(unknown?.identifiers.find((i) => i.label === 'Report year')?.value, 'Not reported');
  });
});

describe('hearings', () => {
  const hearing = { package_id: 'CHRG-103shrg1', congress: '103', chamber: 'senate', title: 'CONFIRMATION HEARING ON FEDERAL APPOINTMENTS', held_date: '1994-05-01', detail_source_url: 'https://api.congress.gov/v3/hearing/103/senate/1?format=json' };

  it('hides the transcript table and length when there is no text', () => {
    const d = transformHearingVideoDossier(spec('hearing-video'), 'CHRG-103shrg1', 'legal', [hearing]);
    assert.deepEqual(d?.tables, []);
    assert.equal(d?.stats.some((s) => s.label === 'Transcript length'), false);
    assert.match(d?.subtitle ?? '', /103rd Congress/);
    assert.equal(d?.externalLinks?.[0].url, 'https://www.govinfo.gov/app/details/CHRG-103shrg1');
  });

  it('counts one hearing once, using its latest revision', () => {
    const rows = [
      { ...hearing, last_modified: '2026-12-15T06:39:34Z', jacket_number: 'old' },
      { ...hearing, last_modified: '2026-12-17T20:37:06Z', jacket_number: 'new' },
    ];
    assert.deepEqual(latestCopyPerHearing(rows).map((r) => r.jacket_number), ['new']);
  });

  it('lists hearings that share a title', () => {
    const { matches, exact } = findHearingCandidates([hearing, { ...hearing, package_id: 'CHRG-104shrg2' }], hearing.title);
    assert.equal(exact, true);
    assert.equal(matches.length, 2);
  });
});

describe('laws and U.S. Code sections', () => {
  const act = (name: string, usc_title: string, usc_section: string, table3_key = ''): RefspecPopularActRow => ({
    name, name_key: name.toLowerCase(), table3_key, usc_title, usc_section, release_point: '119-102', statutes_at_large_volume: '', statutes_at_large_page: '',
  });
  const acts = [
    act('Capital Markets Efficiency Act of 1996', '15', '78a'),
    act('Foreign Corrupt Practices Act of 1977', '15', '78a'),
    act('Securities Investor Protection Act of 1970', '15', '78aaa'),
    act('Sports Agent Responsibility and Trust Act', '15', '7801'),
    act('Clean Water Act of 1977', '33', '1251', '95-217'),
  ];
  const build = (id: 'popular-act' | 'usc-section', key: string) => assemblePopularActDossier(spec(id), id, key, 'legal', acts);

  it('counts only laws at the exact section and does not name one law as the section', () => {
    const d = build('usc-section', '15 U.S.C. § 78a');
    assert.equal(d.title, '15 U.S.C. § 78a');
    assert.equal(d.stats[0].value, '2');
    assert.match(d.plainSummary, /^The official index places 2 named laws at 15 U\.S\.C\. § 78a: Capital Markets/);
    assert.equal(build('usc-section', '15 U.S.C. 78').notFound, true);
    assert.equal(build('usc-section', '15 USC 7801').tables[0].rows.length, 1);
  });

  it('turns part of a name into choices, never into one law', () => {
    const d = build('popular-act', 'act');
    assert.equal(d.tables[0].id, 'same-name-choices');
    assert.equal(d.tables[0].rows.length, 5);
    assert.deepEqual(d.stats, []);
  });

  it('takes the name and the citation from the same law', () => {
    const d = build('popular-act', '95-217');
    assert.equal(d.title, 'Clean Water Act of 1977');
    assert.equal(d.identifiers.find((i) => i.label === 'Primary U.S. Code')?.value, '33 U.S.C. § 1251');
  });

  it('leads from one law to the others in the same public law, and says nothing when it stands alone', () => {
    const housing = [act('Helping Families Save Their Homes Act of 2009', '12', '5201', '111-22'), act('HEARTH Act', '42', '11301', '111-22')];
    const d = assemblePopularActDossier(spec('popular-act'), 'popular-act', 'HEARTH Act', 'legal', [...acts, ...housing]);
    const table = d.tables.find((t) => t.id === 'laws-passed-together');
    assert.equal(table?.title, 'Other named laws in Public Law 111-22');
    assert.deepEqual(table?.rows.map((r) => r.cellDestinations?.act), [
      { kind: 'archetype', archetype: 'popular-act', key: 'Helping Families Save Their Homes Act of 2009' },
    ]);
    assert.equal(build('popular-act', 'Clean Water Act of 1977').tables.length, 1);
    assert.equal(build('popular-act', 'Sports Agent Responsibility and Trust Act').tables.length, 1);
  });

  it('opens with the words of the law', () => {
    const text = '(a) Restoration of waters\nThe objective of this chapter is to restore the Nation’s waters.';
    const passage = describeOpening('33 U.S.C. § 1251', { heading: 'Congressional declaration of goals', text });
    assert.equal(passage?.title, 'How the law begins: Congressional declaration of goals');
    assert.equal(passage?.paragraphs.length, 2);
    assert.match(passage?.credit ?? '', /33 U\.S\.C\. § 1251/);
    assert.equal(describeOpening('33 U.S.C. § 1251', { heading: 'Omitted', text: '' }), undefined);
  });

  it('keeps index bookkeeping out of the reader’s table', () => {
    const table = build('popular-act', 'Clean Water Act of 1977').tables[0];
    assert.deepEqual(table.columns.map((c) => c.label), ['Law', 'U.S. Code', 'Enacted as', 'Statutes at Large']);
    assert.equal(table.rows[0].cells.law, 'Public Law 95-217');
    assert.match(table.rows[0].stafferNote ?? '', /Table III key 95-217; Code edition 119-102/);
  });

  it('surfaces key operative sections for landmark laws like VRA and NVRA', () => {
    const vra = assemblePopularActDossier(spec('popular-act'), 'popular-act', 'Voting Rights Act of 1965', 'legal', [
      act('Voting Rights Act of 1965', '52', '10301', '89-110'),
    ]);
    const vraOps = vra.tables.find((t) => t.id === 'popular-act-operative-sections');
    assert.equal(vraOps?.rows.length, 6);
    assert.deepEqual(vraOps?.rows.map((r) => r.cells.actSection), ['Sec. 2', 'Sec. 3', 'Sec. 4', 'Sec. 5', 'Sec. 11(b)', 'Sec. 203']);

    const nvra = assemblePopularActDossier(spec('popular-act'), 'popular-act', 'National Voter Registration Act of 1993', 'legal', [
      act('National Voter Registration Act of 1993', '52', '20501', '103-31'),
    ]);
    const nvraOps = nvra.tables.find((t) => t.id === 'popular-act-operative-sections');
    assert.equal(nvraOps?.rows.length, 11);
    assert.equal(nvraOps?.rows[10].cells.usc, '52 U.S.C. § 20511');
  });
});
