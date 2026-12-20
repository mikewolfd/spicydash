import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { GlossaryPageProvider, GlossaryText, TermDef } from './TermDef';

describe('TermDef and GlossaryText', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('opens definition popover on click and closes on Escape', async () => {
    const { fireEvent, render } = await import('@testing-library/react');
    const { getByRole, queryByRole } = render(
      <GlossaryPageProvider>
        <p>
          Reviewed by <TermDef term="OIRA" /> before publication.
        </p>
      </GlossaryPageProvider>
    );

    const trigger = getByRole('button', { name: /OIRA/ });
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.ok(queryByRole('region') === null);

    fireEvent.click(trigger);
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    const region = queryByRole('region', { name: /Definition of OIRA/ });
    assert.ok(region !== null);
    assert.match(region.textContent ?? '', /Office of Information and Regulatory Affairs/i);

    fireEvent.keyDown(document, { key: 'Escape' });
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.ok(queryByRole('region') === null);
  });

  it('wraps only the first visible use of a glossary term per page', async () => {
    const { render } = await import('@testing-library/react');
    const { getAllByRole, container } = render(
      <GlossaryPageProvider>
        <p>
          <GlossaryText text="OIRA reviews rules. Later, OIRA sends them back." />
        </p>
        <p>
          <GlossaryText text="Another mention of OIRA in the next paragraph." />
        </p>
      </GlossaryPageProvider>
    );

    const triggers = getAllByRole('button', { name: /OIRA/ });
    assert.equal(triggers.length, 1);
    assert.match(container.textContent ?? '', /Another mention of OIRA/);
  });
});
