import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { LiveSearchMatch } from '../../types/entities';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';

const RAYTHEON_MATCHES: LiveSearchMatch[] = [
  {
    key: 'org:1',
    archetype: 'corporate-family',
    archetypeLabel: 'Company',
    engineGroup: 'organizations',
    title: 'Raytheon Company',
    subtitle: 'Federal contractor (SAM.gov) · UEI MYA7PT4VMGS8 · MA',
    catalog: 'spicyentities',
  },
  {
    key: 'org:2',
    archetype: 'corporate-family',
    archetypeLabel: 'Company',
    engineGroup: 'organizations',
    title: 'Raytheon Company',
    subtitle: 'Federal contractor (SAM.gov) · UEI DK77NFABWLX7 · TX',
    catalog: 'spicyentities',
  },
  {
    key: 'org:3',
    archetype: 'corporate-family',
    archetypeLabel: 'Company',
    engineGroup: 'organizations',
    title: 'Raytheon Company',
    subtitle: 'Federal contractor (SAM.gov) · UEI HEBCLD22EJD1 · AZ',
    catalog: 'spicyentities',
  },
];

describe('SearchDirectoryMatchesSection duplicate corporate grouping (L5)', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('groups identical-name corporate-family registrations into one expandable card without claiming identity', async () => {
    const { render, fireEvent, screen } = await import('@testing-library/react');
    const { SearchDirectoryMatchesSection } = await import('./SearchDirectoryMatchesSection');

    const opened: string[] = [];
    render(
      <SearchDirectoryMatchesSection
        query="acme"
        liveMatches={RAYTHEON_MATCHES}
        filteredLiveMatches={RAYTHEON_MATCHES}
        paginatedLiveMatches={RAYTHEON_MATCHES}
        totalDirectoryMatches={3}
        matchTypeBuckets={[]}
        activeTypeFilter="all"
        onSelectTypeFilter={() => undefined}
        onShowMore={() => undefined}
        onOpenArchetype={(_arch, key) => opened.push(key)}
      />
    );

    // One grouped card initially, individual UEIs hidden until expanded
    assert.equal(screen.getAllByText('Raytheon Company').length, 1);
    assert.ok(screen.getByText(/3 separate registrations share this name \(not confirmed as the same legal entity\)/i));
    assert.ok(screen.queryByText(/MYA7PT4VMGS8/) === null);

    const toggle = screen.getByRole('button', { name: /View all 3 registrations/i });
    fireEvent.click(toggle);

    assert.ok(screen.getByText(/MYA7PT4VMGS8/));
    assert.ok(screen.getByText(/DK77NFABWLX7/));
    assert.ok(screen.getByText(/HEBCLD22EJD1/));

    fireEvent.click(screen.getAllByText('Open registration →')[1]);
    assert.equal(opened[0], 'org:2');

    fireEvent.click(screen.getByRole('button', { name: /Hide registrations/i }));
    assert.ok(screen.queryByText(/MYA7PT4VMGS8/) === null);
  });
});

describe('SearchDirectoryMatchesSection linked records', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  async function renderMatches(matches: LiveSearchMatch[]) {
    const { render } = await import('@testing-library/react');
    const { SearchDirectoryMatchesSection } = await import('./SearchDirectoryMatchesSection');
    return render(
      <SearchDirectoryMatchesSection
        query="acme"
        liveMatches={matches}
        filteredLiveMatches={matches}
        paginatedLiveMatches={matches}
        totalDirectoryMatches={matches.length}
        matchTypeBuckets={[]}
        activeTypeFilter="all"
        onSelectTypeFilter={() => undefined}
        onShowMore={() => undefined}
        onOpenArchetype={() => undefined}
      />
    );
  }

  it('keeps SAM.gov registrations rolled up under a company that shares its name', async () => {
    const { fireEvent, screen } = await import('@testing-library/react');
    const [samRegistration] = RAYTHEON_MATCHES;
    const secFiler: LiveSearchMatch = {
      ...samRegistration,
      key: 'org:sec',
      subtitle: 'SEC filer · CIK 0000101829',
      groupedSamRegistrations: [samRegistration, RAYTHEON_MATCHES[1]],
    };
    const lobbyingClient: LiveSearchMatch = {
      ...samRegistration,
      key: 'org:lda',
      subtitle: 'Lobbying client · VA',
    };
    await renderMatches([secFiler, lobbyingClient]);

    fireEvent.click(screen.getByRole('button', { name: /View all 4 registrations/ }));
    assert.ok(screen.getByText(/CIK 0000101829/));
    assert.ok(screen.getByText(/Lobbying client/));
    assert.ok(screen.getByText(/MYA7PT4VMGS8/));
    assert.ok(screen.getByText(/DK77NFABWLX7/));
  });

  it('links a law to its enacted bill with a separate link', async () => {
    const { screen } = await import('@testing-library/react');
    const law: LiveSearchMatch = {
      key: 'Inflation Reduction Act',
      archetype: 'popular-act',
      archetypeLabel: 'Law',
      engineGroup: 'legal-policy',
      title: 'Inflation Reduction Act',
      subtitle: 'Public Law 117-169',
      catalog: 'refspec',
      relatedLabel: 'Also view enacted bill H.R. 5376 (117th Congress)',
      relatedHref: '#/entity/bill-diff/117-hr-5376',
    };
    await renderMatches([law]);
    const billLink = screen.getByRole('link', { name: law.relatedLabel });
    assert.equal(billLink.getAttribute('href'), law.relatedHref);
    assert.ok(billLink.parentElement?.closest('a') === null);
    assert.equal(screen.getAllByRole('link').length, 2);
  });

  it('opens a match inside this site in place, and says why it matched', async () => {
    const { screen } = await import('@testing-library/react');
    const [company] = RAYTHEON_MATCHES;
    await renderMatches([
      {
        ...company,
        key: 'drug:humira',
        title: 'Humira',
        externalUrl: '#/dashboard/medicare-medicaid-drugs?q=Humira',
        externalLabel: 'Open drug spending',
        matchReason: 'Brand name of a drug in Medicare spending data',
      },
    ]);
    const link = screen.getByRole('link', { name: /Humira/ });
    assert.equal(link.getAttribute('href'), '#/dashboard/medicare-medicaid-drugs?q=Humira');
    assert.equal(link.getAttribute('target'), null);
    assert.match(link.textContent ?? '', /Open drug spending/);
    assert.equal(
      document.querySelector('[data-match-reason]')?.textContent,
      'Why it matched: Brand name of a drug in Medicare spending data'
    );
  });
});
