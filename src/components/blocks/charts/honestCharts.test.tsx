import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ReactElement } from 'react';
import type {
  BubblePoint,
  ComparisonChartSection,
  ComparisonPoint,
  KeyStat,
  StackedSplitItem,
} from '../../../types/visualizations';
import { installTestDom, uninstallTestDom } from '../../../test/domSetup';

async function renderNode(node: ReactElement) {
  const rtl = await import('@testing-library/react');
  return { ...rtl, ...rtl.render(node) };
}

function chartOf(
  points: ComparisonPoint[],
  overrides: Partial<ComparisonChartSection> = {}
): ComparisonChartSection {
  return {
    id: 'chart',
    title: 'Sample chart',
    subtitle: 'Fixed sample data',
    primarySeriesName: 'First group',
    unit: 'count',
    points,
    ...overrides,
  };
}

function leftOf(el: Element | null): number {
  assert.ok(el);
  return Number.parseFloat(el.getAttribute('style')?.match(/left:\s*([\d.]+)%/)?.[1] ?? 'NaN');
}

function numberAttr(el: Element | null, name: string): number {
  assert.ok(el);
  return Number(el.getAttribute(name));
}

beforeEach(() => {
  installTestDom('http://localhost:3000/#/dashboard/scorecards-and-votes');
});

afterEach(async () => {
  const { cleanup } = await import('@testing-library/react');
  cleanup();
  uninstallTestDom();
});

it('ignores a pointer on a zero-width rule curve and resumes scrubbing once it has a width', async (t) => {
  const { RuleTimingBlock } = await import('../RuleTimingBlock');
  const cohort = {
    federal: { count: 1, events: 0, observedDays: 1095, steps: [], median: null, q1: null, q3: null, p90: null },
    agencies: [], withdrawn: 0, excluded: 0,
  };
  const reviews = { asOf: '2026-12-23', concluded: 0, withdrawn: 0, pending: 0, dated: 0, over90: 0, over120: 0, overYear: 0, overdue: [] };
  const { container, getByRole, fireEvent } = await renderNode(
    <RuleTimingBlock timing={{ proposed: cohort, advance_proposed: cohort, reviews }} />
  );
  const curve = container.querySelector('svg[viewBox="0 0 1095 100"]');
  assert.ok(curve);
  const slider = getByRole('slider', { name: 'Days since notice' });
  let width = 0;
  t.mock.method(curve, 'getBoundingClientRect', () => ({ left: 10, width }));
  fireEvent.pointerDown(curve, { clientX: 110 });
  assert.equal(slider.getAttribute('step'), '15');
  assert.match(slider.getAttribute('aria-valuetext') ?? '', /^360 days/);
  width = 200;
  fireEvent.pointerDown(curve, { clientX: 110 });
  assert.match(slider.getAttribute('aria-valuetext') ?? '', /^555 days/);
});

it('shows exact milestones and synchronizes overdue dots with the right review even for repeated RINs', async () => {
  const { RuleTimingBlock } = await import('../RuleTimingBlock');
  const cohort = {
    federal: { count: 2, events: 1, observedDays: 1095, steps: [[365, 0.5] as [number, number]], median: 365, q1: 365, q3: null, p90: null },
    agencies: [], withdrawn: 1, excluded: 0,
  };
  const review = { title: 'First review', rin: '1234-AA00', days: 121, stage: 'Proposal',
    receivedDate: '2026-08-24', agencyName: 'Example office', agencyCode: 'AAA', economicallySignificant: true };
  // A stale address must not make a different kind of official ID linkable as a rule.
  const stale = { ...review, title: 'Other record', days: 105, rin: 'EO 12345', reginfoUrl: 'https://example.org/stale' };
  const reviews = { asOf: '2026-12-23', concluded: 42, withdrawn: 3, pending: 5, dated: 5, over90: 5, over120: 1, overYear: 0,
    overdue: [review, { ...review, title: 'Second review', days: 120, receivedDate: '2026-08-25' },
      { ...review, title: 'Malformed ID', days: 110, rin: '1234-AA00&x=1' }, stale,
      { ...review, title: 'Missing ID', days: 100, rin: null }] };
  const { container, getByRole, getByText, fireEvent } = await renderNode(
    <RuleTimingBlock timing={{ proposed: cohort, advance_proposed: cohort, reviews }} />
  );
  const table = getByText('Show the numbers').parentElement!;
  assert.deepEqual([...table.querySelectorAll('tbody tr')].map(row => [...row.children].map(cell => cell.textContent)), [
    ['30', '0.0%'], ['90', '0.0%'], ['180', '0.0%'], ['365', '50.0%'], ['730', '50.0%'], ['1,095', '50.0%'],
  ]);
  assert.match(container.textContent!, /90 days.*30 days.*120 days/);
  assert.match(container.textContent!, /3 withdrawn/);
  assert.doesNotMatch(container.textContent!, /same pattern|Kaplan–Meier/);
  const dot = getByRole('button', { name: /Second review/ });
  fireEvent.click(dot);
  const card = document.getElementById(dot.getAttribute('aria-controls')!)!;
  assert.equal(dot.getAttribute('aria-pressed'), 'true');
  assert.match(card.textContent!, /Second review.*Example office.*Proposal/);
  assert.equal(card.querySelector('a')?.getAttribute('href'), '#/entity/federal-rule/1234-AA00');
  const cards = getByRole('list', { name: 'Longest pending reviews' });
  assert.deepEqual([...cards.children].map(item => [...item.querySelectorAll('a')].map(a => a.getAttribute('href'))), [
    ['#/entity/federal-rule/1234-AA00'], ['#/entity/federal-rule/1234-AA00'], [], [], [],
  ]);
  const pendingList = getByRole('link', { name: /Reginfo.gov pending reviews/ });
  assert.equal(pendingList.getAttribute('href'), 'https://www.reginfo.gov/public/do/eoReviewSearch');
  assert.equal(container.querySelectorAll('a[target="_blank"]').length, 1);
  fireEvent.focus(container.querySelector('ol a')!);
  assert.equal(getByRole('button', { name: /First review/ }).getAttribute('aria-pressed'), 'true');
});

it('counts only classified decisions in the coalition comparison and updates the wording after filtering', async () => {
  const { CourtCoalitionsBlock } = await import('../CourtCoalitionsBlock');
  const item = { term: 2023, dateDecision: '2024-06-01', docket: '23-1', usCite: '100 U.S. 200',
    issue: 'Civil rights', majorityJustices: ['A', 'B', 'C', 'D', 'E', 'F'], dissentJustices: ['G', 'H', 'I'] };
  const { getByText, getByRole, container, fireEvent } = await renderNode(
    <CourtCoalitionsBlock data={{
      earlier: { decisions: 0, sixThree: 0 }, recent: { decisions: 3, sixThree: 3 },
      cases: [
        { ...item, caseId: 'two', caseName: 'Gamma v. Delta', coalition: 'cross', law: 'Statutory' },
        { ...item, caseId: 'one', caseName: 'Alpha v. Beta', coalition: 'bloc', law: 'Statutory' },
        { ...item, caseId: 'three', caseName: 'Unclassified', coalition: 'unknown', law: 'Other', majorityJustices: [], dissentJustices: [] },
      ],
    }} />
  );
  assert.ok(getByText(/^Of 2 classified 6–3 decisions since the 2020 term, 1 had a majority/));
  assert.match(container.textContent!, /full-court nine-justice decisions/);
  assert.doesNotMatch(container.textContent!, /proxy for ideology/);
  assert.equal(getByText('Show all 3 decisions as a table').parentElement!.querySelectorAll('tbody tr').length, 3);
  const circle = getByRole('button', { name: /Gamma v. Delta/ });
  assert.equal(circle.querySelector('circle')?.getAttribute('r'), '8.5');
  const square = getByRole('button', { name: /Alpha v. Beta/ });
  assert.ok(square.querySelector('rect'));
  fireEvent.focus(circle);
  const panel = document.getElementById(circle.getAttribute('aria-controls')!)!;
  assert.equal(panel.getAttribute('aria-live'), 'polite');
  assert.ok(panel.querySelector('a[href="#/entity/court-case/two"]'));
  assert.ok(panel.querySelector('a[href^="https://www.courtlistener.com/"]'));
  assert.match(panel.textContent!, /A, B, C, D, E, F.*G, H, I/);
  fireEvent.click(square);
  assert.equal(square.getAttribute('aria-pressed'), 'true');
  assert.ok(panel.querySelector('a[href="#/entity/court-case/one"]'));
  assert.equal(document.activeElement?.getAttribute('href'), '#/entity/court-case/one');
  fireEvent.click(getByRole('button', { name: 'Statutory' }));
  assert.ok(getByText(/^Of 2 decisions since the 2020 term, 1 had a majority/));
  assert.ok(getByText('Show all 2 decisions as a table'));
  fireEvent.click(getByRole('button', { name: 'Constitutional' }));
  assert.ok(!container.querySelector('a[href^="#/entity/court-case/"]'));
});

it('lets a long dashboard breadcrumb wrap on narrow phones without dropping a link', async () => {
  const { Breadcrumb } = await import('../../ui/Breadcrumb');
  const { getByRole } = await renderNode(<Breadcrumb items={[
    { label: 'Home', href: '#/' }, { label: 'Dashboards', href: '#/dashboards' },
    { label: 'Oversight and accountability', href: '#/dashboards?group=oversight' },
    { label: 'Pending White House reviews' },
  ]} />);
  const nav = getByRole('navigation', { name: 'Breadcrumb' });
  assert.ok(nav.querySelector('ol')?.classList.contains('max-[420px]:flex-wrap'));
  assert.equal(nav.querySelectorAll('li.max-w-full a').length, 3);
  assert.equal(nav.querySelector('[aria-current="page"]')?.textContent, 'Pending White House reviews');
});

it('uses one labelled age scale, outlines GAO tracks and stacks narrow rows', async () => {
  const { GaoBacklogChart } = await import('./GaoBacklogChart');
  const { container, getByText } = await renderNode(<GaoBacklogChart points={[
    { label: 'Congress', primaryValue: 730, primaryLabel: '2.00 years', backlog: { open: 4, dated: 2, congress: true, olderShare: 0 } },
    { label: 'Office', primaryValue: 365, primaryLabel: '1.00 year', backlog: { open: 1, dated: 1, congress: false, olderShare: 0 } },
  ]} />);
  assert.ok(getByText('Recommendations for Congress'));
  assert.match(container.textContent!, /[Uu]ndated.*open.*age/);
  assert.equal(container.querySelectorAll('.ring-1.ring-line').length, 2);
  assert.equal(container.querySelectorAll('.grid-cols-1').length, 2);
  const tracks = container.querySelectorAll('[aria-hidden="true"] .bg-line-strong');
  assert.equal(leftOf(tracks[1]?.firstElementChild), 50);
  assert.match(tracks[1].parentElement!.textContent!, /0.*2.00 years/);
});

describe('bars', () => {
  it('draws amounts below zero to the left of zero and nothing for zero', async () => {
    const { ProportionalBarBlock } = await import('../ProportionalBarBlock');
    const item = { hideSharePct: true, sharePct: 0, sourceLabel: 'CBO', filingRef: '' };
    const { container, screen } = await renderNode(
      <ProportionalBarBlock
        title="Budget"
        note="Sample"
        items={[
          { ...item, label: 'Spending', amountUsd: 300 },
          { ...item, label: 'Net receipts', amountUsd: -100 },
          { ...item, label: 'Nothing recorded', amountUsd: 0 },
        ]}
      />
    );
    const bars = [...container.querySelectorAll('[data-bar]')];
    assert.deepEqual(bars.map((b) => b.getAttribute('data-bar')), ['positive', 'negative']);
    // -100 to 300 on a 400-wide track: zero sits at 100.
    assert.equal(numberAttr(bars[0], 'x'), 100);
    assert.equal(numberAttr(bars[1], 'x'), 0);
    assert.equal(numberAttr(bars[1], 'width'), 100);
    assert.ok(screen.getByText(/amounts below zero/));
  });

  it('marks a negative value in a comparison chart', async () => {
    const { ComparisonChartBlock } = await import('../ComparisonChartBlock');
    const { container } = await renderNode(
      <ComparisonChartBlock
        chart={chartOf([
          { label: 'Rise', primaryValue: 50, primaryLabel: '50' },
          { label: 'Fall', primaryValue: -50, primaryLabel: '-50' },
        ])}
      />
    );
    assert.deepEqual(
      [...container.querySelectorAll('[data-bar]')].map((b) => b.getAttribute('data-bar')),
      ['positive', 'negative']
    );
  });

  it('paints both series in the colours the legend names', async () => {
    const { ComparisonChartBlock } = await import('../ComparisonChartBlock');
    const { container } = await renderNode(
      <ComparisonChartBlock
        chart={chartOf(
          [{ label: '2025', primaryValue: 5, primaryLabel: '5', secondaryValue: 3, secondaryLabel: '3' }],
          { secondarySeriesName: 'Second group' }
        )}
      />
    );
    assert.deepEqual(
      [...container.querySelectorAll('[data-bar]')].map((b) => b.getAttribute('fill')),
      ['var(--color-chart-1)', 'var(--color-chart-2)']
    );
  });

  it('offers "Filter table" only for a bar with an exact filter, and sends that filter', async () => {
    const { HorizontalComparisonChart } = await import('./HorizontalComparisonChart');
    const sent: unknown[] = [];
    const filter = { query: '', filter: 'open', tab: 'gao' };
    const points = [
      { label: 'Lobbying filings', primaryValue: 9, primaryLabel: '9' },
      { label: 'Open recommendations', primaryValue: 5, primaryLabel: '5', tableFilter: filter },
    ];
    const { screen, fireEvent } = await renderNode(
      <HorizontalComparisonChart chart={chartOf(points)} onExploreFilter={(f) => sent.push(f)} />
    );
    const buttons = screen.getAllByRole('button', { name: /Filter table/ });
    assert.equal(buttons.length, 1);
    fireEvent.click(buttons[0]);
    assert.deepEqual(sent, [filter]);
  });
});

describe('score tracks', () => {
  it('puts each dot on the same scale as the percent labels', async () => {
    const { PolarizationDumbbellChart } = await import('./PolarizationDumbbellChart');
    const { container } = await renderNode(
      <PolarizationDumbbellChart
        chart={chartOf([
          {
            label: 'Senate Democrats',
            primaryValue: 95,
            primaryLabel: '95% LCV',
            secondaryValue: 5,
            secondaryLabel: '5% Heritage',
          },
        ])}
      />
    );
    const label100 = container.querySelector('[data-scale-label="100%"]');
    const dot = container.querySelector('[data-scale-dot="first"]');
    assert.equal(leftOf(label100), 100);
    assert.equal(leftOf(container.querySelector('[data-scale-label="0%"]')), 0);
    assert.equal(leftOf(dot), 95);
    // Same side margin on both, so the same percentage is the same place on screen.
    assert.ok(label100?.parentElement?.classList.contains('mx-4'));
    assert.ok(dot?.parentElement?.classList.contains('mx-4'));
  });

  it('prints N/A and no gap when the second score is missing', async () => {
    const { PolarizationDumbbellChart } = await import('./PolarizationDumbbellChart');
    const { container, screen } = await renderNode(
      <PolarizationDumbbellChart
        chart={chartOf([{ label: 'House Independents', primaryValue: 95, primaryLabel: '95% LCV' }])}
      />
    );
    assert.ok(screen.getByText('N/A'));
    assert.ok(screen.getByText('Gap not available'));
    assert.doesNotMatch(container.innerHTML, /0-point gap|95% \/ 95%/);
    assert.equal(container.querySelectorAll('[data-scale-dot]').length, 1);
  });

  it('shows scale labels in readable text, also under each row on a phone', async () => {
    const { DumbbellVisual } = await import('../visualizers/DumbbellVisual');
    const { container } = await renderNode(
      <DumbbellVisual
        min={0}
        max={100}
        unit="%"
        series={[{ key: 'lcv', label: 'LCV', color: 'var(--color-chart-1)' }]}
        items={[{ id: '1', label: 'Sen. Example', dots: [{ seriesKey: 'lcv', value: 40, label: '40%' }] }]}
      />
    );
    const labels = [...container.querySelectorAll('[data-scale-label]')];
    assert.ok(labels.every((el) => el.closest('svg') === null && el.parentElement?.classList.contains('text-xs')));
    const phoneLabels = [...container.querySelectorAll('.sm\\:hidden [data-scale-label]')];
    assert.deepEqual(phoneLabels.map((el) => el.textContent), ['0%', '50%', '100%']);
  });
});

function drug(id: string, sizeValue: number, sizeLabel: string): BubblePoint {
  return {
    id,
    label: id,
    sublabel: 'Example Labs',
    xValue: 1000 + sizeValue,
    xLabel: '1,200',
    yValue: 500,
    yLabel: '$500',
    sizeValue,
    sizeLabel,
    groupKey: 'g',
    groupLabel: 'Group',
    color: 'var(--color-chart-1)',
  };
}

describe('bubble chart', () => {
  async function renderBubbles() {
    const { BubbleScatterVisual } = await import('../visualizers/BubbleScatterVisual');
    return renderNode(
      <BubbleScatterVisual
        xAxisLabel="Contracts signed (log scale)"
        yAxisLabel="Average contract (log scale)"
        sizeNote="Bubble area = total"
        xUnit="count"
        yUnit="usd"
        quadrantLabels={{ topLeft: 'Few and costly', bottomRight: 'Many and cheap' }}
        legend={[]}
        points={[drug('Big', 100, '$100M'), drug('Small', 35, '$35M')]}
      />
    );
  }

  it('gives a value 35% as large a bubble with 35% of the area', async () => {
    const { container } = await renderBubbles();
    const big = numberAttr(container.querySelector('[data-bubble="Big"]'), 'r');
    const small = numberAttr(container.querySelector('[data-bubble="Small"]'), 'r');
    assert.ok(Math.abs((small * small) / (big * big) - 0.35) < 0.001);
    const key = container.querySelector('[data-bubble-size-key]')?.textContent ?? '';
    assert.match(key, /\$100M/);
    assert.match(key, /\$35M/);
  });

  it('places upper-left note in top-left and lower-right note in bottom-right corner', async () => {
    const { screen } = await renderBubbles();
    const top = numberAttr(screen.getByText('Upper left: few and costly'), 'y');
    const bottom = numberAttr(screen.getByText('Lower right: many and cheap'), 'y');
    assert.ok(top < 60, `Expected upper-left label near top, got y=${top}`);
    assert.ok(bottom > 300, `Expected lower-right label near bottom, got y=${bottom}`);
  });

  it('draws the bubble size key at 1:1 scale with nested concentric circles', async () => {
    const { container } = await renderBubbles();
    const key = container.querySelector('[data-bubble-size-key]');
    assert.ok(key);
    assert.match(key.textContent ?? '', /1:1 scale/);
    assert.doesNotMatch(key.textContent ?? '', /half size/);
    const plotBigR = numberAttr(container.querySelector('[data-bubble="Big"]'), 'r');
    const keyBigR = numberAttr(key.querySelector('circle'), 'r');
    assert.ok(Math.abs(plotBigR - keyBigR) < 0.01);
  });

  it('describes points with the axis names it was given', async () => {
    const { container, screen } = await renderBubbles();
    assert.ok(
      screen.getByRole('button', {
        name: 'Big, Example Labs. Contracts signed: 1,200. Average contract: $500. Total: $100M',
      })
    );
    assert.doesNotMatch(container.innerHTML, /patient|manufacturer/i);
  });
});

function spender(overrides: Partial<StackedSplitItem>): StackedSplitItem {
  return {
    id: 's',
    label: 'Example PAC',
    primaryValue: 0,
    secondaryValue: 0,
    totalValue: 100,
    totalLabel: '$100',
    primaryPct: 0,
    secondaryPct: 100,
    primaryText: '$0 oppose (0%)',
    secondaryText: '$0 support (100%)',
    ...overrides,
  };
}

describe('split bars', () => {
  async function renderSplit(item: StackedSplitItem) {
    const { StackedSplitVisual } = await import('../visualizers/StackedSplitVisual');
    return renderNode(
      <StackedSplitVisual
        primarySeriesName="Rejected"
        secondarySeriesName="Approved"
        primaryColor="var(--color-chart-4)"
        secondaryColor="var(--color-chart-3)"
        items={[item]}
      />
    );
  }

  it('says the split is not reported instead of 100% for one side', async () => {
    const { container, screen } = await renderSplit(spender({}));
    assert.ok(screen.getByText('Split not reported'));
    assert.doesNotMatch(container.innerHTML, /100%\s*(?:support|approved|\))/i);
  });

  it('uses the names of its own series', async () => {
    const { container, screen } = await renderSplit(
      spender({ primaryValue: 82, secondaryValue: 18, primaryPct: 82, secondaryPct: 18, primaryText: '82', secondaryText: '18' })
    );
    assert.ok(screen.getByText('82% rejected'));
    assert.doesNotMatch(container.innerHTML, /oppose|support/);
  });
});

describe('cards and tiles', () => {
  it('keeps scorecards distinct across repeated groups, topics and cycles when the list changes', async () => {
    const { ScorecardListBlock } = await import('../ScorecardListBlock');
    const item = { group: '1234-AA00', topic: 'Match rate', maxScore: 100, cycle: '2025', stafferMethodology: '' };
    const cards = [2024, 2025, 2025].map((year, i) => ({ ...item, id: `card-${i}`, cycle: String(year),
      score: 80 + i, plainNote: `Edition ${i}` }));
    const { container, getByText, rerender } = await renderNode(<ScorecardListBlock title="Coverage" scorecards={cards} />);
    const last = getByText('Edition 2');
    rerender(<ScorecardListBlock title="Coverage" scorecards={[cards[2], cards[0]]} />);
    assert.equal(getByText('Edition 2') === last, true);
    assert.equal(container.querySelectorAll('svg.ring-1.ring-line').length, 2);
    assert.match(container.querySelector('a')!.className, /min-h-11 sm:min-h-6/);
    assert.doesNotMatch(container.textContent!, /Edition 1/);
  });
  it('uses one ink colour for every figure in the coverage grid', async () => {
    const { CoverageGridVisual } = await import('../visualizers/CoverageGridVisual');
    const card = { secondaryMetric: '1', secondaryLabel: 'x', primaryLabel: 'y', description: 'd' };
    const { screen } = await renderNode(
      <CoverageGridVisual
        items={[
          { ...card, id: 'a', title: 'Part D', primaryMetric: '14,000' },
          { ...card, id: 'b', title: 'Exclusions', primaryMetric: '83,000' },
        ]}
      />
    );
    assert.equal(screen.getByText('14,000').className, screen.getByText('83,000').className);
  });

  it('does not present a match rate as a score', async () => {
    const { ScorecardListBlock } = await import('../ScorecardListBlock');
    const { container } = await renderNode(
      <ScorecardListBlock
        title="Roll-call matching coverage"
        scorecards={[
          {
            group: 'League of Conservation Voters',
            topic: 'Share of comparison rows linked to a roll call',
            score: 90,
            maxScore: 100,
            cycle: '2025',
            plainNote: '900 of 1,000 comparisons have a roll-call match.',
            stafferMethodology: '',
          },
        ]}
      />
    );
    const text = container.textContent ?? '';
    assert.match(text, /90% of entries matched/);
    assert.match(text, /not ratings by or of the groups/);
    assert.doesNotMatch(text, /90\s*\/\s*100/);
  });

  const STATS: KeyStat[] = [
    {
      label: 'Current source disagreements',
      value: '12',
      plainNote: 'Open flags since 2019',
      stafferNote: '',
      targetSectionId: 'dashboard-live-explorer',
    },
    { label: 'Debt', value: '$38T', plainNote: '', stafferNote: '', asOfDate: '2026-12-15' },
  ];

  async function renderShell() {
    const { DashboardShell } = await import('../DashboardShell');
    return renderNode(
      <DashboardShell
        kickerText="Ethics"
        metaItems={[]}
        subtitle="Two lines of summary."
        layoutMode="full-width"
        onOpenCatalogDrawer={() => undefined}
        stats={STATS}
        mainColumn={null}
        sideRail={null}
        dataAsOfLabel="Site data refreshed Dec 16, 2026"
      />
    );
  }

  it('states the page date once and a tile date only when it differs', async () => {
    const { container } = await renderShell();
    const tiles = [...container.querySelectorAll('[aria-label="Key figures"] .bg-card')];
    assert.equal((container.textContent ?? '').split('Dec 16, 2026').length - 1, 1);
    assert.doesNotMatch(tiles[0].textContent ?? '', /Site data refreshed/);
    assert.match(tiles[1].textContent ?? '', /As of Dec 15, 2026/);
    assert.doesNotMatch(tiles[1].textContent ?? '', /Site data refreshed/);
  });

  it('credits a tile only with sources its note names', async () => {
    const { buildStatSourceCaption } = await import('../statTileProps');
    const page = { fallbackSourceTable: 'agency_profiles' };
    const caption = (stafferNote: string) => buildStatSourceCaption({ stafferNote }, page);
    assert.equal(caption('ddk-federation-v1'), undefined);
    assert.equal(caption('Matched rows in legal concepts index.'), undefined);
    assert.equal(
      caption('cms_part_d_drug_spending + cms_medicaid_drug_spending · 2024'),
      'Medicare Part D drug spending and Medicaid drug spending'
    );
    assert.ok(caption(''));
  });

  it('keeps a dollar figure when the coverage counts the rows behind it', async () => {
    const { StatTile } = await import('../../ui/StatTile');
    const { screen } = await renderNode(
      <>
        <StatTile label="Spending" value="$2.4M" coverage={{ state: 'complete', count: 1204 }} />
        <StatTile label="Rows" value="" coverage={{ state: 'complete', count: 37 }} />
        <StatTile label="Contracts" value="$9M" coverage={{ state: 'failed', reason: 'No answer' }} />
      </>
    );
    assert.ok(screen.getByText('$2.4M'));
    assert.ok(screen.queryByText('1,204') === null);
    assert.ok(screen.getByText('37'));
    assert.ok(screen.getByText('Couldn’t load'));
  });

  it('wraps a figure that is a long name instead of widening the page', async () => {
    const { StatTile } = await import('../../ui/StatTile');
    const { screen } = await renderNode(
      <>
        <StatTile label="Most referenced title" value="The Public Health and Welfare (Title 42)" />
        <StatTile label="Spending" value="$288.67B" />
      </>
    );
    assert.doesNotMatch(screen.getByText(/Title 42/).className, /whitespace-nowrap/);
    assert.match(screen.getByText('$288.67B').className, /whitespace-nowrap/);
  });

  it('combines grouped series values in CardChart so headlines match mini-chart totals', async () => {
    const { CardChart } = await import('./CardChart');
    const { container } = await renderNode(
      <CardChart
        chart={chartOf(
          [
            { label: '2024', primaryValue: 200, primaryLabel: '200', secondaryValue: 300, secondaryLabel: '300' },
            { label: '2025', primaryValue: 180, primaryLabel: '180', secondaryValue: 385, secondaryLabel: '385' },
            { label: '2026', primaryValue: 210, primaryLabel: '210', secondaryValue: 453, secondaryLabel: '453' },
          ],
          { variant: 'vertical-grouped', primarySeriesName: 'Court cases', secondarySeriesName: 'SEC proceedings' }
        )}
      />
    );
    assert.match(container.textContent ?? '', /Court cases \+ SEC proceedings/);
    assert.match(container.textContent ?? '', /663/);
  });

  it('draws hatched FY 2026* bars, direct deficit labels, and fits <= 6 periods without min-w-160', async () => {
    const { ComparisonChartBlock } = await import('../ComparisonChartBlock');
    const { container } = await renderNode(
      <ComparisonChartBlock
        chart={chartOf(
          [
            { label: 'FY 2025', primaryValue: 7.01, primaryLabel: '$7.01T spending', secondaryValue: 5.23, secondaryLabel: '$5.23T revenue', lineValue: 1.78, lineLabel: '$1.78T deficit' },
            { label: 'FY 2026*', primaryValue: 7.3, primaryLabel: '$7.30T spending', secondaryValue: 5.31, secondaryLabel: '$5.31T revenue', lineValue: 1.99, lineLabel: '$1.99T deficit', isAlternateSource: true },
          ],
          {
            variant: 'bar-line-combo',
            secondarySeriesName: 'Revenue',
            lineSeriesName: 'Deficit',
            lineAxis: 'same',
            lineUnit: 'usd',
            unit: 'usd',
            alternateSourceLabel: '* Treasury MTS',
            sourceAttribution: 'Sources: CBO and U.S. Treasury.',
          }
        )}
      />
    );
    const svg = container.querySelector('svg[role="group"]');
    assert.ok(svg);
    assert.doesNotMatch(svg.getAttribute('class') ?? '', /min-w-160/);
    assert.equal(container.querySelectorAll('[data-bar-alternate="true"]').length, 1);
    assert.equal(container.querySelectorAll('[data-line-label]').length, 2);
    assert.match(container.textContent ?? '', /Sources: CBO and U\.S\. Treasury\./);
  });

  it('renders negative FY 2023 YoY callout (Spending −2.2%) beside First year shown without blanking out (ss-xzdl)', async () => {
    const { ComparisonChartBlock } = await import('../ComparisonChartBlock');
    const { container } = await renderNode(
      <ComparisonChartBlock
        chart={chartOf(
          [
            { label: 'FY 2022', callout: 'First year shown', primaryValue: 6.27, primaryLabel: '$6.27T spending', secondaryValue: 4.9, secondaryLabel: '$4.90T revenue', lineValue: 1.38, lineLabel: '$1.38T deficit' },
            { label: 'FY 2023', callout: 'Spending −2.2%', primaryValue: 6.13, primaryLabel: '$6.13T spending', secondaryValue: 4.44, secondaryLabel: '$4.44T revenue', lineValue: 1.7, lineLabel: '$1.70T deficit' },
            { label: 'FY 2024', callout: 'Spending +10.0%', primaryValue: 6.75, primaryLabel: '$6.75T spending', secondaryValue: 4.92, secondaryLabel: '$4.92T revenue', lineValue: 1.83, lineLabel: '$1.83T deficit' },
            { label: 'FY 2025', callout: 'Spending +4.0%', primaryValue: 7.01, primaryLabel: '$7.01T spending', secondaryValue: 5.23, secondaryLabel: '$5.23T revenue', lineValue: 1.78, lineLabel: '$1.78T deficit' },
            { label: 'FY 2026*', callout: 'Spending +4.1%', primaryValue: 7.3, primaryLabel: '$7.30T spending', secondaryValue: 5.31, secondaryLabel: '$5.31T revenue', lineValue: 1.99, lineLabel: '$1.99T deficit', isAlternateSource: true },
          ],
          {
            variant: 'bar-line-combo',
            secondarySeriesName: 'Revenue',
            lineSeriesName: 'Deficit',
            lineAxis: 'same',
            lineUnit: 'usd',
            unit: 'usd',
          }
        )}
      />
    );
    assert.match(container.textContent ?? '', /Spending −2\.2%/);
    assert.match(container.textContent ?? '', /Spending \+10\.0%/);
  });

  it('uses blue info-ink for secondary series labels on HorizontalComparisonChart and pads BubbleSizeKey SVG (ss-xzdl)', async () => {
    const { HorizontalComparisonChart } = await import('./HorizontalComparisonChart');
    const { BubbleScatterVisual } = await import('../visualizers/BubbleScatterVisual');
    const { container } = await renderNode(
      <>
        <HorizontalComparisonChart
          chart={chartOf(
            [{ label: 'Eliquis', primaryValue: 18, primaryLabel: '$18B Part D', secondaryValue: 4, secondaryLabel: '$4B Medicaid' }],
            { secondarySeriesName: 'Medicaid' }
          )}
        />
        <BubbleScatterVisual
          title="Part D"
          xAxisLabel="Patients"
          yAxisLabel="Cost per patient"
          sizeNote="Spending"
          xUnit="count"
          yUnit="usd"
          legend={[{ key: 'p', label: 'Part D', color: 'var(--color-chart-1)' }]}
          points={[
            { id: 'a', label: 'Eliquis', xValue: 4e6, yValue: 5000, sizeValue: 20e9, xLabel: '4M', yLabel: '$5K', sizeLabel: '$20B', groupKey: 'p', groupLabel: 'Part D', color: 'var(--color-chart-1)' },
            { id: 'b', label: 'Revlimid', xValue: 35e3, yValue: 165000, sizeValue: 5e9, xLabel: '35K', yLabel: '$165K', sizeLabel: '$5B', groupKey: 'p', groupLabel: 'Part D', color: 'var(--color-chart-1)' },
          ]}
        />
      </>
    );
    const secondary = Array.from(container.querySelectorAll('span')).find((el) => el.textContent === '$4B Medicaid');
    assert.ok(secondary);
    assert.match(secondary.className, /\btext-info-ink\b/);
    assert.doesNotMatch(secondary.className, /\btext-warn-ink\b/);

    const sizeKeySvg = container.querySelector('[data-bubble-size-key="true"] svg');
    assert.ok(sizeKeySvg);
    assert.ok(sizeKeySvg.getAttribute('viewBox'), 'BubbleSizeKey SVG should carry explicit viewBox');
    assert.ok(Number(sizeKeySvg.getAttribute('height')) >= 66, 'BubbleSizeKey SVG should include top/bottom headroom');
  });

  it('anchors proportional share bars to an explicit percent scale and toggles precedent counts/%', async () => {
    const { ProportionalBarBlock } = await import('../ProportionalBarBlock');
    const { ComparisonChartBlock } = await import('../ComparisonChartBlock');
    const { container } = await renderNode(
      <>
        <ProportionalBarBlock
          title="Budget"
          note="Share"
          items={[{ label: 'Social Security', amountUsd: 1.5e12, valueLabel: '$1.50T', sharePct: 22, sourceLabel: 'CBO', filingRef: '' }]}
        />
        <ComparisonChartBlock
          chart={chartOf(
            [{ label: 'Roberts Court', primaryValue: 15, primaryLabel: '15 decisions', percentValue: 1.2, percentLabel: '1.2% of decisions' }],
            { percentToggle: { countLabel: 'Raw counts', percentLabel: '% of decisions', percentSeriesName: 'Share (%)' } }
          )}
        />
      </>
    );
    assert.ok(container.querySelector('[data-share-scale="0-50"]'));
    const { fireEvent, getByRole } = await import('@testing-library/react');
    fireEvent.click(getByRole(container, 'button', { name: '% of decisions' }));
    assert.match(container.textContent ?? '', /1\.2% of decisions/);
  });

  it('shows omitted-pairs divider and switches justice agreement to a 9x9 matrix', async () => {
    const { RankedBarVisual } = await import('../visualizers/RankedBarVisual');
    const { container, fireEvent, getByRole } = await renderNode(
      <RankedBarVisual
        items={[
          { id: '1', label: 'A and B', value: 90, valueLabel: '90%' },
          { id: '2', label: 'C and D', value: 30, valueLabel: '30%' },
        ]}
        fullBar={100}
        dividerAfterIndex={0}
        dividerLabel="28 middle pairs omitted"
        matrix={{ labels: ['A', 'B'], cells: [[null, 90], [90, null]], caption: 'Agreement matrix' }}
      />
    );
    assert.match(container.querySelector('[data-ranked-divider]')?.textContent ?? '', /28 middle pairs omitted/);
    fireEvent.click(getByRole('button', { name: '2×2 matrix' }));
    assert.ok(container.querySelector('[data-agreement-matrix="true"]'));
    assert.match(container.textContent ?? '', /90%/);
  });

  it('gives a tile the address of the page, so a new tab opens the dashboard', async () => {
    const { container } = await renderShell();
    assert.equal(
      container.querySelector('[aria-label="Key figures"] a')?.getAttribute('href'),
      '#/dashboard/scorecards-and-votes'
    );
  });

  it('reserves no blank space for the summary once figures are on the page', async () => {
    const { screen } = await renderShell();
    assert.doesNotMatch(screen.getByText('Two lines of summary.').closest('p')?.className ?? '', /min-h/);
  });
});
