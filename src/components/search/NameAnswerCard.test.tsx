import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { NameAnswer } from '../../types/nameLookup';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';

const evidence = { basis: 'publisher', detail: 'Someone wrote it down.', sourceTable: 'refspec.usc-popular-names' } as const;
const LAW: NameAnswer = {
  kind: 'law', name: 'Patient Protection and Affordable Care Act', otherNames: ['Obamacare', 'Affordable Care Act'],
  publicLaw: '111-148', usCode: '42 U.S.C. § 18001', statutesAtLarge: '124 Stat. 119', evidence,
  page: { kind: 'archetype', archetype: 'popular-act', key: 'Patient Protection and Affordable Care Act' },
};

describe('NameAnswerCards', () => {
  beforeEach(() => installTestDom());
  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  async function show(answers: NameAnswer[], query: string) {
    const { render, screen } = await import('@testing-library/react');
    const { NameAnswerCards } = await import('./NameAnswerCard');
    render(<NameAnswerCards answers={answers} query={query} />);
    return { screen, headings: screen.queryAllByTestId('name-answer-heading').map((h) => h.textContent), text: document.body.textContent ?? '' };
  }

  it('says which law a nickname or initials stand for, and links to it', async () => {
    const { screen, headings, text } = await show([LAW], 'obamacare');
    assert.deepEqual(headings, ['Obamacare is the Patient Protection and Affordable Care Act']);
    for (const form of ['111-148', '42 U.S.C. § 18001', '124 Stat. 119', 'Stated by the publisher']) assert.ok(text.includes(form), form);
    const link = screen.getByRole('link', { name: /everything about this law/ });
    assert.match(link.getAttribute('href') ?? '', /popular-act/);
  });

  it('does not say that an act of another year is the same law', async () => {
    const name = 'Atomic Energy Act of 1954';
    const { headings, text } = await show([{ ...LAW, name, otherNames: [], listedUnder: ['Atomic Energy Act of 1946'] }], 'atomic energy act of 1946');
    assert.deepEqual(headings, ['The U.S. Code index lists the Atomic Energy Act of 1946 under the Atomic Energy Act of 1954']);
    assert.doesNotMatch(text, /means the same law/);
  });

  it('writes initials in capitals, and does not explain a full name with itself', async () => {
    assert.deepEqual((await show([LAW], 'aca')).headings, ['ACA is the Patient Protection and Affordable Care Act']);
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    assert.deepEqual((await show([LAW], LAW.name.toLowerCase())).headings, [LAW.name]);
  });

  it('tells what an agency became, one dated step at a time', async () => {
    const { headings, text } = await show([{
      kind: 'agency', name: 'Minerals Management Service', shortName: 'MMS', evidence: { ...evidence, basis: 'reviewed' },
      changes: [
        { date: '2010-06-18', from: ['Minerals Management Service'], to: ['Bureau A'] },
        { date: '2011-10-01', from: ['Bureau A'], to: ['Bureau B', 'Bureau C'] },
      ],
      page: { kind: 'archetype', archetype: 'federal-agency', key: 'x' },
    }], 'mms');
    assert.deepEqual(headings, ['MMS is the short name of the Minerals Management Service']);
    assert.ok(text.includes('The work of the Minerals Management Service passed to the Bureau A'));
    assert.ok(text.includes('The work of the Bureau A passed to the Bureau B and the Bureau C'));
    assert.ok(text.includes('Reviewed by a person'));
  });

  it('shows each thing a code can mean, and says when words have several answers', async () => {
    const code: NameAnswer = {
      kind: 'code', name: '01001', evidence,
      meanings: [{ title: 'A county, 2020 Census', detail: 'x' }, { title: 'A ZIP Code area', detail: 'y' }],
    };
    const { screen, headings, text } = await show([code, LAW], '01001');
    assert.equal(headings[0], '01001 can mean 2 different things');
    assert.ok(text.includes('stands for more than one thing'));
    assert.equal(screen.getAllByRole('listitem').length, 2);
  });
});
