import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type {
  CrsTopicsIndexPayload,
  CrsTopicSummary,
  InsightDashboard,
  LiveActivityFeedPayload,
  LiveActivityItem,
} from '../../types/entities';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { HomeActivityFeedSection } from './HomeActivityFeedSection';
import { HomeCatalogAccessStrip } from './HomeCatalogAccessStrip';
import { HomeDashboardsSection } from './HomeDashboardsSection';
import { HomeHeroSection } from './HomeHeroSection';
import { HomeTopicsSection } from './HomeTopicsSection';

const noop = () => undefined;

const BUDGET_INSIGHT: InsightDashboard = {
  id: 'federal-budget',
  pillar: 'fiscal',
  kicker: 'Spending',
  accentClass: 'text-ink-secondary',
  title: 'Federal budget',
  cardHeadline: 'FY 2025 federal spending totaled $7.01T',
  cardSummary: 'Text from the API',
  cardStats: [],
  updatedDate: '2026-12-19',
  plainSummary: '',
  takeaways: [],
  stafferBrief: '',
  stats: [],
  comparisonChart: {
    id: 'budget-chart',
    title: 'Budget',
    subtitle: '',
    primarySeriesName: 'Outlays',
    unit: 'usd',
    points: [],
  },
  tables: [],
  relatedRecordIds: [],
  ddkTables: [{ tableName: 'cbo_historical_budget', plainRole: 'Budget history', filterHint: '' }],
  searchKeywords: [],
  dataSource: 'live',
};

function buildItem(patch: Partial<LiveActivityItem>): LiveActivityItem {
  return {
    id: 'scdb-2025-028',
    date: '2026-06-30',
    branch: 'judicial',
    stream: 'courts',
    title: 'NATIONAL REPUBLICAN SENATORIAL COMMITTEE v. FEDERAL ELECTION COMMISSION',
    entityName: 'U.S. Supreme Court',
    entitySubtitle: 'OT 2025',
    outcome: '6-3 vote',
    tone: 'neutral',
    plainDetail: 'U.S. Supreme Court · OT 2025 · 6-3 vote',
    stafferCitation: '',
    ddkTable: 'scdb_cases',
    ...patch,
  };
}

function buildFeed(items: LiveActivityItem[]): LiveActivityFeedPayload {
  return {
    releaseId: 'release',
    releaseShortId: 'release',
    computedAt: '2026-12-22T00:00:00Z',
    source: 'live',
    windowStart: '2026-06-25',
    windowEnd: '2026-12-22',
    windowDays: 180,
    excludedOlderCount: 0,
    sampledScopeNote: 'Sampled filings.',
    items,
  };
}

function buildTopic(name: string, bills: number): CrsTopicSummary {
  return {
    slug: name.toLowerCase(),
    name,
    definition: '',
    totalBills: bills * 10,
    currentCongressBills: bills,
    currentCongress: 121,
  } as CrsTopicSummary;
}

async function renderDashboards(insights: InsightDashboard[]) {
  const { render } = await import('@testing-library/react');
  return render(
    <HomeDashboardsSection
      insights={insights}
      insightsLoading={false}
      insightsError={null}
      failedInsightCount={0}
      onRetryInsights={noop}
      showAllInsights
      onChangeShowAllInsights={noop}
      onOpenInsight={noop}
      onOpenAiDialog={noop}
      aiTriggerRef={{ current: null }}
    />
  );
}

async function renderFeed(
  items: LiveActivityItem[],
  activeStream: 'all' | 'money' = 'all'
) {
  const { render } = await import('@testing-library/react');
  return render(
    <HomeActivityFeedSection
      insights={[]}
      activityFeed={buildFeed(items)}
      activityLoading={false}
      activityError={null}
      onRetryActivity={noop}
      activeStream={activeStream}
      onChangeStream={noop}
      showAllFeed={false}
      onChangeShowAllFeed={noop}
    />
  );
}

async function renderHero(width: number) {
  installTestDom().happyDOM.setViewport({ width, height: 844 });
  const { render } = await import('@testing-library/react');
  return render(
    <HomeHeroSection
      query=""
      onQueryChange={noop}
      onSubmitSearch={noop}
      onOpenInsight={noop}
      onOpenTopic={noop}
      onOpenArchetype={noop}
      insights={[]}
    />
  );
}

describe('Home sections', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    installTestDom().happyDOM.setViewport({ width: 1024, height: 768 });
    uninstallTestDom();
  });

  it('shows the computed finding on a dashboard card in place of the general description', async () => {
    const { container } = await renderDashboards([BUDGET_INSIGHT]);
    const card = container.querySelector('a[href="#/dashboard/federal-budget"]');
    const text = card?.textContent ?? '';
    assert.match(text, /FY 2025 federal spending totaled \$7\.01T/);
    assert.doesNotMatch(text, /See how much the federal government/);
  });

  it('shows no finding on cards whose data has not loaded', async () => {
    const { container } = await renderDashboards([]);
    assert.ok(container.querySelectorAll('a[href^="#/dashboard/"]').length >= 26);
    assert.equal(container.querySelectorAll('[data-card-insight]').length, 0);
  });

  it('keeps the chosen dashboard group in the URL and restores it', async () => {
    const { cleanup, fireEvent, screen } = await import('@testing-library/react');
    await renderDashboards([]);
    const group = screen.getByRole('group', { name: 'Filter dashboards by group' });
    const chip = group.querySelectorAll('button')[1];
    const label = chip.textContent ?? '';
    fireEvent.click(chip);
    assert.match(window.location.hash, /tb_home_group=/);

    cleanup();
    await renderDashboards([]);
    assert.equal(
      screen.getByRole('button', { name: label }).getAttribute('aria-pressed'),
      'true'
    );
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    assert.doesNotMatch(window.location.hash, /tb_home_group=/);
  });

  it('offers only activity categories that have items', async () => {
    const { container } = await renderFeed([
      buildItem({}),
      buildItem({ id: 'gao-1', stream: 'oversight', title: 'Navy Submarine Programs' }),
    ]);
    const options = [...container.querySelectorAll('option')].map((o) => o.textContent);
    assert.deepEqual(options, ['All', 'Courts', 'Oversight']);
  });

  it('keeps an empty category visible while it is the active filter', async () => {
    const { container } = await renderFeed([buildItem({})], 'money');
    const options = [...container.querySelectorAll('option')].map((o) => o.textContent);
    assert.deepEqual(options, ['All', 'Courts', 'Money']);
  });

  it('writes case names in normal capitals and links them to the case profile', async () => {
    const { screen } = await import('@testing-library/react');
    await renderFeed([
      buildItem({ targetArchetype: 'court-case', targetKey: '2025-028' }),
      buildItem({
        id: 'oira-2137-ZA13',
        stream: 'rulemaking',
        ddkTable: 'oira_reviews',
        title: 'STATEMENT OF ENFORCEMENT POLICY ON PIPELINE SAFETY MANAGEMENT SYSTEMS',
      }),
    ]);
    const link = screen.getByRole('link', {
      name: 'National Republican Senatorial Committee v. Federal Election Commission',
    });
    assert.equal(link.getAttribute('href'), '#/entity/court-case/2025-028');
    assert.ok(
      screen.getByText('Statement of Enforcement Policy on Pipeline Safety Management Systems')
    );
  });

  it('opens the table of the related dashboard that holds the record', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { HomeActivityRow } = await import('./HomeActivityRow');
    const report: LiveActivityItem = {
      id: 'crpt-119hrpt412',
      date: '2026-12-10',
      branch: 'legislative',
      stream: 'legislation',
      title: 'Activities of the Committee on Agriculture',
      entityName: 'Committee on Agriculture',
      entitySubtitle: '',
      outcome: '',
      tone: 'neutral',
      plainDetail: 'Committee activity report',
      stafferCitation: '',
      ddkTable: 'house_activity_reports',
      targetInsightId: BUDGET_INSIGHT.id,
      targetExplorer: { tab: 'reports' },
    };
    render(<HomeActivityRow item={report} insightsById={new Map([[BUDGET_INSIGHT.id, BUDGET_INSIGHT]])} />);
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    assert.ok(hrefs.includes(`#/dashboard/${BUDGET_INSIGHT.id}?tab=reports`), hrefs.join(' '));
  });

  it('opens the bill that a White House statement is about, with the statement beside it', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { HomeActivityRow } = await import('./HomeActivityRow');
    const statement: LiveActivityItem = {
      id: 'sap-1',
      date: '2026-12-10',
      branch: 'executive',
      stream: 'legislation',
      title: 'Statement on H.R. 1',
      entityName: 'Trump administration',
      entitySubtitle: 'White House statement on a bill',
      outcome: '',
      tone: 'neutral',
      plainDetail: '119th Congress',
      stafferCitation: '',
      ddkTable: 'administration_policy_statements',
      relatedRecord: { archetype: 'bill-diff', key: '119-hr-1', label: 'H.R. 1 (119th Congress)' },
      externalUrl: 'https://www.whitehouse.gov/statement.pdf',
      externalLabel: 'Source PDF',
    };
    render(<HomeActivityRow item={statement} insightsById={new Map()} />);
    const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    assert.deepEqual(links, ['#/entity/bill-diff/119-hr-1', 'https://www.whitehouse.gov/statement.pdf']);
  });

  it('says so when policy areas fail to load and offers a retry', async () => {
    const { fireEvent, render, screen } = await import('@testing-library/react');
    let retries = 0;
    const { rerender } = render(
      <HomeTopicsSection
        topicsIndex={null}
        loading={false}
        error="The policy area list did not load."
        onRetry={() => {
          retries += 1;
        }}
      />
    );
    assert.match(screen.getByRole('alert').textContent ?? '', /temporarily unavailable/);
    fireEvent.click(screen.getByRole('button', { name: 'Retry policy areas' }));
    assert.equal(retries, 1);

    rerender(<HomeTopicsSection topicsIndex={null} loading />);
    assert.ok(screen.queryByRole('alert') === null);
  });

  it('describes the loaded policy areas with counts and ordinals from the data', async () => {
    const { render, screen } = await import('@testing-library/react');
    const topics = [buildTopic('Health', 1204), buildTopic('Taxation', 988)];
    const index: CrsTopicsIndexPayload = {
      releaseId: 'release',
      releaseShortId: 'release',
      updatedDate: 'Dec 19, 2026',
      currentCongress: 121,
      priorCongress: 120,
      totalBillsScanned: 1,
      totalLabeledInScheme: 1,
      topics,
      topCurrentCongress: topics,
      excludedNonSchemeLabels: [],
    };
    render(<HomeTopicsSection topicsIndex={index} loading={false} />);
    assert.ok(screen.getByText(/^The 2 official subject areas .* 121st Congress/));
    assert.ok(screen.getByText('1,204 bills in the 121st Congress'));
    assert.ok(screen.getByText('All 2 topics'));
  });

  it('adds the engraving on desktop only, so phones never download it', async () => {
    const phone = await renderHero(390);
    assert.equal(phone.container.querySelectorAll('img').length, 0);
    phone.unmount();

    const desktop = await renderHero(1280);
    const src = desktop.container.querySelector('img')?.getAttribute('src') ?? '';
    const bytes = fs.statSync(fileURLToPath(src)).size;
    assert.ok(bytes < 100_000, `engraving is ${bytes} bytes`);
  });

  it('points search examples at published identifiers, not ids the catalog generates', async () => {
    const { screen } = await import('@testing-library/react');
    await renderHero(390);
    const links = screen.getByRole('group', { name: 'Try an example:' }).querySelectorAll('a');
    assert.equal(links.length, 7);
    for (const link of links) {
      assert.doesNotMatch(decodeURIComponent(link.getAttribute('href') ?? ''), /\/org:/);
    }
  });

  it('labels the search examples in words everyone can see', async () => {
    const { screen } = await import('@testing-library/react');
    await renderHero(390);
    assert.ok(screen.getByText('Try an example:').closest('.sr-only') === null);
  });

  it('explains data access without catalog jargon or release hashes', async () => {
    const { render } = await import('@testing-library/react');
    const { container } = render(<HomeCatalogAccessStrip liveDdkIndex={null} />);
    const text = container.textContent ?? '';
    assert.match(text, /For developers and researchers/);
    assert.doesNotMatch(text, /pointer|Iceberg|\bMCP\b|Catalog JSON/);
  });
});
