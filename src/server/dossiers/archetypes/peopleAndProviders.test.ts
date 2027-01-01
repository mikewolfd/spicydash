import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildProfileAtAGlance } from '../../../utils/profileAtAGlance.ts';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import { buildHealthcareProviderDossier, transformHealthcareProviderDossier } from './healthcareProviderDossier.ts';
import { transformHouseTradeExplorerRows } from '../../explorers/datasets/threeBranchTradingExplorer.ts';
import { createMemberSeatLookup } from '../../memberSeatLookup.ts';
import { buildMemberTradeDisclosures, type MemberTradeSources } from './memberDisclosures.ts';
import {
  buildMemberDossierTables,
  describeMemberChoice,
  describeMemberSeat,
  findMemberCandidates,
  matchMemberRecord,
  transformMemberOfCongressDossier,
} from './memberOfCongressDossier.ts';
import { createNoScoreTest } from '../../scorecardScores.ts';
import { joinMemberScorecardRatings, pickHeadlineRatings } from './memberScorecards.ts';

const spec = (id: string) => {
  const found = ALL_ARCHETYPES.find((a) => a.id === id);
  assert.ok(found);
  return found;
};

const GOTTHEIMER = { bioguide_id: 'G000583', name_first: 'Josh', name_last: 'Gottheimer', name_official_full: 'Josh Gottheimer' };
const NJ05_TERMS = [
  { bioguide_id: 'G000583', term_type: 'rep', term_state: 'NJ', term_district: '5', term_start: '2023-01-03', term_end: '2025-01-03', term_party: 'Democrat' },
  { bioguide_id: 'G000583', term_type: 'rep', term_state: 'NJ', term_district: '5', term_start: '2025-01-03', term_end: '2027-01-03', term_party: 'Democrat' },
];

describe('member stock trades', () => {
  const houseSources = (overrides: Partial<MemberTradeSources> = {}): MemberTradeSources => ({
    chamber: 'house',
    filings: [
      { filing_id: 'f1', filing_type: 'P', last: 'Gottheimer', state_district: 'NJ05', filing_date: '2024-02-10' },
      { filing_id: 'f2', filing_type: 'P', last: 'Gottheimer', state_district: 'NJ05', filing_date: '2025-02-10' },
      { filing_id: 'f3', filing_type: 'P', last: 'Gottheimer', state_district: 'NJ05', filing_date: '2025-03-10' },
      { filing_id: 'f4', filing_type: 'O', last: 'Gottheimer', state_district: 'NJ05', filing_date: '2025-05-10' },
    ],
    reports: [
      { report_id: 'r1', filing_id: 'f1', extraction_status: 'native_layout', source_uri: 'https://disclosures-clerk.house.gov/a.pdf' },
      { report_id: 'r2', filing_id: 'f2', extraction_status: 'native_layout', source_uri: 'https://disclosures-clerk.house.gov/b.pdf' },
      { report_id: 'r3', filing_id: 'f3', extraction_status: 'refused', source_uri: 'https://disclosures-clerk.house.gov/c.pdf' },
    ],
    transactions: [
      { report_id: 'r1', transaction_date_raw: '12/18/2023', asset_raw: 'Microsoft Corporation (MSFT) [ST]', action_raw: 'P', amount_raw: '$1,001 - $15,000' },
      { report_id: 'r2', transaction_date_raw: '01/09/2025', asset_raw: 'Apple Inc. (AAPL) [ST]', action_raw: 'S (partial)', amount_raw: '$15,001 - $50,000' },
      { report_id: 'r1', transaction_date_raw: '09/19/2202', asset_raw: 'Typo Co. [ST]', action_raw: 'S', amount_raw: '$1,001 - $15,000' },
    ],
    ...overrides,
  });

  it('shows House trades, newest date first, and says how many reports could be read', () => {
    const { table, stat } = buildMemberTradeDisclosures('G000583', houseSources(), NJ05_TERMS, [GOTTHEIMER]);
    assert.ok(table && stat);
    assert.deepEqual(table.rows.map((r) => r.cells.asset), ['Apple Inc. (AAPL)', 'Microsoft Corporation (MSFT)', 'Typo Co.']);
    assert.deepEqual(table.rows.map((r) => r.cells.action), ['Sale (partial)', 'Purchase', 'Sale']);
    assert.equal(stat.value, '3');
    assert.match(stat.scopeNote ?? '', /2 of 3 trade reports filed in 2024–2025/);
    assert.match(table.scopeNote ?? '', /The other 1 could not be read/);
  });

  it('says that a corrected entry can repeat a trade already counted', () => {
    const trade = { transaction_date_raw: '05/07/2022', asset_raw: 'HCA inc [CS]', action_raw: 'S', amount_raw: '$1,001 - $15,000' };
    const transactions = [
      { ...trade, report_id: 'r1', filing_status_raw: 'New' },
      { ...trade, report_id: 'r2', filing_status_raw: 'Amended' },
    ];
    const { table, stat } = buildMemberTradeDisclosures('G000583', houseSources({ transactions }), NJ05_TERMS, [GOTTHEIMER]);
    assert.match(stat?.scopeNote ?? '', /1 entry corrects an earlier one, so a trade can be listed twice/);
    assert.equal(table?.rows.filter((r) => r.cellSubtext?.action === 'Amended entry').length, 1);
  });

  it('says so when no report was filed, and when none could be read', () => {
    const none = buildMemberTradeDisclosures(
      'X000001',
      houseSources(),
      [{ bioguide_id: 'X000001', term_type: 'rep', term_state: 'OH', term_district: '3', term_start: '2023-01-03', term_end: '2027-01-03' }],
      [{ bioguide_id: 'X000001', name_first: 'Ann', name_last: 'Example' }]
    );
    assert.equal(none.table, null);
    assert.equal(none.stat?.value, 'None found');

    const unread = buildMemberTradeDisclosures('G000583', houseSources({ transactions: [] }), NJ05_TERMS, [GOTTHEIMER]);
    assert.equal(unread.stat?.value, 'Not readable');
  });

  it('gives a filing to the person who held the seat that day, not to a relative with the same surname', () => {
    const terms = [
      { bioguide_id: 'D000355', term_type: 'rep', term_state: 'MI', term_district: '12', term_start: '2013-01-03', term_end: '2015-01-03' },
      { bioguide_id: 'D000624', term_type: 'rep', term_state: 'MI', term_district: '12', term_start: '2015-01-06', term_end: '2017-01-03' },
    ];
    const members = [
      { bioguide_id: 'D000355', name_first: 'John', name_last: 'Dingell' },
      { bioguide_id: 'D000624', name_first: 'Debbie', name_last: 'Dingell' },
    ];
    const sources = houseSources({
      filings: [{ filing_id: 'f1', filing_type: 'P', last: 'Dingell', state_district: 'MI12', filing_date: '2015-06-01' }],
    });
    assert.equal(buildMemberTradeDisclosures('D000624', sources, terms, members).stat?.value, '2');
    assert.equal(buildMemberTradeDisclosures('D000355', sources, terms, members).stat?.value, 'None found');
  });

  it('keeps a report filed under the old district number after a new map, as the dashboard does', () => {
    const term = (district: string, start: string, end: string) => ({ bioguide_id: 'P000197', term_type: 'rep', term_state: 'CA', term_district: district, term_start: start, term_end: end });
    const terms = [term('12', '2021-01-03', '2023-01-03'), term('11', '2023-01-03', '2025-01-03')];
    const members = [{ bioguide_id: 'P000197', name_first: 'Nancy', name_last: 'Pelosi' }];
    const filing = { filing_id: 'f1', filing_type: 'P', last: 'Pelosi', state_district: 'CA12', filing_date: '2023-01-12' };
    const reports = [{ report_id: 'r1', filing_id: 'f1', extraction_status: 'native_layout', source_uri: '' }];
    const trade = (transaction_date_raw: string) => ({ report_id: 'r1', transaction_date_raw, asset_raw: 'Google [ST]', action_raw: 'S', amount_raw: '$1,001 - $15,000' });
    const page = buildMemberTradeDisclosures('P000197', houseSources({ filings: [filing], reports, transactions: [trade('12/28/2022'), trade('01/05/2023')] }), terms, members);
    assert.equal(page.stat?.value, '2');

    const seats = createMemberSeatLookup(
      { people: { byId: new Map([['p', { bioguide: 'P000197', name: 'Nancy Pelosi', terms: terms.map((t) => ({ chamber: 'House', state: 'CA', district: Number(t.term_district), party: '', start: t.term_start, end: t.term_end })) }]]) } },
      'House'
    );
    const rows = transformHouseTradeExplorerRows([trade('12/28/2022'), trade('01/05/2023')], [{ report_id: 'r1', filer_name_raw: 'Hon. Nancy Pelosi', state_district_raw: 'CA12', signed_date_raw: '01/12/2023' }], seats);
    assert.equal(rows.filter((r) => r.cellDestinations?.filer).length, 2);

    // Every trade falls after the move, so nobody held that seat: the reader is told.
    const late = buildMemberTradeDisclosures('P000197', houseSources({ filings: [filing], reports, transactions: [trade('01/05/2023')] }), terms, members);
    assert.equal(late.stat?.value, 'None found');
    assert.match(late.stat?.plainNote ?? '', /1 more report has this last name and state/);
  });

  it('separates two sitting senators with one surname by first name', () => {
    const terms = ['S001184', 'S001217'].map((id) => ({
      bioguide_id: id, term_type: 'sen', term_state: id === 'S001184' ? 'SC' : 'FL', term_start: '2023-01-03', term_end: '2029-01-03',
    }));
    const members = [
      { bioguide_id: 'S001184', name_first: 'Tim', name_last: 'Scott' },
      { bioguide_id: 'S001217', name_first: 'Rick', name_last: 'Scott' },
    ];
    const sources: MemberTradeSources = {
      chamber: 'senate',
      filings: [],
      reports: [{ report_id: 's1', first_name: 'Rick', last_name: 'Scott', submitted_date: '2025-04-01', parse_status: 'parsed', source_url: 'https://efdsearch.senate.gov/x' }],
      transactions: [{ report_id: 's1', transaction_date: '2025-03-01', asset_name: 'Bond', transaction_type: 'Purchase', amount_raw: '$1,001 - $15,000' }],
    };
    assert.equal(buildMemberTradeDisclosures('S001217', sources, terms, members).stat?.value, '1');
    assert.equal(buildMemberTradeDisclosures('S001184', sources, terms, members).stat?.value, 'None found');
  });
});

describe('member scorecards', () => {
  const links = [{ scorecard_id: 'cpac:2017', publisher_member_key: 'm1', bioguide_id: 'G000583' }, { scorecard_id: 'ila:2025', publisher_member_key: 'm1', bioguide_id: 'G000583' }];
  const metas = [
    { scorecard_id: 'cpac:2017', publisher_name_text: 'CPAC Foundation', title: 'CPAC Congressional Ratings — 2017', year_text: '2017' },
    { scorecard_id: 'ila:2025', publisher_name_text: 'Institute for Legislative Analysis', title: 'Congressional Vote Record Index', year_text: '2025' },
  ];
  const metric = (scorecard_id: string, metric_id: string, unit: string | null, primary: boolean) => ({ scorecard_id, metric_id, name: metric_id, value_unit_text: unit, is_primary: primary });
  const metrics = [
    metric('cpac:2017', 'annual:rating', null, true),
    metric('cpac:2017', 'annual:total', null, false),
    metric('ila:2025', 'score', 'percent', true),
    metric('ila:2025', 'weightSum', null, false),
  ];
  const rating = (scorecard_id: string, metric_id: string, value: string) => ({ scorecard_id, metric_id, publisher_member_key: 'm1', value_text: value, value_number: value });
  const ratings = [
    rating('cpac:2017', 'annual:total', '27'),
    rating('cpac:2017', 'annual:rating', '7.4074074074074070'),
    rating('ila:2025', 'weightSum', '-77'),
    rating('ila:2025', 'score', '27.485380116959064'),
  ];

  it('never shows a number of votes as a percent, and reads the unit from the publisher', () => {
    const all = joinMemberScorecardRatings('G000583', links, metas, ratings, metrics);
    assert.equal(all.find((r) => r.metricId === 'annual:total')?.score, '27');
    assert.equal(all.find((r) => r.scorecardId === 'ila:2025' && r.isPrimary)?.score, '27.5%');
  });

  it('keeps one main score per scorecard and counts scorecards', () => {
    const headline = pickHeadlineRatings(joinMemberScorecardRatings('G000583', links, metas, ratings, metrics));
    assert.deepEqual(headline.map((r) => [r.scorecardId, r.score]), [['ila:2025', '27.5%'], ['cpac:2017', '7.4']]);
    const dossier = transformMemberOfCongressDossier(
      spec('member-of-congress'), 'legal', GOTTHEIMER, NJ05_TERMS, [], { ratings: headline }
    );
    assert.equal(dossier.stats.find((s) => s.label === 'Scorecards')?.value, '2');
  });

  it('leaves out a scorecard that has only vote tallies or an old career score for the member', () => {
    const meta = [metric('cpac:2017', 'lifetime:rating', null, false), ...metrics];
    const only = [rating('cpac:2017', 'annual:total', '27'), rating('cpac:2017', 'lifetime:rating', '15')];
    assert.deepEqual(pickHeadlineRatings(joinMemberScorecardRatings('G000583', links, metas, only, meta)), []);
  });

  it('leaves out a scorecard whose main score is "N/A" or a -1 that stands for no score', () => {
    const main = (value: string) => pickHeadlineRatings(joinMemberScorecardRatings('G000583', links, metas, [rating('cpac:2017', 'annual:rating', value), rating('ila:2025', 'score', '0')], metrics, saysNoScore)).map((r) => r.score);
    // Ratings of all members: only the CPAC measure uses no negative number but -1.
    const saysNoScore = createNoScoreTest([rating('cpac:2017', 'annual:rating', '-1'), rating('cpac:2017', 'annual:rating', '88')]);
    for (const mark of ['N/A', 'n.a.', '--', '?', '-1']) assert.deepEqual(main(mark), ['0%'], mark);
    assert.deepEqual(main('88'), ['0%', '88']);
    const real = createNoScoreTest([rating('cpac:2017', 'annual:rating', '-1'), rating('cpac:2017', 'annual:rating', '-13')]);
    assert.equal(real(rating('cpac:2017', 'annual:rating', '-1')), false, 'a scale that goes below zero has a real -1');
  });

  it('does not put another figure in the place of a main score that is missing', () => {
    const all = [...metrics, metric('cpac:2017', 'overall:score', null, false)];
    const ratingsOfOne = [rating('cpac:2017', 'annual:rating', 'N/A'), rating('cpac:2017', 'overall:score', '55')];
    assert.deepEqual(pickHeadlineRatings(joinMemberScorecardRatings('G000583', links, metas, ratingsOfOne, all)), []);
  });
});

describe('member identity and seats', () => {
  const members = [
    { bioguide_id: 'R000572', name_first: 'Mike', name_last: 'Rogers', name_official_full: 'Mike Rogers' },
    { bioguide_id: 'R000575', name_first: 'Mike', name_last: 'Rogers', name_official_full: 'Mike Rogers' },
    GOTTHEIMER,
  ];

  it('offers every member with a shared name instead of opening the first', () => {
    assert.equal(matchMemberRecord(members, 'Mike Rogers'), undefined);
    assert.equal(findMemberCandidates(members, 'Mike Rogers').matches.length, 2);
    assert.equal(matchMemberRecord(members, 'r000575')?.bioguide_id, 'R000575');
    assert.equal(matchMemberRecord(members, 'Josh Gottheimer')?.bioguide_id, 'G000583');
  });

  it('only suggests on part of a name', () => {
    const partial = findMemberCandidates(members, 'Gottheimer');
    assert.equal(partial.exact, false);
    assert.equal(partial.matches.length, 1);
    assert.equal(matchMemberRecord(members, 'Gottheimer'), undefined);
  });

  it('does not state zero bills where the source lacks sponsor names', () => {
    const terms = [{ bioguide_id: 'D000355', term_type: 'rep', term_state: 'MI', term_district: '16', term_start: '1965-01-04', term_end: '1967-01-03' }];
    const member = { bioguide_id: 'D000355', name_first: 'John', name_last: 'Dingell' };
    const build = (bills: Record<string, unknown>[]) =>
      transformMemberOfCongressDossier(spec('member-of-congress'), 'legal', member, terms, bills)
        .stats.find((s) => s.label === 'Sponsored bills');
    const none = build([]);
    assert.equal(none?.value, 'None found');
    assert.equal(none?.coverage, undefined);
    const later = build([{ sponsor_bioguide_id: 'D000355', congress: 108, introduced_date: '2003-02-01' }]);
    assert.match(later?.scopeNote ?? '', /^Introduced 2003\. .*earlier bills may be missing/);
  });

  it('does not say who serves in a new Congress before its list of members arrives', (t) => {
    const member = { bioguide_id: 'A000001', name_official_full: 'Al Smith' };
    const terms = [{ bioguide_id: 'A000001', term_type: 'rep', term_state: 'OK', term_party: 'Democrat', term_start: '2025-01-03', term_end: '2027-01-03' }];
    const glanceOn = (day: string, listedOn: string) => {
      t.mock.timers.reset();
      t.mock.timers.enable({ apis: ['Date'], now: Date.parse(`${day}T12:00:00Z`) });
      return buildProfileAtAGlance(
        transformMemberOfCongressDossier(spec('member-of-congress'), 'legal', member, terms, [], undefined, undefined, [], undefined, listedOn)
      );
    };
    assert.match(glanceOn('2027-01-02', '2027-01-02'), /represents Oklahoma in the House/);
    assert.equal(
      glanceOn('2027-01-06', '2027-01-02'),
      'Al Smith, a Democrat, last represented Oklahoma in the House. That was in the 119th Congress, which ended on Jan 3, 2027. GovData Atlas does not have the new Congress’s list of members yet.'
    );
    t.mock.timers.reset();
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-06T18:00:00Z') });
    const gapDossier = transformMemberOfCongressDossier(spec('member-of-congress'), 'legal', member, terms, [], undefined, undefined, [], undefined, '2027-01-02');
    assert.equal(gapDossier.identifiers.find((i) => i.label === 'Service span')?.value, '2025–2027, through 119th Congress');
    assert.match(glanceOn('2027-01-20', '2027-01-20'), /served in Congress from 2025 to 2027/);

    // Dec 31 -> Jan 3 is continuous service; a multi-year gap stays split.
    t.mock.timers.reset();
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-06-01T18:00:00Z') });
    const dec31 = transformMemberOfCongressDossier(spec('member-of-congress'), 'legal', member, [
      { ...terms[0], term_start: '2021-01-03', term_end: '2022-12-31' },
      { ...terms[0], term_start: '2023-01-03', term_end: '2029-01-03' },
    ], []);
    assert.equal(dec31.identifiers.find((i) => i.label === 'Service span')?.value, '2021–present');
    const split = transformMemberOfCongressDossier(spec('member-of-congress'), 'legal', member, [
      { ...terms[0], term_start: '2017-01-03', term_end: '2019-01-03' },
      { ...terms[0], term_start: '2023-01-03', term_end: '2029-01-03' },
    ], []);
    assert.equal(split.identifiers.find((i) => i.label === 'Service span')?.value, '2017–2019, 2023–present');
  });

  it('shows the last year for retired members once settled, hides it during settling, and avoids repeating single years', (t) => {
    const choice = (first_term_start: string, last_term_end: string) =>
      describeMemberChoice({
        current_term_type: 'rep',
        current_term_state: 'OH',
        current_term_district: '1',
        current_term_party: 'Democrat',
        first_term_start,
        last_term_end,
      });
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-29T18:00:00Z') });
    assert.equal(choice('2019-01-03', '2025-01-03'), 'U.S. House · OH-01 · Democrat · first in Congress in 2019, last in 2025');
    assert.equal(choice('1868-07-01', '1868-12-01'), 'U.S. House · OH-01 · Democrat · in Congress in 1868');
    t.mock.timers.reset();
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-03T18:00:00Z') });
    assert.equal(choice('2019-01-03', '2027-01-03'), 'U.S. House · OH-01 · Democrat · first in Congress in 2019');
  });

  it('does not print or link district -1', () => {
    assert.equal(describeMemberSeat('NY', '-1').districtKey, undefined);
    const [terms] = buildMemberDossierTables(
      [{ term_type: 'rep', term_state: 'NY', term_district: '-1', term_start: '1789-03-04', term_end: '1791-03-03' }], [], []
    );
    assert.equal(terms.rows[0].cells.state, 'NY (at large or district not recorded)');
    assert.equal(terms.rows[0].cellDestinations, undefined);
    assert.equal(describeMemberSeat('AK', '0').label, 'AK (at large)');
  });
});

describe('healthcare provider payments', () => {
  const pay = { npi: '1003822594', name: 'HOWARD SONG', recipient_type: 'Covered Recipient Physician', state: 'OR', program_year: 2024, general_amount_usd: 4194.04, research_amount_usd: 12796.88, associated_research_amount_usd: 43680.7, category_amount_usd: null };

  it('totals general and research payments when the category amount is empty', () => {
    const d = transformHealthcareProviderDossier(spec('healthcare-provider'), '1003822594', 'legal', [], [pay]);
    const row = d?.tables.find((t) => t.id === 'provider-open-payments')?.rows[0];
    assert.equal(row?.cells.total, '$17K');
    const stat = d?.stats.find((s) => s.label === 'Industry payments');
    assert.equal(stat?.numericValue, 16990.92);
    // A row count here would replace the dollar amount on the stat tile.
    assert.equal(stat?.coverage, undefined);
  });

  it('opens by NPI only, never by a shared name', async () => {
    const d = await buildHealthcareProviderDossier(spec('healthcare-provider'), 'John Smith', 'legal');
    assert.equal(d?.notFound, true);
    assert.equal(transformHealthcareProviderDossier(spec('healthcare-provider'), 'Howard Song', 'legal', [], [pay]), null);
  });
});
