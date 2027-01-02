import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PUBLISHED_DASHBOARDS } from '../data/dashboardDirectory';
import { SITE_ADDRESS, SITE_INDEPENDENCE_NOTE, SITE_NAME } from '../data/siteName';
import { SISTER_SITES } from '../data/sisterSites';
import type { StaleDataNotice } from '../types/navigation';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../test/domSetup';
import { soFar } from '../utils/congressCalendar';

const originalFetch = globalThis.fetch;

const RELEASE_ID = 'test-release-2026-12-19';

const LIVE_BUDGET = {
  ...PUBLISHED_DASHBOARDS.find((d) => d.id === 'federal-budget'),
  dataSource: 'live',
  cardHeadline: 'FY 2025 federal spending totaled $7.01T',
  updatedDate: 'Dec 19, 2026',
};

const COURT_HEADLINE = 'The Supreme Court changed its own precedent in 278 of 29,270 decisions';
const LIVE_COURT = { ...LIVE_BUDGET, id: 'supreme-court-cases', cardHeadline: COURT_HEADLINE };
const TOPICS_INDEX = {
  releaseId: RELEASE_ID,
  releaseShortId: RELEASE_ID.slice(0, 12),
  updatedDate: '2026-12-19',
  currentCongress: 119,
  priorCongress: 118,
  totalBillsScanned: 423246,
  totalLabeledInScheme: 173906,
  topics: [
    { slug: 'health', name: 'Health', resourceIri: '', totalBills: 19250, currentCongress: 119, currentCongressBills: 1840, priorCongress: 118, priorCongressBills: 1790, congressSpan: '108th–119th Congress', keywords: ['health'] },
    { slug: 'commerce', name: 'Commerce', resourceIri: '', totalBills: 6100, currentCongress: 119, currentCongressBills: 1, priorCongress: 118, priorCongressBills: 0, congressSpan: '108th–119th Congress', keywords: ['commerce'] },
  ],
  excludedNonSchemeLabels: [],
};
const TOPICS_PAYLOAD = { ...TOPICS_INDEX, topCurrentCongress: TOPICS_INDEX.topics };

describe('App', () => {
  let requests: string[] = [];
  let failTopics = false;
  let topicsUpdatedDate = TOPICS_INDEX.updatedDate;
  let staleData: StaleDataNotice | undefined;
  let missingParts: string[] | undefined;

  beforeEach(async () => {
    installTestDom();
    // Pages load their code on demand, which can take over a second on a busy machine
    const { configure } = await import('@testing-library/react');
    configure({ asyncUtilTimeout: 5000 });
    requests = [];
    failTopics = false;
    topicsUpdatedDate = TOPICS_INDEX.updatedDate;
    staleData = undefined;
    missingParts = undefined;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost:3000');
      requests.push(url.host === 'localhost:3000' ? url.pathname : url.host);
      switch (url.pathname) {
        case '/data/topics.json.gz':
          return failTopics
            ? mockJsonResponse({ error: 'down' }, 503)
            : mockJsonResponse({ ...TOPICS_PAYLOAD, updatedDate: topicsUpdatedDate });
        case '/data/insights.json.gz':
          return mockJsonResponse({ releaseId: RELEASE_ID, source: 'live', insights: [LIVE_BUDGET, LIVE_COURT] });
        case '/data/insights/farm-subsidies-and-food-access.json.gz':
          return mockJsonResponse({
            releaseId: RELEASE_ID, source: 'partial',
            insight: {
              ...PUBLISHED_DASHBOARDS.find((d) => d.id === 'farm-subsidies-and-food-access'),
              pending: true, cardHeadline: 'USDA files are pending publication',
            },
          });
        case '/data/insights/federal-budget.json.gz':
          return mockJsonResponse({ releaseId: RELEASE_ID, source: 'live', insight: LIVE_BUDGET, staleData, missingParts });
        case '/data/activity.json.gz':
          return mockJsonResponse({ releaseId: RELEASE_ID, source: 'live', items: [] });
        case '/ddk-catalogs/spicy-regs/current.json':
          return mockJsonResponse({ release_id: RELEASE_ID, release_manifest: { remote_key: 'manifest.json' } });
        case '/manifest.json':
          return mockJsonResponse({
            release_id: RELEASE_ID,
            catalog_artifacts: [{ name: 'catalog.ddk.json', remote_key: 'catalog.ddk.json' }],
            logical_tables: [{ table_name: 'congress_bills', members: [{ url: 'https://data.spicygov.ai/b.parquet', rows: 5, size: 5 }] }],
          });
        default:
          return mockJsonResponse({ error: 'not used', notFound: true }, 404);
      }
    }) as typeof fetch;
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  async function openApp(hash: string) {
    const { render, screen } = await import('@testing-library/react');
    const { default: App } = await import('../App');
    window.location.hash = hash;
    render(<App />);
    return screen;
  }

  it('loads only the record on a record page', async () => {
    const screen = await openApp('#/entity/federal-judge/1388686');
    await screen.findByRole('heading', { level: 1, name: 'Record not found' });
    assert.deepEqual([...new Set(requests)], ['/test/records/federal-judge/1388686']);
  });

  it('loads topic names once the reader types in the search box of a record page', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const screen = await openApp('#/entity/federal-judge/1388686');
    await screen.findByRole('heading', { level: 1, name: 'Record not found' });
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'hea' } });
    await waitFor(() => assert.ok(requests.includes('/data/topics.json.gz')));
  });

  it('loads a directly opened dashboard once, without all the others', async () => {
    const { waitFor } = await import('@testing-library/react');
    await openApp('#/dashboard/federal-budget');
    await waitFor(() =>
      assert.ok(requests.includes('/data/explore/federal-budget.json.gz'), requests.join(' '))
    );
    assert.equal(requests.filter((path) => path === '/data/insights/federal-budget.json.gz').length, 1);
    assert.ok(!requests.includes('/data/insights.json.gz'));
    assert.ok(!requests.includes('/data/activity.json.gz'));
    assert.ok(!requests.includes('/data/trails.json.gz'));
  });

  it('shows the USDA coverage notice after a pending response instead of waiting for figures', async () => {
    const screen = await openApp('#/dashboard/farm-subsidies-and-food-access');
    assert.ok(await screen.findByText(/Farm coverage is limited to federal crop insurance/));
    assert.match(document.body.textContent ?? '', /files are pending publication/);
    assert.ok(screen.getByRole('button', { name: 'Explore Food aid by state' }));
    assert.ok(screen.queryByText(/Loading this dashboard/) === null);
    assert.equal(requests.filter((path) => path === '/data/insights/farm-subsidies-and-food-access.json.gz').length, 1);
  });

  it('says so when a dashboard comes from an earlier release', async () => {
    staleData = { stale: true, asOf: '2026-12-18T09:30:00.000Z', sources: ['the data catalog'] };
    const screen = await openApp('#/dashboard/federal-budget');
    assert.ok(await screen.findByText(/Showing cached catalog data as of Dec 18, 2026/));
  });

  it('names the sources that are missing from a dashboard', async () => {
    missingParts = ['FEC legal matters'];
    const screen = await openApp('#/dashboard/federal-budget');
    assert.ok(
      await screen.findByText(/“FEC legal matters” could not be loaded right now, so its figures/)
    );
  });

  it('puts the finding of a dashboard first under its title and never repeats it', async () => {
    const screen = await openApp('#/dashboard/federal-budget');
    const finding = await screen.findByText(/federal spending totaled \$7\.01T/);
    const heading = screen.getByRole('heading', { level: 1 });
    const lead = finding.closest('[data-lead-insight="true"]');
    assert.ok(lead);
    const main = heading.closest('main') ?? document.body;
    const texts = Array.from(main.querySelectorAll('p')).filter(
      (p) => heading.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING
    );
    assert.ok(texts[0] === lead, texts[0]?.textContent ?? 'no text');
    assert.equal((main.textContent ?? '').split('federal spending totaled').length - 1, 1);
  });

  it('leaves out the update date of the topics page when the source gives none', async () => {
    topicsUpdatedDate = '';
    const screen = await openApp('#/topics');
    await screen.findByText(/Health has the most bills/);
    assert.match(document.body.textContent ?? '', /Source: Congress\.gov bill records/);
    assert.doesNotMatch(document.body.textContent ?? '', /Updated/);
  });

  it('shows a failed topics load on the home page and recovers on Try again', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    failTopics = true;
    const screen = await openApp('#/');
    const alert = (await screen.findByText('Policy areas are temporarily unavailable')).closest('[role="alert"]');
    failTopics = false;
    fireEvent.click(alert?.querySelector('button') as HTMLButtonElement);
    await waitFor(() => {
      const cards = document.querySelectorAll('[data-home-topic-card="true"]');
      assert.equal(cards.length, 2);
    });
  });

  it('leads the home page with search, an example, dashboards and own questions, and leaves recent activity to its page', async () => {
    const screen = await openApp('#/');
    await screen.findByText('Health');
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    assert.deepEqual(headings.slice(0, 4), ['How does Eli Lilly make its case in Washington?', 'Example dashboards', 'Ask your own questions', 'Most active policy areas']);
    assert.ok(!headings.includes('Recent activity'));
    assert.equal(new Set(headings).size, headings.length, 'two sections share a name');
    assert.ok(screen.getAllByRole('link', { name: 'Recent activity' }).length > 0);
  });

  it('asks home page questions that current figures answer, without repeating a figure shown above', async () => {
    const { within } = await import('@testing-library/react');
    const screen = await openApp('#/');
    const questions = within(screen.getByTestId('next-questions'));
    assert.ok(await questions.findByText(COURT_HEADLINE));
    assert.ok(!questions.queryByText('FY 2025 federal spending totaled $7.01T'));
  });

  it('puts live findings on the dashboard cards', async () => {
    const screen = await openApp('#/dashboards');
    const headline = await screen.findByText('FY 2025 federal spending totaled $7.01T');
    assert.equal(headline.closest('a')?.getAttribute('href'), '#/dashboard/federal-budget');
    assert.ok(screen.queryByText('Largest group') === null);
    const farm = screen.getByRole('heading', { name: 'Federal crop insurance and food aid' }).closest('a');
    assert.ok(farm);
    assert.match(farm.textContent ?? '', /Farm coverage is limited to federal crop insurance/);
    assert.doesNotMatch(farm.textContent ?? '', /Agriculture Risk Coverage/);
    assert.ok(farm.querySelector('a, button, [role="note"], [aria-live]') === null);
  });

  it('moves focus to a dashboard group and keeps it in the address', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const screen = await openApp('#/dashboards');
    fireEvent.click(await screen.findByRole('link', { name: /Agencies, rules & health care/ }));
    assert.equal(window.location.hash, '#/dashboards?group=agencies-rules-and-health');
    assert.equal(document.activeElement?.id, 'group-agencies-rules-and-health');
  });

  it('leads the topics page with a finding, plain source names and a bar for each area', async () => {
    const screen = await openApp('#/topics');
    assert.ok(
      await screen.findByText(new RegExp(`Health has the most bills in the 119th Congress${soFar(119)}, 1,840`))
    );
    assert.ok(screen.getByText(`1,840 bills in the 119th Congress${soFar(119)}, 1,790 in all of the 118th`));
    const text = document.body.textContent ?? '';
    assert.match(text, /Source: Congress\.gov bill records/);
    assert.doesNotMatch(text, /congress_bills/);
    const [longest] = document.querySelectorAll<HTMLElement>('[data-topic-bar="true"]');
    assert.equal(longest.style.width, '100%');
  });

  it('opens an About page from the footer that says the same as the footer', async () => {
    const { within } = await import('@testing-library/react');
    const screen = await openApp('#/about');
    // The loading placeholder has the same heading, so this waits for a link of the page itself.
    await screen.findByRole('link', { name: 'Sources page' });
    assert.ok(screen.getByRole('heading', { level: 1, name: 'About' }));
    assert.equal(document.title, `About · ${SITE_NAME}`);
    const footer = screen.getByRole('contentinfo');
    const about = screen.getByRole('main');
    const entities = within(footer).getByRole('link', { name: 'Connections' });
    assert.ok(entities.getAttribute('href') === '#/entities' && !entities.hasAttribute('target'));
    const related = within(footer).getByRole('navigation', { name: 'Sister projects' });
    const sites = within(related).getAllByRole('link') as HTMLAnchorElement[];
    assert.deepEqual(sites.map((link) => link.href), Object.values(SISTER_SITES).map((site) => site.url));
    assert.ok(
      sites.every(
        (link) =>
          (link.origin !== new URL(SITE_ADDRESS).origin || link.pathname.startsWith('/rules/')) &&
          link.target === '_blank'
      )
    );
    assert.equal(within(footer).getByRole('link', { name: 'About' }).getAttribute('href'), '#/about');
    for (const part of [about, footer]) {
      assert.ok(part.textContent?.includes(SITE_INDEPENDENCE_NOTE));
      const report = within(part).getByRole('link', { name: /^Report a mistake/ });
      assert.equal(report.getAttribute('href'), part === footer ? '#/report?from=%23%2Fabout' : '#/report');
    }
    assert.equal(within(about).getByRole('link', { name: 'Sources page' }).getAttribute('href'), '#/sources');
    assert.ok(!document.querySelector('header [aria-current="page"]'));
  });

  it('leads from About to the AI guide, which has its own address and title', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const screen = await openApp('#/about');
    const link = await screen.findByRole('link', { name: 'Read the AI guide' });
    assert.equal(link.getAttribute('href'), '#/about/use-ai');
    window.location.hash = '#/about/use-ai';
    fireEvent(window, new window.Event('hashchange'));
    await screen.findByRole('heading', { level: 2, name: 'Easiest: have AI explain a page' });
    assert.ok(screen.getByRole('heading', { level: 1, name: `How to use AI with ${SITE_NAME}` }));
    assert.equal(document.title, `How to use AI with ${SITE_NAME} · ${SITE_NAME}`);
  });

  it('never shows the release hash, in text or in a tooltip', async () => {
    const screen = await openApp('#/');
    await screen.findByText('Health');
    await new Promise((resolve) => setTimeout(resolve, 50));
    const tooltips = Array.from(document.querySelectorAll('[title]')).map((el) => el.getAttribute('title'));
    assert.doesNotMatch([document.body.textContent, ...tooltips].join(' '), /test-release/);
  });
});
