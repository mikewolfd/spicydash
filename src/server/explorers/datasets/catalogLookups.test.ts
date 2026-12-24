import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AtlasConceptHit } from '../../../types/graph.ts';
import type { RefspecPopularActRow } from '../../graph/graphTypes.ts';
import { filterSortPaginateExplorerRows } from '../explorerCore.ts';
import { transformPopularActRows } from './popularActChurnExplorer.ts';
import { transformMedicareProviderRows, transformOpenPaymentsSummaryRows } from './providerIntegrityExplorer.ts';
import { recentScorecards, selectHeadlineMetrics, transformScorecardExplorerRows } from './scorecardsExplorer.ts';
import { transformFccFilingExplorerRows } from './telecomIndependentExplorer.ts';
import { transformVocabularyRows } from './topicAtlasExplorer.ts';

const MEMBERS = [{ bioguide_id: 'L000577', name_official_full: 'Mike Lee', current_term_party: 'Republican', current_term_state: 'UT' }];

describe('scorecards', () => {
  const metric = (scorecard_id: string, metric_id: string, over: Record<string, unknown> = {}) => ({ scorecard_id, metric_id, name: metric_id, is_primary: null, ...over });

  it('takes the headline measure from the publisher data and never a vote count', () => {
    const card = { scorecard_id: 'afp', congress_text: '119' };
    const marked = selectHeadlineMetrics([card], [metric('afp', 'possible_score', { is_primary: false }), metric('afp', 'vote_index', { is_primary: true })]);
    assert.deepEqual([...marked.keys()], ['afp::vote_index']);
    assert.equal(marked.get('afp::vote_index')?.label, 'Vote index');
  });

  it('uses an unmarked measure only when the choice is clear', () => {
    const hrc = [116, 117, 118].map((c) => metric('hrc', `House:${c}`, { chamber_text: 'House', name: `${c}th SCORE`, period_text: `${c}th SCORE` }));
    assert.deepEqual([...selectHeadlineMetrics([{ scorecard_id: 'hrc', congress_text: '118' }], hrc).keys()], ['hrc::House:118']);
    const agc = ['CURRENT', 'LIFETIME'].map((name) => metric('agc', `house:${name}`, { chamber_text: 'House', name, period_text: name }));
    assert.deepEqual([...selectHeadlineMetrics([{ scorecard_id: 'agc', congress_text: '119' }], agc).keys()], ['agc::house:CURRENT']);
    const cq = ['SUPPORT', 'OPPOSE', 'VOTE'].map((name, i) => metric('cq', `House:${i}`, { chamber_text: 'House', name, period_text: '2025' }));
    assert.equal(selectHeadlineMetrics([{ scorecard_id: 'cq', year_text: '2025' }], cq).size, 0);
  });

  it('names the measure, adds % only for percentages, and never turns a missing score into 0%', () => {
    const cards = ['a', 'b', 'c', 'd'].map((id) => ({ scorecard_id: id, publisher_name_text: `Group ${id}`, title: 'Scorecard', year_text: '2025' }));
    const metrics = [
      metric('a', 'annual', { is_primary: true, name: 'Year Score', value_unit_text: 'percent' }),
      metric('b', 'index', { is_primary: true, name: 'Bipartisan Index' }),
      metric('c', 'annual', { is_primary: true, name: 'Score', value_unit_text: '%' }),
      metric('d', 'vote_index', { is_primary: true, name: 'vote_index' }),
    ];
    const rating = (scorecard_id: string, metric_id: string, value_text: string | null, value_number: string | null) => ({ scorecard_id, metric_id, publisher_member_key: 'L000577', value_text, value_number });
    const rows = transformScorecardExplorerRows(
      [rating('a', 'annual', '11.11111111111111', '11.11111111111111'), rating('b', 'index', '-1.26', '-1.26'), rating('c', 'annual', null, null), rating('d', 'vote_index', '-1', '-1')],
      [],
      cards,
      MEMBERS,
      metrics
    );
    const shown = Object.fromEntries(rows.map((r) => [r.cells.publisher, `${r.cells.score} | ${r.cells.measure}`]));
    assert.deepEqual(shown, {
      'Group a': '11.1% | Year Score',
      'Group b': '-1.3 | Bipartisan Index',
      'Group c': 'Not reported | Score',
      'Group d': 'Not rated | Vote index',
    });
  });

  it('covers the latest Congress and the one before it', () => {
    const { scorecards, congresses } = recentScorecards([
      { scorecard_id: 'new', year_text: '2026' }, { scorecard_id: 'last', congress_text: '118th Congress' }, { scorecard_id: 'old', year_text: '2022' }, { scorecard_id: 'undated' },
    ]);
    assert.deepEqual(scorecards.map((c) => c.scorecard_id), ['new', 'last']);
    assert.deepEqual(congresses, [118, 119]);
  });
});

describe('reference lookups cover the whole list', () => {
  it('finds a law beyond the first 60 and shows its older chapter citation', () => {
    const act = (name: string, over: Partial<RefspecPopularActRow> = {}): RefspecPopularActRow => ({
      name, name_key: name.toLowerCase(), table3_key: '', usc_title: '', usc_section: '', release_point: '', statutes_at_large_volume: '', statutes_at_large_page: '', ...over,
    });
    const acts = [
      ...Array.from({ length: 200 }, (_, i) => act(`Filler Act ${i}`, { usc_title: '1', usc_section: '1', table3_key: '100-1', statutes_at_large_volume: '1', statutes_at_large_page: '1' })),
      act('Social Security Act', { usc_title: '42', usc_section: '301', table3_key: '1935:531', statutes_at_large_volume: '49', statutes_at_large_page: '620' }),
      act('Clean Water Act', { see_also: 'Federal Water Pollution Control Act' }),
    ];
    const rows = transformPopularActRows(acts);
    const [ssa] = filterSortPaginateExplorerRows(rows, { query: 'social security' }).pageRows;
    assert.deepEqual([ssa.cells.usc, ssa.cells.table3], ['42 U.S.C. § 301', '1935, ch. 531']);
    const [cwa] = filterSortPaginateExplorerRows(rows, { query: 'clean water act' }).pageRows;
    assert.equal(cwa.cellSubtext?.name, 'See: Federal Water Pollution Control Act');
  });

  it('finds a policy term beyond the first 50 and opens on the broad subject lists', () => {
    const term = (label: string, scheme: string): AtlasConceptHit => ({ resource: `${scheme}:${label}`, label, scheme, schemeShortName: scheme, codes: [], related: [] });
    const rows = transformVocabularyRows([
      ...Array.from({ length: 300 }, (_, i) => term(`Part ${i}`, 'cfr')),
      term('Medicare', 'urn:ref:atlas-resource-scheme:crs-legislative-subject-terms'),
    ]);
    assert.equal(rows.length, 301);
    assert.equal(rows[0].cells.term, 'Medicare');
  });
});

describe('samples and filings', () => {
  it('does not list a sample of clinicians as a payment ranking', () => {
    const providers = transformMedicareProviderRows([
      { npi: '1', first_name: 'Zed', last_or_organization_name: 'Rich', medicare_payment_usd: 5_830_000, beneficiaries: 10 },
      { npi: '2', first_name: 'Amy', last_or_organization_name: 'Small', medicare_payment_usd: 100, beneficiaries: null },
    ]);
    assert.deepEqual(providers.map((r) => r.cells.provider), ['Amy Small', 'Zed Rich']);
    assert.equal(providers[0].cells.beneficiaries, 'Not reported');
    const payments = transformOpenPaymentsSummaryRows([
      { observation_id: 'a', name: 'ZED RICH', general_amount_usd: 286_000, research_amount_usd: 0 },
      { observation_id: 'b', name: 'AMY SMALL', general_amount_usd: 15.5, research_amount_usd: null },
    ]);
    assert.deepEqual(payments.map((r) => [r.cells.recipient, r.cells.research]), [['Amy Small', 'Not reported'], ['Zed Rich', '$0']]);
  });

  it('keeps FCC filers as plain text, puts the filing link on the date, and leaves out private people', () => {
    const [row] = transformFccFilingExplorerRows([
      { id_submission: '122', date_received: '2026-12-21T17:00:00.000Z', submission_type: 'COMMENT', filers: [{ name: 'Lumen' }, { name: 'Scott Wilson' }], proceedings: [{ name: '25-166' }], bureaus: [] },
    ]);
    assert.deepEqual(row.cellDestinations, { proceeding: { kind: 'archetype', archetype: 'fcc-proceeding', key: '25-166' } });
    assert.deepEqual(Object.keys(row.cellHrefs ?? {}), ['received']);
    assert.equal(row.cellSubtext?.filer, 'and 1 more filer');
    assert.equal(filterSortPaginateExplorerRows([row], { query: 'lumen' }).totalRows, 1);
    assert.equal(filterSortPaginateExplorerRows([row], { query: 'scott wilson' }).totalRows, 0);
  });
});
