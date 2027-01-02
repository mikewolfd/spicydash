import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { InsightDashboard, LiveActivityItem } from '../types/entities';
import { installTestDom, uninstallTestDom } from '../test/domSetup';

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

describe('Recent activity rows', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('writes case names in normal capitals and links them to the case profile', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { ActivityRow } = await import('./ActivityRow');
    const { rerender } = render(
      <ActivityRow item={buildItem({ targetArchetype: 'court-case', targetKey: '2025-028' })} insightsById={new Map()} />
    );
    const link = screen.getByRole('link', {
      name: 'National Republican Senatorial Committee v. Federal Election Commission',
    });
    assert.equal(link.getAttribute('href'), '#/entity/court-case/2025-028');

    const review = buildItem({
      id: 'oira-2137-ZA13',
      stream: 'rulemaking',
      ddkTable: 'oira_reviews',
      title: 'STATEMENT OF ENFORCEMENT POLICY ON PIPELINE SAFETY MANAGEMENT SYSTEMS',
    });
    rerender(<ActivityRow item={review} insightsById={new Map()} />);
    assert.ok(
      screen.getByText('Statement of Enforcement Policy on Pipeline Safety Management Systems')
    );
  });

  it('opens the table of the related dashboard that holds the record', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { ActivityRow } = await import('./ActivityRow');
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
      targetInsightId: 'federal-budget',
      targetExplorer: { tab: 'reports' },
    };
    // The row only checks that the dashboard is loaded; its title comes from the directory.
    const budget = { id: 'federal-budget', title: 'Federal budget' } as InsightDashboard;
    render(<ActivityRow item={report} insightsById={new Map([['federal-budget', budget]])} />);
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    assert.ok(hrefs.includes(`#/dashboard/${'federal-budget'}?tab=reports`), hrefs.join(' '));
  });

  it('opens the bill that a White House statement is about, with the statement beside it', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { ActivityRow } = await import('./ActivityRow');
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
    render(<ActivityRow item={statement} insightsById={new Map()} />);
    const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    assert.deepEqual(links, ['#/entity/bill-diff/119-hr-1', 'https://www.whitehouse.gov/statement.pdf']);
  });

  it('labels Senate nominations as Nomination with an outcome badge and zero literal middots', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { ActivityRow } = await import('./ActivityRow');
    const nomination = buildItem({
      id: '119-senate-2-5',
      stream: 'legislation',
      ddkTable: 'senate_roll_calls',
      title: 'On the Nomination: Jane Doe to be Ambassador',
      outcome: 'Confirmed 51-47',
      plainDetail: 'United States Senate',
    });
    const { container } = render(<ActivityRow item={nomination} insightsById={new Map()} />);
    assert.ok(screen.getByText('Nomination'));
    const badge = screen.getByText('Confirmed 51-47').closest('[data-status-tone]');
    assert.equal(badge?.getAttribute('data-status-tone'), 'live');
    assert.equal(container.querySelector('time')?.textContent, 'Jun 30, 2026');
    assert.ok(!container.textContent?.includes('· ·'));
  });
});
