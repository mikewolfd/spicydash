import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import type { LiveArchetypeDossier } from '../../types/entities';
import type { DataTableRow, DataTableSection } from '../../types/visualizations';
import { buildRecordCharts, type RecordChart } from './buildRecordCharts';

function table(id: string, rows: Partial<DataTableRow>[], totalMatches?: number): DataTableSection {
  return {
    id,
    title: id,
    columns: [],
    rows: rows.map((r, idx) => ({ id: `${id}-${idx}`, cells: {}, ...r })),
    totalMatches,
  } as unknown as DataTableSection;
}

function dossier(
  archetype: string,
  tables: DataTableSection[],
  stats: { label: string; value: string }[] = []
): LiveArchetypeDossier {
  return { archetype, tables, stats, title: 'Example' } as unknown as LiveArchetypeDossier;
}

const cosponsor = (party: string, joined: string): Partial<DataTableRow> => ({
  cells: { party },
  cellSubtext: { joined },
});

function onlyChart(d: LiveArchetypeDossier): RecordChart {
  const charts = buildRecordCharts(d);
  assert.equal(charts.length, 1);
  return charts[0];
}

describe('charts on record pages', () => {
  it('splits cosponsors by party, and by when they joined', () => {
    const chart = onlyChart(
      dossier('bill-diff', [
        table('bill-cosponsors', [
          cosponsor('Democrat', 'From the start'),
          cosponsor('Republican', 'From the start'),
          cosponsor('Democrat', '10 days later'),
        ]),
      ])
    );
    assert.equal(chart.kind, 'split');
    if (chart.kind !== 'split') return;
    assert.deepEqual(
      chart.rows.map((r) => [r.label, r.segments.map((x) => `${x.label} ${x.valueLabel}`)]),
      [
        ['3 cosponsors', ['Democrats 2', 'Republicans 1']],
        ['2 from the start', ['Democrats 1', 'Republicans 1']],
        ['1 joined later', ['Democrats 1']],
      ]
    );
  });

  it('shows only the last main vote of each chamber, because a bill can be replaced after an earlier one', () => {
    const vote = (id: string, chamber: string, title: string, yes: string, no: string, note = '') => ({
      id, cells: { date: '2010-03-21', chamber, title, result: 'Passed', yes, no, missed: '0' }, ...(note && { cellSubtext: { result: note } }),
    });
    const chart = onlyChart(dossier('bill-diff', [table('bill-votes', [
      vote('a', 'House', 'On Motion to Concur in Senate Amendments', '219', '212'),
      vote('b', 'Senate', 'On Passage of the Bill', '60', '39'),
      vote('c', 'House', 'On Motion to Suspend the Rules and Pass', '416', '0', 'Needed two-thirds'),
    ])]));
    assert.equal(chart.kind, 'split');
    if (chart.kind !== 'split') return;
    assert.deepEqual(chart.rows.map((r) => r.id), ['a', 'b']);
    assert.match(chart.finding, /3 roll-call votes in all/);
  });

  it('prefers a House veto-override vote over an earlier passage vote and keeps only tie or supermajority reasons in sublabels', () => {
    const vote = (id: string, chamber: string, title: string, result: string, yes: string, no: string, note = '') => ({
      id,
      cells: { date: '2025-02-01', chamber, title, result, yes, no, missed: '0' },
      ...(note && { cellSubtext: { result: note } }),
    });
    const chart = onlyChart(dossier('bill-diff', [table('bill-votes', [
      vote(
        'override',
        'House',
        'Passage, Objections of the President to the Contrary Notwithstanding',
        'Failed',
        '247',
        '178',
        'Needed two-thirds · Republicans 200 to 10 · Democrats 47 to 168'
      ),
      vote('passage', 'House', 'On Passage', 'Passed', '219', '212'),
    ])]));
    assert.equal(chart.kind, 'split');
    if (chart.kind !== 'split') return;
    assert.deepEqual(chart.rows.map((r) => r.id), ['override']);
    assert.match(chart.rows[0].sublabel ?? '', /Needed two-thirds/);
    assert.doesNotMatch(chart.rows[0].sublabel ?? '', /Republicans|Democrats/);
  });

  it('draws no party split from an incomplete list', () => {
    const partial = table('bill-cosponsors', [cosponsor('Democrat', 'From the start')], 50);
    assert.deepEqual(buildRecordCharts(dossier('bill-diff', [partial])), []);
  });

  it('reads a court vote, and calls neither side a majority in a tie', () => {
    const labels = (value: string) => {
      const chart = onlyChart(dossier('court-case', [], [{ label: 'Vote split', value }]));
      return chart.kind === 'split' ? chart.rows[0].segments.map((x) => x.label) : [];
    };
    assert.deepEqual(labels('6–2'), ['Majority', 'Dissent']);
    assert.deepEqual(labels('3–3'), ['One side', 'Other side']);
    assert.deepEqual(labels('9–0'), ['Majority']);
  });

  it('plots open OIRA reviews using elapsed days instead of 0 days (ss-xzdl)', () => {
    const chart = onlyChart(
      dossier('federal-rule', [
        table('rule-oira-reviews', [
          { cells: { stage: 'Final Rule', received: '2026-01-01', days: '93 (open)', status: 'Under review' } },
          { cells: { stage: 'Proposed Rule', received: '2024-03-01', days: '61', status: 'Concluded' } },
        ]),
      ])
    );
    assert.equal(chart.kind, 'bars');
    if (chart.kind !== 'bars') return;
    assert.equal(chart.bars[0].value, 93);
    assert.equal(chart.bars[0].valueLabel, '93 days (open)');
    assert.equal(chart.bars[1].value, 61);
    assert.equal(chart.bars[1].valueLabel, '61 days');
  });

  it('draws nothing for a record without numbers to compare', () => {
    assert.deepEqual(buildRecordCharts(dossier('popular-act', [])), []);
  });
});

describe('chart parts', () => {
  beforeEach(() => installTestDom());
  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('names both scores on a dashboard card when a chart compares two', async () => {
    const { render } = await import('@testing-library/react');
    const { CardChart } = await import('../blocks/charts/CardChart');
    const point = (label: string, a: number, b: number) => ({
      label,
      primaryValue: a,
      primaryLabel: `${a}% LCV`,
      secondaryValue: b,
      secondaryLabel: `${b}% Heritage`,
    });
    const chart = {
      id: 'c',
      variant: 'polarization-dumbbell',
      title: 'Average ratings',
      primarySeriesName: 'LCV',
      points: [point('Senate Democrats', 95, 0), point('Senate Republicans', 3, 87)],
    } as unknown as Parameters<typeof CardChart>[0]['chart'];
    const { container } = render(<CardChart chart={chart} />);
    const rows = [...container.querySelectorAll('li')].map((x) => x.textContent);
    assert.deepEqual(rows, [
      'Senate Democrats: LCV95%',
      'Senate Democrats: Heritage0%',
      'Senate Republicans: LCV3%',
      'Senate Republicans: Heritage87%',
    ]);
  });

  it('leaves out a card chart whose bars would all be one length', async () => {
    const { render } = await import('@testing-library/react');
    const { CardChart } = await import('../blocks/charts/CardChart');
    const chart = {
      id: 'c',
      title: 'Reorganizations',
      primarySeriesName: 'Count',
      points: ['2006', '2008'].map((label) => ({ label, primaryValue: 1, primaryLabel: '1' })),
    } as unknown as Parameters<typeof CardChart>[0]['chart'];
    const { container } = render(<CardChart chart={chart} />);
    assert.equal(container.innerHTML, '');
  });
});

describe('best search match', () => {
  it('needs an ID, another name, or every word typed', async () => {
    const { isClearTopMatch } = await import('../search/SearchDirectoryMatchesSection');
    const match = (title: string, extra = {}) =>
      ({ key: 'k1', title, ...extra }) as unknown as Parameters<typeof isClearTopMatch>[0];
    assert.equal(isClearTopMatch(match('Nancy Pelosi'), 'pelosi'), true);
    assert.equal(isClearTopMatch(match('Energy Subcommittee'), 'climate'), false);
    assert.equal(isClearTopMatch(match('Comment to the FCC', { key: '26110082351' }), '26110082351'), true);
    assert.equal(isClearTopMatch(match('---', { key: '' }), '---'), false);
    // Found in the text of the records, so the name proves nothing
    assert.equal(isClearTopMatch(match("SCHUMER '98", { matchReason: 'Matched text in public records' }), 'schumer'), false);
    assert.equal(
      isClearTopMatch(match('Environmental Protection Agency', { identifierMatched: 'EPA' }), 'EPA'),
      true
    );
  });
});
