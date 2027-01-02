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
    assert.ok(!queryByRole('region'));
    fireEvent.pointerOver(root, { pointerType: 'mouse' });
    await wait(250);
    assert.match(getByRole('region').textContent ?? '', /end debate/);
    fireEvent.pointerOut(root, { pointerType: 'mouse' });
    await wait(300);
    assert.ok(!queryByRole('region'));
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
    assert.ok(!queryByRole('region'));
  });

  it('keeps KPI labels free of glossary underlines while explaining body prose notes without following the tile', async () => {
    const { fireEvent, render } = await import('@testing-library/react');
    let jumps = 0;
    const { getByRole, queryByRole } = render(
      <StatTile
        label="2025 in-house expenses"
        value="-$3.30B"
        sublabel="Includes in-house expenses reported quarterly."
        href="#/x"
        onClick={() => { jumps += 1; }}
      />
    );
    // Label itself has no nested glossary button; typographic minus is rendered visually.
    assert.ok(document.body.textContent?.includes('−$3.30B'));
    fireEvent.click(getByRole('button', { name: /^in-house expenses:/ }));
    assert.match(getByRole('region').textContent ?? '', /its own lobbying/);
    assert.equal(jumps, 0);
    fireEvent.click(getByRole('button', { name: /Close definition of/ }));
    assert.ok(queryByRole('region') === null);
    const link = getByRole('link', { name: '2025 in-house expenses: −$3.30B' });
    assert.ok(!link.querySelector('button'));
    fireEvent.click(link);
    assert.equal(jumps, 1);
  });

  it('never renders glossary triggers inside h1-h3, buttons, links, role=tab, legends, or footers', async () => {
    const { render } = await import('@testing-library/react');
    const { FilterChip } = await import('./FilterChip');
    const { SectionHeader } = await import('./SectionHeader');
    const { StatusBadge } = await import('./StatusBadge');
    const { container } = render(
      <GlossaryPageProvider>
        <SectionHeader title="OIRA review of RIN rules" />
        <h2><GlossaryText text="Medicare Part D FY deficit" as="label" /></h2>
        <button type="button" role="tab" aria-selected="true">
          <GlossaryText text="Medicare Part D FY deficit" as="label" />
        </button>
        <a href="#/test"><GlossaryText text="Medicare Part D FY deficit" as="label" /></a>
        <footer><GlossaryText text="Medicare Part D FY deficit" as="label" /></footer>
        <legend><GlossaryText text="OIRA rules" as="label" /></legend>
        <FilterChip label="Proposed rules (NPRM)" role="tab" selected onClick={() => undefined} />
        <StatusBadge tone="neutral">Government body</StatusBadge>
        <p><GlossaryText text="OIRA reviews rules." /></p>
      </GlossaryPageProvider>
    );
    assert.equal(
      container.querySelectorAll('h1 [data-glossary-trigger], h2 [data-glossary-trigger], h3 [data-glossary-trigger], button [data-glossary-trigger], a [data-glossary-trigger], [role="tab"] [data-glossary-trigger], [role="button"] [data-glossary-trigger], legend [data-glossary-trigger], footer [data-glossary-trigger]').length,
      0
    );
    assert.equal(container.querySelectorAll('button button, a button, [role="tab"] button').length, 0);
    // Heading/control above must NOT swallow the claim from the prose mention below.
    assert.equal(container.querySelectorAll('[data-glossary-trigger="true"]').length, 1);
  });

  it('renders a dismissible bottom sheet on narrow mobile viewports', async () => {
    installTestDom().happyDOM.setViewport({ width: 390, height: 844 });
    const { fireEvent, render, screen } = await import('@testing-library/react');
    render(
      <GlossaryPageProvider>
        <p>Reviewed by <TermDef term="OIRA" />.</p>
      </GlossaryPageProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: /OIRA/ }));
    assert.ok(screen.getByTestId('glossary-bottom-sheet'));
    assert.ok(screen.getByRole('dialog', { name: /Definition of OIRA/ }));
    fireEvent.click(screen.getByRole('button', { name: /Close definition of OIRA/ }));
    assert.ok(screen.queryByTestId('glossary-bottom-sheet') === null);
    installTestDom().happyDOM.setViewport({ width: 1024, height: 768 });
  });

  it('keeps the open definition on the screen with offset(8), flip(), and shift(16)', () => {
    const panel = { width: 256, height: 100 };
    const phone = { width: 390, height: 800 };
    assert.deepEqual(placePanel({ left: 330, top: 80, bottom: 100 }, panel, phone), { left: 118, top: 108 });
    assert.deepEqual(placePanel({ left: 24, top: 80, bottom: 100 }, panel, phone), { left: 16, top: 108 });
    // No room below, so it flips above the word with 8px offset
    assert.deepEqual(placePanel({ left: 24, top: 760, bottom: 780 }, panel, phone), { left: 16, top: 652 });
  });
});
