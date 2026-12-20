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
