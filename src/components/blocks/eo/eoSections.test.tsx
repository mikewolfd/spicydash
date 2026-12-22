import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ExecutiveOrderDocumentContent } from '../../../types/entities';
import { extractExecutiveOrderReferences } from '../../../utils/executiveOrderParser';
import { installTestDom, uninstallTestDom } from '../../../test/domSetup';

/** Disposition note of EO 13990 (2021) as the Federal Register publishes it. */
const EO_13990_NOTE =
  'Revokes: EO 13766, January 24, 2017; EO 13778, February 28, 2017; EO 13783, March 28, 2017; EO 13792, April 26, 2017; EO 13795, April 28, 2017; EO 13807, August 15, 2017; EO 13868 of April 10, 2019; EO 13927, June 4, 2020\r\nRevokes in part: EO 13834, May 17, 2018\r\nSuspends: EO 13920, May 1, 2020\r\nSee: EO 14096, April 21, 2023  \r\nRevoked by: EO 14148, January 20, 2025; EO 14154, January 20, 2025';

const CONTENT: ExecutiveOrderDocumentContent = {
  preamble: 'By the authority vested in me as President, it is hereby ordered:',
  sections: ['Policy', 'Review', 'Climate', 'Definitions', 'General Provisions'].map((heading, i) => ({
    number: String(i + 1),
    heading,
    paragraphs: [heading === 'Climate' ? 'Agencies shall review methane rules.' : `Text of ${heading}.`],
  })),
  wordCount: 2400,
  ...extractExecutiveOrderReferences('', '13990', EO_13990_NOTE),
  mentionedAgencies: [
    { name: 'Environmental Protection Agency', key: 'urn:ref:federal-register-agency:145' },
    { name: 'Department of Energy', key: 'Department of Energy' },
  ],
};

describe('executive order page', () => {
  beforeEach(() => {
    installTestDom('http://localhost:3000/#/entity/executive-order/13990');
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('says a later order revoked this one, and links both ways correctly', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { ExecutiveOrderDocumentBlock } = await import('../ExecutiveOrderDocumentBlock');
    render(<ExecutiveOrderDocumentBlock content={CONTENT} orderNumber="13990" />);
    const relationOf = (eo: string) =>
      screen.getByRole('link', { name: `EO ${eo}` }).closest('li')?.textContent ?? '';
    assert.match(relationOf('14148'), /Revoked by/);
    assert.match(relationOf('14154'), /Revoked by/);
    assert.match(relationOf('13778'), /Revokes/);
    assert.match(relationOf('13834'), /Revokes in part/);
    const listUnder = (heading: RegExp) =>
      screen.getByRole('heading', { level: 3, name: heading }).parentElement?.textContent ?? '';
    const later = listUnder(/What happened to this order later \(3\)/);
    const mentioned = listUnder(/Orders this one mentions \(10\)/);
    assert.match(later, /EO 14148/);
    assert.match(later, /EO 14096/);
    assert.doesNotMatch(mentioned, /EO 14/);
    assert.match(mentioned, /EO 13778/);
    assert.equal(
      screen.getByRole('link', { name: 'EO 14148' }).getAttribute('href'),
      '#/entity/executive-order/14148'
    );
  });

  it('links an agency by registry ID and leaves an unmatched name as text', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { ExecutiveOrderDocumentBlock } = await import('../ExecutiveOrderDocumentBlock');
    render(<ExecutiveOrderDocumentBlock content={CONTENT} orderNumber="13990" />);
    assert.ok(screen.getByRole('link', { name: 'Environmental Protection Agency' }));
    assert.ok(screen.queryByRole('link', { name: 'Department of Energy' }) === null);
    assert.ok(screen.getByText('Department of Energy'));
  });

  it('opens a section from the outline while a text search hides it', async () => {
    const { render, screen, fireEvent, waitFor } = await import('@testing-library/react');
    const { EoDocumentBodySection } = await import('./EoDocumentBodySection');
    const { container } = render(<EoDocumentBodySection content={CONTENT} />);
    fireEvent.change(screen.getByLabelText('Search within this executive order'), {
      target: { value: 'methane' },
    });
    assert.ok(container.querySelector('#eo-section-4') === null);
    fireEvent.click(screen.getByRole('button', { name: /Sec\. 4/ }));
    await waitFor(() => assert.ok(container.querySelector('#eo-section-4')));
  });

  it('says the text is complete and does not call it an excerpt', async () => {
    const { render } = await import('@testing-library/react');
    const { EoDocumentBodySection } = await import('./EoDocumentBodySection');
    const { container } = render(<EoDocumentBodySection content={CONTENT} />);
    assert.match(container.textContent ?? '', /Complete text in 5 sections/);
    assert.doesNotMatch(container.textContent ?? '', /excerpt/i);
  });

  it('never calls the text complete when an annex page is missing', async () => {
    const { render, cleanup } = await import('@testing-library/react');
    const { EoDocumentBodySection } = await import('./EoDocumentBodySection');
    const withAnnex = (missingText: 'all' | 'part') => ({
      ...CONTENT,
      sections: [...CONTENT.sections, { number: 'annex', label: 'Annex', heading: '', paragraphs: ['Note.'], missingText }],
    });
    const all = render(<EoDocumentBodySection content={withAnnex('all')} />).container.textContent ?? '';
    assert.match(all, /Text of 5 sections; the annex was printed as pictures and is not shown/);
    assert.doesNotMatch(all, /[Cc]omplete text|[Ff]ull (?:order|text)|and an annex/);
    cleanup();
    const part = render(<EoDocumentBodySection content={withAnnex('part')} />).container.textContent ?? '';
    assert.match(part, /Text of 5 sections and an annex; some annex pages were printed as pictures and are not shown/);
    assert.doesNotMatch(part, /[Cc]omplete text/);
  });
});
