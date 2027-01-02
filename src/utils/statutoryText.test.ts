import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseStatutoryText, splitHeadingAndBody, tokenizeInlineFootnotes } from './statutoryText.ts';

describe('parseStatutoryText', () => {
  it('parses 26 U.S.C. 199A 6-level hierarchy, real headings, and glued heading/body text', () => {
    const sample = [
      '(b) Combined qualified business income amount',
      '(2) Determination of deductible amount for each trade or business',
      '(B) Limitation to wages attributable to qualified business income',
      'Such term shall not include any amount which is not properly allocable to qualified business income.',
      '(i) In generalIf—',
      '(I) the amount by which the taxpayer’s taxable income exceeds the threshold amount, bears to',
      '(II) $75,000 ($150,000 in the case of a joint return).',
      '(iii) Excess amount',
      'For purposes of clause (ii), the excess amount is the excess of—',
      '(4) Wages, etc.(A) In generalThe term “W-2 wages” means amounts described in section 6051(a).',
      '(aa) Special rule',
    ].join('\n');

    const parsed = parseStatutoryText(sample);
    const byMarker = new Map(parsed.nodes.filter((n) => n.marker).map((n) => [n.marker!, n]));

    assert.equal(byMarker.get('(b)')?.level, 0);
    assert.equal(byMarker.get('(2)')?.level, 1);
    assert.equal(byMarker.get('(B)')?.level, 2);
    assert.equal(byMarker.get('(B)')?.heading, 'Limitation to wages attributable to qualified business income');
    assert.equal(byMarker.get('(i)')?.level, 3);
    assert.equal(byMarker.get('(i)')?.heading, 'In general');
    assert.deepEqual(byMarker.get('(i)')?.body, [{ kind: 'text', value: 'If—' }]);
    assert.equal(byMarker.get('(I)')?.level, 4);
    assert.equal(byMarker.get('(I)')?.heading, undefined);
    assert.equal(byMarker.get('(II)')?.level, 4);
    assert.equal(byMarker.get('(II)')?.heading, undefined);
    assert.equal(byMarker.get('(iii)')?.level, 3);
    assert.equal(byMarker.get('(iii)')?.heading, 'Excess amount');
    assert.equal(byMarker.get('(4)')?.level, 1);
    assert.equal(byMarker.get('(4)')?.heading, 'Wages, etc.');
    assert.equal(byMarker.get('(A)')?.level, 2);
    assert.equal(byMarker.get('(A)')?.heading, 'In general');
    assert.equal(byMarker.get('(aa)')?.level, 5);

    const chapeau = parsed.nodes.find((n) => n.body?.[0]?.kind === 'text' && n.body[0].value.startsWith('For purposes of clause'));
    assert.equal(chapeau?.heading, undefined);
  });

  it('extracts OLRC inline footnote markers without touching real statutory numbers', () => {
    const sample = [
      '(a) Unlawful conduct',
      'It shall be unlawful for any governmental authority to engage in a pattern or practice of conduct.',
      '(b) Civil action by Attorney General',
      'Whenever the Attorney General has reasonable cause to believe that a violation of paragraph (1) 1 has occurred, the Attorney General may bring a civil action.',
    ].join('\n');

    const parsed = parseStatutoryText(sample);
    assert.deepEqual(parsed.footnotes, ['1']);
    assert.ok(parsed.wordCount < 500);
    assert.equal(parsed.outline.length, 2);
    assert.deepEqual(parsed.outline.map((entry) => entry.marker), ['(a)', '(b)']);

    const bodyNode = parsed.nodes.find((n) => n.body?.some((t) => t.kind === 'footnote'));
    assert.deepEqual(bodyNode?.body, [
      { kind: 'text', value: 'Whenever the Attorney General has reasonable cause to believe that a violation of paragraph (1)' },
      { kind: 'footnote', marker: '1' },
      { kind: 'text', value: ' has occurred, the Attorney General may bring a civil action.' },
    ]);

    const seen = new Set<string>();
    const clean = tokenizeInlineFootnotes(
      'Section 1 applies to 1 year, 1 percent, $1, and paragraph (1) of subsection (a) in 26 U.S.C. 199A.',
      seen
    );
    assert.deepEqual([...seen], []);
    assert.equal(clean.length, 1);
  });

  it('keeps surname prefixes intact when splitting glued headings', () => {
    assert.deepEqual(splitHeadingAndBody('McCarran Act'), { heading: 'McCarran Act' });
    assert.deepEqual(splitHeadingAndBody('Civil action by Attorney GeneralWhenever'), {
      heading: 'Civil action by Attorney General',
      body: 'Whenever',
    });
  });
});
