import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { useState } from 'react';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import {
  GlossaryPageProvider,
  GlossaryText,
  placePanel,
  TermDef,
} from './TermDef';
import { StatTile } from './StatTile';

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

  it('explains a label every time, even when the page has explained the term before', async () => {
    const { render } = await import('@testing-library/react');
    const { getAllByRole } = render(
      <GlossaryPageProvider>
        <GlossaryText text="Firm income is up." />
        <GlossaryText text="2025 firm income" as="label" />
      </GlossaryPageProvider>
    );
    assert.equal(getAllByRole('button', { name: /^firm income:/i }).length, 2);
  });

  it('opens when a mouse rests on the word and closes when it leaves, but not on a touch', async () => {
    const { act, fireEvent, render } = await import('@testing-library/react');
    const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    const { getByRole, queryByRole } = render(<TermDef term="Cloture" />);
    const root = getByRole('button').parentElement!;
    fireEvent.pointerOver(root, { pointerType: 'touch' });
    await wait(250);
    assert.equal(queryByRole('region'), null);
    fireEvent.pointerOver(root, { pointerType: 'mouse' });
    await wait(250);
    assert.match(getByRole('region').textContent ?? '', /end debate/);
    fireEvent.pointerOut(root, { pointerType: 'mouse' });
    await wait(300);
    assert.equal(queryByRole('region'), null);
  });

  it('adds no second button to a link, and a click on the word still opens the link', async () => {
    const { fireEvent, render } = await import('@testing-library/react');
    let clicks = 0;
    const { getByText, queryByRole } = render(
      <button type="button" onClick={() => { clicks += 1; }}>
        <GlossaryText text="Obligated" inControl />
      </button>
    );
    fireEvent.click(getByText('Obligated'));
    assert.equal(clicks, 1);
    assert.equal(document.querySelectorAll('button').length, 1);
    assert.equal(queryByRole('region'), null);
  });

  it('explains the label of a tile without following the tile', async () => {
    const { fireEvent, render } = await import('@testing-library/react');
    let jumps = 0;
    const { getByRole } = render(
      <StatTile label="2025 in-house expenses" value="$3.30B" href="#/x" onClick={() => { jumps += 1; }} />
    );
    fireEvent.click(getByRole('button', { name: /^in-house expenses:/ }));
    assert.match(getByRole('region').textContent ?? '', /its own lobbying/);
    assert.equal(jumps, 0);
    const link = getByRole('link', { name: '2025 in-house expenses: $3.30B' });
    assert.equal(link.querySelector('button'), null);
    fireEvent.click(link);
    assert.equal(jumps, 1);
  });

  it('keeps the open definition on the screen', () => {
    const panel = { width: 256, height: 100 };
    const phone = { width: 390, height: 800 };
    assert.deepEqual(placePanel({ left: 330, top: 80, bottom: 100 }, panel, phone), { left: 126, top: 106 });
    assert.deepEqual(placePanel({ left: 24, top: 80, bottom: 100 }, panel, phone), { left: 24, top: 106 });
    // No room below, so it goes above the word
    assert.deepEqual(placePanel({ left: 24, top: 760, bottom: 780 }, panel, phone), { left: 24, top: 654 });
  });
});
