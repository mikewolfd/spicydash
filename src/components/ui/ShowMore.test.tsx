import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useState } from 'react';
import type { ExecutiveOrderDocumentContent } from '../../types/entities';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { ShowMore } from './ShowMore';

function Numbers({ total, step }: { total: number; step?: number }) {
  const [shown, setShown] = useState(3);
  const items = Array.from({ length: Math.min(shown, total) }, (_, i) => i + 1);
  return (
    <>
      <ol id="numbers">
        {items.map((n) => (
          <li key={n}>Item {n}</li>
        ))}
      </ol>
      <ShowMore
        listId="numbers"
        shown={items.length}
        total={total}
        initial={3}
        step={step}
        noun={['item', 'items']}
        listName="Numbers"
        onChange={setShown}
      />
    </>
  );
}

const focusedText = () => document.activeElement?.textContent;

describe('Show more', () => {
  beforeEach(() => installTestDom());
  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('moves focus to the first item each press adds, also when the button goes away', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    render(<Numbers total={6} step={2} />);
    const more = screen.getByRole('button', { name: 'Show 2 more items in Numbers' });
    assert.equal(more.getAttribute('aria-controls'), 'numbers');
    fireEvent.click(more);
    assert.equal(focusedText(), 'Item 4');

    fireEvent.click(screen.getByRole('button', { name: 'Show 1 more item in Numbers' }));
    assert.equal(focusedText(), 'Item 6');
    assert.ok(screen.queryByRole('button', { name: /more/ }) === null);
  });

  it('goes back to the "Show more" button when the list is short again', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    render(<Numbers total={9} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show 6 more items in Numbers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show first 3 items in Numbers' }));
    assert.equal(screen.getAllByRole('listitem').length, 3);
    assert.ok(document.activeElement === screen.getByRole('button', { name: 'Show 6 more items in Numbers' }));
  });

  it('shows nothing under a list that fits', async () => {
    const { render, screen } = await import('@testing-library/react');
    render(<Numbers total={3} />);
    assert.ok(screen.queryByRole('button') === null);
  });

  it('serves both long lists on an executive order', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    const { EoReferencesSection } = await import('../blocks/eo/EoReferencesSection');
    const content: ExecutiveOrderDocumentContent = {
      preamble: '',
      sections: [],
      wordCount: 0,
      mentionedAgencies: [],
      referencedOrders: Array.from({ length: 14 }, (_, i) => ({
        eoNumber: String(13900 + i),
        relation: 'Cites' as const,
        context: '',
      })),
      citedStatutes: ['3 U.S.C. 301', '5 U.S.C. 553', '42 U.S.C. 4332', '44 U.S.C. 3501'],
    };
    render(<EoReferencesSection content={content} orderNumber="14148" />);
    fireEvent.click(screen.getByRole('button', { name: /^Show 2 more orders/ }));
    assert.match(focusedText() ?? '', /^EO 13912/);
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 more citation' }));
    assert.match(focusedText() ?? '', /^44 U\.S\.C\. 3501/);
  });
});
