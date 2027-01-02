import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useState } from 'react';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { PageContents } from './PageContents';
import { ShowTheData } from './ShowTheData';

function Page({ titles }: { titles: string[] }) {
  return (
    <main>
      <h1>Page</h1>
      <PageContents />
      {titles.map((title) => (
        <section key={title}>
          <h2>{title}</h2>
        </section>
      ))}
    </main>
  );
}

describe('PageContents', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  const sectionButtons = async () => {
    const { screen, within } = await import('@testing-library/react');
    const nav = screen.queryByRole('navigation', { name: 'On this page' });
    if (!nav) return [];
    return within(nav).getAllByRole('button').filter((b) => !b.hasAttribute('aria-expanded'));
  };

  it('lists the headings of the page, and nothing on a short page', async () => {
    const { render } = await import('@testing-library/react');
    const { rerender } = render(<Page key="long" titles={['Rules', 'Bills', 'Reports', 'People']} />);
    assert.deepEqual((await sectionButtons()).map((b) => b.textContent), ['Rules', 'Bills', 'Reports', 'People']);
    rerender(<Page key="short" titles={['Rules', 'Bills', 'Reports']} />);
    assert.deepEqual(await sectionButtons(), []);
  });

  it('adds sections that load later', async () => {
    const { act, fireEvent, render, screen } = await import('@testing-library/react');
    function Loading() {
      const [titles, setTitles] = useState<string[]>([]);
      return (
        <>
          <button type="button" onClick={() => setTitles(['A1', 'B2', 'C3', 'D4'])}>
            Load
          </button>
          <Page titles={titles} />
        </>
      );
    }
    render(<Loading />);
    assert.deepEqual(await sectionButtons(), []);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Load' }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assert.equal((await sectionButtons()).length, 4);
  });

  it('moves focus to the chosen section, and opens one that is closed', async () => {
    const { act, fireEvent, render, screen } = await import('@testing-library/react');
    render(
      <main>
        <PageContents />
        <section><h2>Rules</h2></section>
        <section><h2>Bills</h2></section>
        <section><h2>Reports</h2></section>
        <ShowTheData label="Show the data"><p>Every row</p></ShowTheData>
      </main>
    );
    const [, bills, , data] = await sectionButtons();
    fireEvent.click(bills);
    assert.equal(document.activeElement?.textContent, 'Bills');
    await act(async () => {
      fireEvent.click(data);
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    assert.ok(screen.getByText('Every row'));
    assert.equal(document.activeElement?.textContent, 'Show the data');
  });

  it('stays in the corner after the list scrolls away, and closes on Escape', async () => {
    const { act, fireEvent, render, screen } = await import('@testing-library/react');
    render(<Page titles={['Rules', 'Bills', 'Reports', 'People']} />);
    const nav = screen.getByRole('navigation', { name: 'On this page' });
    const scrollNavTo = (bottom: number) =>
      act(async () => {
        nav.getBoundingClientRect = () => ({ bottom, top: bottom - 50 }) as DOMRect;
        window.dispatchEvent(new window.Event('scroll'));
        await new Promise((resolve) => setTimeout(resolve, 40));
      });
    await scrollNavTo(400);
    assert.ok(screen.queryByRole('button', { name: 'On this page' }) === null);
    await scrollNavTo(-50);
    const toggle = screen.getByRole('button', { name: 'On this page' });
    fireEvent.click(toggle);
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    assert.ok(document.activeElement === toggle);
    assert.ok(toggle.parentElement?.className.includes('hidden md:flex'), 'floating FAB must stay hidden on mobile');
  });

  it('groups overflow sections into a More dropdown and keeps short desktop labels unclipped (ss-tdmy)', async () => {
    const { fireEvent, render, screen } = await import('@testing-library/react');
    render(<Page titles={['Overview', 'How each justice voted', 'Three', 'Four', 'Five', 'Six', 'Seven']} />);
    const shortBtn = screen.getByRole('button', { name: 'How each justice voted' });
    assert.match(shortBtn.className, /\bshrink-0\b/);
    assert.doesNotMatch(shortBtn.querySelector('span')?.className ?? '', /\btruncate\b/);
    const moreBtn = screen.getByRole('button', { name: 'More (3)' });
    fireEvent.click(moreBtn);
    assert.ok(screen.getByRole('button', { name: 'Five' }));
    assert.ok(screen.getByRole('button', { name: 'Six' }));
    assert.ok(screen.getByRole('button', { name: 'Seven' }));
  });
});
