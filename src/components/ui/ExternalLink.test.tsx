import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { ExternalLink } from './ExternalLink';

describe('ExternalLink', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('renders target=_blank, rel=noopener noreferrer, icon, and sr-only new-tab text', async () => {
    const { render } = await import('@testing-library/react');
    const { getByRole } = render(
      <ExternalLink
        href="https://www.congress.gov/bill/119th-congress/house-bill/1"
        label="Congress.gov"
        variant="secondary"
      />
    );
    const link = getByRole('link');
    assert.equal(link.getAttribute('target'), '_blank');
    assert.equal(link.getAttribute('rel'), 'noopener noreferrer');
    assert.match(link.textContent ?? '', /Congress\.gov/);
    assert.match(link.textContent ?? '', /\(opens in new tab\)/);
    assert.doesNotMatch(link.className, /\bbg-accent\b/);
    const svg = link.querySelector('svg');
    assert.ok(svg !== null);
    assert.equal(svg.getAttribute('aria-hidden'), 'true');
  });

  it('rejects non-http(s) protocols', async () => {
    const { render } = await import('@testing-library/react');
    const { container } = render(<ExternalLink href="javascript:alert(1)" label="Bad" />);
    assert.equal(container.querySelector('a'), null);
  });

  it('uses the given label when the visible text is inside an element', async () => {
    const { render } = await import('@testing-library/react');
    const { getByRole } = render(
      <ExternalLink
        href="https://www.congress.gov/nomination/119th-congress/24"
        variant="plain"
        ariaLabel="View Presidential Nomination PN24 (119th Congress) on Congress.gov"
      >
        <span>Presidential Nomination PN24 (119th Congress)</span>
      </ExternalLink>
    );
    assert.equal(
      getByRole('link').getAttribute('aria-label'),
      'View Presidential Nomination PN24 (119th Congress) on Congress.gov (opens in new tab)'
    );
  });

  it('keeps the visible text as the name when the label does not contain it', async () => {
    const { render } = await import('@testing-library/react');
    const { getByRole } = render(
      <ExternalLink
        href="https://www.gao.gov/products/gao-27-108107"
        ariaLabel="Read GAO-27-108107 on GAO.gov"
      >
        <span>Defense Health Care</span>
      </ExternalLink>
    );
    assert.equal(getByRole('link').getAttribute('aria-label'), null);
    assert.match(getByRole('link').textContent ?? '', /Defense Health Care/);
  });
});
