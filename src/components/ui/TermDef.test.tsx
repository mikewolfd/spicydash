import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { useState } from 'react';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import {
  computePanelShift,
  GlossaryPageProvider,
  GlossaryText,
  TermDef,
} from './TermDef';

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

  it('keeps a definition when only the section around it updates', async () => {
    const { fireEvent, render } = await import('@testing-library/react');
    function RulesSection() {
      const [expanded, setExpanded] = useState(false);
      return (
        <section>
          <button type="button" onClick={() => setExpanded((open) => !open)}>
            {expanded ? 'Show less' : 'Show more'}
          </button>
          <GlossaryText text="OIRA is reviewing 214 rules." />
        </section>
      );
    }
    const { getByRole, getAllByRole } = render(
      <GlossaryPageProvider>
        <RulesSection />
        <GlossaryText text="OIRA meetings are listed below." />
      </GlossaryPageProvider>
    );

    fireEvent.click(getByRole('button', { name: 'Show more' }));
    fireEvent.click(getByRole('button', { name: 'Show less' }));

    const definitions = getAllByRole('button', { name: /^OIRA:/ });
    assert.equal(definitions.length, 1);
    assert.match(definitions[0].closest('section')?.textContent ?? '', /214 rules/);
  });

  it('moves the definition to the next mention when the first one leaves the page', async () => {
    const { fireEvent, render } = await import('@testing-library/react');
    function Page() {
      const [tab, setTab] = useState<'rules' | 'meetings'>('rules');
      return (
        <GlossaryPageProvider resetKey="agency">
          <button type="button" onClick={() => setTab('meetings')}>
            Meetings
          </button>
          {tab === 'rules' ? (
            <p key="rules">
              <GlossaryText text="OIRA is reviewing 214 rules." />
            </p>
          ) : (
            <p key="meetings">
              <GlossaryText text="OIRA held 38 meetings." />
            </p>
          )}
        </GlossaryPageProvider>
      );
    }
    const { getByRole, getAllByRole } = render(<Page />);
    fireEvent.click(getByRole('button', { name: 'Meetings' }));
    const definitions = getAllByRole('button', { name: /^OIRA:/ });
    assert.equal(definitions.length, 1);
    assert.match(definitions[0].closest('p')?.textContent ?? '', /38 meetings/);
  });

  it('keeps the open definition inside a 390px phone screen', async () => {
    const { fireEvent, render } = await import('@testing-library/react');
    // Real sizes: the word starts 330px from the left and the panel is 256px wide.
    const measure = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      const isPanel = this.getAttribute('role') === 'region';
      return { left: 330, width: isPanel ? 256 : 40 } as DOMRect;
    };
    Object.defineProperty(document.documentElement, 'clientWidth', {
      value: 390,
      configurable: true,
    });
    try {
      const { getByRole } = render(<TermDef term="OIRA" />);
      fireEvent.click(getByRole('button', { name: /^OIRA:/ }));
      const shift = Number.parseFloat(getByRole('region').style.left);
      assert.equal(330 + shift + 256, 382);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = measure;
      Reflect.deleteProperty(document.documentElement, 'clientWidth');
    }
    // A word near the left edge needs no shift.
    assert.equal(computePanelShift(24, 256, 390), 0);
  });
});
