import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';

describe('StatutoryTextSection', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('renders 34 U.S.C. 12601 in full with top warning banner, superscript [1] footnote drawer, and no truncation', async () => {
    const { fireEvent, render, screen } = await import('@testing-library/react');
    const { StatutoryTextSection } = await import('./StatutoryTextSection');
    const rawText = [
      '(a) Unlawful conduct',
      'It shall be unlawful for any governmental authority to deprive persons of rights secured by the Constitution.',
      '(b) Civil action by Attorney General',
      'Whenever the Attorney General has reasonable cause to believe that a violation of paragraph (1) 1 has occurred, the Attorney General may bring a civil action.',
    ].join('\n');

    render(
      <StatutoryTextSection
        passage={{
          id: 'us-code-text',
          title: 'What the law says',
          credit: 'Official U.S. Code text.',
          paragraphs: [rawText],
          isCut: false,
          more: { label: 'Read on uscode.house.gov', url: 'https://uscode.house.gov/view.xhtml' },
          statutory: {
            edition: '119-138',
            notesOmitted: true,
            officialUrl: 'https://uscode.house.gov/view.xhtml',
            rawText,
          },
        }}
      />
    );

    assert.ok(screen.getByText(/Statutory text only \(through P\.L\. 119-138\) — Notes omitted/));
    assert.ok(screen.getByRole('heading', { name: /\(b\) Civil action by Attorney General/ }));
    assert.ok(screen.queryByRole('button', { name: /Show all text|Show full statute/ }) === null);
    assert.ok(screen.getByRole('link', { name: 'Editorial note 1' }));

    const drawerButton = screen.getByRole('button', { name: /Statutory & editorial notes \(1\)/ });
    fireEvent.click(drawerButton);
    assert.ok(screen.getByText(/OLRC inline reference note 1/));
    assert.ok(screen.getByRole('complementary', { name: 'Subsection outline' }));
  });

  it('indents 6-level statutes and exposes a full-text button only at or above 500 words', async () => {
    const { fireEvent, render, screen } = await import('@testing-library/react');
    const { StatutoryTextSection } = await import('./StatutoryTextSection');
    const filler = Array.from({ length: 120 }, () => 'word').join(' ');
    const rawText = [
      '(a) Allowance',
      `(1) General rule ${filler}`,
      `(A) Subparagraph ${filler}`,
      `(i) In generalIf— ${filler}`,
      `(I) ${filler}`,
      `(aa) Item ${filler}`,
      '(b) Second subsection',
      'Final clause.',
    ].join('\n');

    render(
      <StatutoryTextSection
        passage={{
          id: 'us-code-text',
          title: 'What the law says',
          credit: 'Official U.S. Code text.',
          paragraphs: [rawText],
          isCut: false,
          statutory: {
            edition: '119-138',
            notesOmitted: true,
            officialUrl: 'https://uscode.house.gov/view.xhtml',
            rawText,
          },
        }}
      />
    );

    assert.ok(screen.queryByText('Final clause.') === null);
    const expandButton = screen.getByRole('button', { name: /Show full statute/ });
    fireEvent.click(expandButton);
    assert.ok(screen.getByText('Final clause.'));
    assert.ok(screen.getByText('In general'));
  });
});
