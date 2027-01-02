import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type {
  CrsTopicsIndexPayload,
  CrsTopicSummary,
  InsightDashboard,
} from '../../types/entities';
import { CONSULTING_NAME } from '../../data/siteName';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { HomeCatalogAccessStrip } from './HomeCatalogAccessStrip';
import { HomeDashboardsSection } from './HomeDashboardsSection';
import { HomeHeroSection } from './HomeHeroSection';
import { HomeOnePlaceExample } from './HomeOnePlaceExample';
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
    const group = screen.getByRole('group', { name: 'Filter dashboards by category' });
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
    assert.equal(links.length, 8);
    for (const link of links) {
      assert.doesNotMatch(decodeURIComponent(link.getAttribute('href') ?? ''), /\/org:/);
    }
  });

  it('labels the search examples in words everyone can see', async () => {
    const { screen } = await import('@testing-library/react');
    await renderHero(390);
    assert.ok(screen.getByText('Try an example:').closest('.sr-only') === null);
  });

  it('offers Export & connect before data tables and omits paid consulting pitches from Home', async () => {
    const { render } = await import('@testing-library/react');
    const { container } = render(<HomeCatalogAccessStrip liveDdkIndex={null} />);
    const text = container.textContent ?? '';
    const [exportIdx, tablesIdx] = ['Export & connect', 'Get the full data tables'].map(
      (part) => text.indexOf(part)
    );
    assert.ok(exportIdx >= 0 && exportIdx < tablesIdx, text);
    assert.equal(text.includes(CONSULTING_NAME), false, 'Home must not pitch paid consulting');
  });

  it('deep-links New here directly to the how-to-use section with non-gov disclosure', async () => {
    const { screen } = await import('@testing-library/react');
    const { container } = await renderHero(1280);
    const guideLink = screen.getByRole('link', { name: /New here\?/ });
    assert.equal(guideLink.getAttribute('href'), '#/about?section=how-to-use');
    assert.match(container.textContent ?? '', /not a U\.S\. government site/i);
  });

  it('explains data access without catalog jargon or release hashes', async () => {
    const { render } = await import('@testing-library/react');
    const { container } = render(<HomeCatalogAccessStrip liveDdkIndex={null} />);
    const text = container.textContent ?? '';
    assert.match(text, /Ask your own questions/);
    assert.doesNotMatch(text, /pointer|Iceberg|\bMCP\b|Catalog JSON/);
  });

  it('answers one question from four sources and links to the page that holds them all', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { container } = render(<HomeOnePlaceExample />);
    assert.equal(container.querySelectorAll('dt').length, 4);
    const href = screen.getByRole('link', { name: /Eli Lilly’s page/ }).getAttribute('href') ?? '';
    assert.equal(decodeURIComponent(href), '#/entity/corporate-family/cik:0000059478');
  });
});
