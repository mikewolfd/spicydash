import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';

describe('AgencyHistorySection', () => {
  beforeEach(() => installTestDom());
  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('links every other name to its page, and each change to its record', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { AgencyHistorySection } = await import('./AgencyHistorySection');
    render(
      <AgencyHistorySection
        agencyKey="b"
        history={{
          periods: [
            { agencies: [{ name: 'Old Service', shortName: 'OS', key: 'a' }] },
            { since: '2010-06-18', agencies: [{ name: 'New Bureau', shortName: 'NB', key: 'b' }] },
          ],
          changes: [{ date: '2010-06-18', from: ['Old Service'], to: ['New Bureau'], record: { citation: '75 FR 61051', url: 'https://www.govinfo.gov/x' } }],
        }}
      />
    );
    assert.match(screen.getByRole('link', { name: 'Old Service' }).getAttribute('href') ?? '', /federal-agency/);
    assert.ok(screen.queryByRole('link', { name: 'New Bureau' }) === null);
    assert.equal(screen.getByRole('link', { name: /75 FR 61051/ }).getAttribute('href'), 'https://www.govinfo.gov/x');
    const text = document.body.textContent ?? '';
    for (const words of ['Before Jun 18, 2010', 'From Jun 18, 2010', 'The work of the Old Service passed to the New Bureau', 'This page']) {
      assert.ok(text.includes(words), words);
    }
  });
});
