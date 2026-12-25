import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractCompleteSentenceSummary,
  extractExecutiveOrderReferences,
  parseExecutiveOrderMetadata,
  parseExecutiveOrderSections,
} from './executiveOrderParser';

test('parseExecutiveOrderMetadata extracts FR citation, page count, and disposition notes safely', () => {
  const raw = JSON.stringify({
    volume: 74,
    start_page: 11271,
    end_page: 11273,
    disposition_notes: 'Revoked by EO 13818 of December 20, 2017.',
    executive_order_notes: 'Amends EO 12901.',
    effective_on: '2009-03-16',
    topics: ['Civil rights', 'Women'],
  });

  assert.deepEqual(parseExecutiveOrderMetadata(raw), {
    frCitation: '74 FR 11271',
    pageCount: 3,
    dispositionNotes: 'Revoked by EO 13818 of December 20, 2017.',
    eoNotes: 'Amends EO 12901.',
    effectiveOn: '2009-03-16',
    topics: ['Civil rights', 'Women'],
  });

  assert.deepEqual(parseExecutiveOrderMetadata('not-json'), { topics: [] });
  assert.deepEqual(parseExecutiveOrderMetadata(null), { topics: [] });
});

test('parseExecutiveOrderSections strips FR Title 3 boilerplate and parses numbered sections cleanly', () => {
  const sampleBody = `Title 3— The President
Executive Order 14443 of December 10, 2026
Establishing the National Compact To Defeat Violent Crime
By the authority vested in me as President by the Constitution and the laws of the United States of America, it is hereby ordered:
Section 1. Purpose. My Administration has achieved major reductions in violent crime. Federal and State law enforcement must coordinate closely.
Section 2. Federal Support. (a) The Attorney General shall establish a task force within 30 days. (b) The Secretary of Homeland Security shall provide operational support under 8 U.S.C. 1182.
Section 3. General Provisions. Nothing in this order shall impair existing statutory authority.
[FR Doc. 2026-25680 Filed 12-15-26; 8:45 am]`;

  const parsed = parseExecutiveOrderSections(sampleBody);
  assert.match(parsed.preamble, /^By the authority vested in me/);
  assert.equal(parsed.sections.length, 3);
  assert.equal(parsed.sections[0].number, '1');
  assert.equal(parsed.sections[0].heading, 'Purpose');
  assert.equal(parsed.sections[1].number, '2');
  assert.equal(parsed.sections[1].heading, 'Federal Support');
  assert.equal(parsed.sections[1].paragraphs.length, 2);
  assert.equal(parsed.sections[2].heading, 'General Provisions');
  assert.ok(!parsed.sections[2].paragraphs.join(' ').includes('[FR Doc.'));
  assert.ok(parsed.wordCount > 40);
  // Lead summary ends on a complete sentence without mid-word cutoff
  assert.match(parsed.leadSummary, /\.$/);
});

test('extractExecutiveOrderReferences finds agencies, statutes, and other EOs while excluding self', () => {
  const text = `Pursuant to 3 U.S.C. 301 and Public Law 117-169, Executive Order 14443 revokes Executive Order 14074 and amends Executive Order 12866. The Attorney General and the Environmental Protection Agency shall implement rules under 40 CFR Part 50.`;

  const refs = extractExecutiveOrderReferences(
    text,
    '14443',
    undefined,
    [
      {
        name: 'Department of Justice',
        resourceIri: 'urn:ref:federal-register-agency:268',
      },
      {
        name: 'Environmental Protection Agency',
        resourceIri: 'urn:ref:federal-register-agency:145',
      },
      {
        name: 'Executive Office of the President',
        resourceIri: 'urn:ref:federal-register-agency:538',
      },
    ]
  );

  // Excludes self (14443), includes 14074 (Revokes) and 12866 (Amends)
  assert.deepEqual(
    refs.referencedOrders.map((r) => [r.eoNumber, r.relation]),
    [
      ['14074', 'Revokes'],
      ['12866', 'Amends'],
    ]
  );

  assert.deepEqual(refs.citedStatutes, [
    '3 U.S.C. § 301',
    'Public Law 117-169',
    '40 CFR Part 50',
  ]);

  assert.deepEqual(refs.mentionedAgencies, [
    {
      name: 'Department of Justice',
      key: 'urn:ref:federal-register-agency:268',
    },
    {
      name: 'Environmental Protection Agency',
      key: 'urn:ref:federal-register-agency:145',
    },
  ]);
});

test('extractCompleteSentenceSummary preserves abbreviations like U.S.C. and ends cleanly', () => {
  const text =
    'Pursuant to 3 U.S.C. 301, the agency shall issue guidance within 60 days. Further coordination with State partners is required by statute. Additional reporting rules follow in section two.';
  const summary = extractCompleteSentenceSummary(text, 140);
  assert.equal(
    summary,
    'Pursuant to 3 U.S.C. 301, the agency shall issue guidance within 60 days. Further coordination with State partners is required by statute.'
  );

  const colonLead =
    'Subject to sections 2 and 3 of this order, the following officials of the Department of Justice shall act as Attorney General:';
  assert.equal(
    extractCompleteSentenceSummary(colonLead, 480),
    'Subject to sections 2 and 3 of this order, the following officials of the Department of Justice shall act as Attorney General…'
  );
});

test('parseExecutiveOrderSections strips Federal Register signature graphic artifacts like Trump.EPS', () => {
  const raw = `By the authority vested in me as President:
Section 1. Policy. Agencies shall follow this directive.
Trump.EPS
THE WHITE HOUSE,
December 9, 2026.`;
  const parsed = parseExecutiveOrderSections(raw);
  const allText = parsed.sections.flatMap((s) => s.paragraphs).join('\n');
  assert.ok(!allText.includes('Trump.EPS'));
  assert.ok(allText.includes('THE WHITE HOUSE,'));
});

test('the order text keeps its published punctuation', () => {
  const parsed = parseExecutiveOrderSections(
    'By the authority vested in me as President, it is hereby ordered:\nSection 1. Policy. The Council—an advisory body—shall meet monthly.'
  );
  assert.equal(parsed.sections[0].paragraphs[0], 'The Council—an advisory body—shall meet monthly.');
  const raw = JSON.stringify({ disposition_notes: 'See: EO 13526 — Correction' });
  assert.equal(parseExecutiveOrderMetadata(raw).dispositionNotes, 'See: EO 13526 — Correction');
});

test('an annex after the filing line is kept as part of the order', () => {
  // EO 13382 (2005), as published: names of blocked persons follow the billing code.
  const { sections, wordCount } = parseExecutiveOrderSections(
    'Section 1. Blocking. All property is blocked.\nBilling code 3195-01-P\nANNEX\nKorea Mining Development Trading Corporation\nTanchon Commercial Bank\n[FR Doc. 05-13214\nFiled 6-30-05; 9:31 am]\nBilling code 4810-25-P'
  );
  assert.deepEqual(sections.map((s) => s.label ?? s.number), ['1', 'Annex']);
  assert.deepEqual(sections[1].paragraphs, ['Korea Mining Development Trading Corporation', 'Tanchon Commercial Bank']);
  assert.equal(wordCount, 15);
});

test('wrapped lines of an old annex are joined, and filing notes are not an annex', () => {
  const old = parseExecutiveOrderSections(
    "Section 1. Rule. Text.\n[FR Doc. 98-14688\nFiled 6-1-98; 8:45 am]\n\n                Billing code 3195-01-P\n\n[[Page 30066]]\n\n                Changes to the Discussion Accompanying the Manual for\n                Courts-Martial, United States.\n"
  );
  assert.deepEqual(old.sections[1].paragraphs, [
    'Changes to the Discussion Accompanying the Manual for Courts-Martial, United States.',
  ]);
  const noAnnex = parseExecutiveOrderSections(
    "Section 1. Rule. Text.\n[FR Doc. 94-10249\nFiled 4-25-94; 11:21 am]\nBilling code 3195-01-P\n\n                Editorial note: For the President's remarks on the\n                death of President Nixon, see issue 17 of the Weekly\n                Compilation of Presidential Documents.\n\n\n"
  );
  assert.equal(noAnnex.sections.length, 1);
});

test('an annex printed as pictures is named as missing', () => {
  // EO 14162 (2025)
  const { sections } = parseExecutiveOrderSections(
    'Section 1. Rule. Text.\nBilling code 3395-F4-P\nED30JA25.008\nED30JA25.009\n[FR Doc. 2025-02010\nFiled 1-29-25; 8:45 am]\nBilling code 3395-F4-C'
  );
  assert.equal(sections[1].heading, 'Not shown here');
  assert.equal(sections[1].missingText, 'all');
});

test('the word count leaves out our own note about a missing annex', () => {
  const order = 'Section 1. Rule. Text of the rule.';
  const filing = '\nBilling code 3395-F4-P\nED30JA25.008\n[FR Doc. 2025-02010\nFiled 1-29-25; 8:45 am]\nBilling code 3395-F4-C';
  assert.equal(parseExecutiveOrderSections(order + filing).wordCount, parseExecutiveOrderSections(order).wordCount);
});

test('the summary of an order says what it does, not the argument it opens with', () => {
  const { leadSummary } = parseExecutiveOrderSections(
    'By the authority vested in me as President, it is ordered: Section 1. Purpose. The last policy was a disaster for everyone who works. Sec. 2. Policy. It is the policy of the United States to buy local steel. Agencies shall comply.'
  );
  assert.match(leadSummary, /^It is the policy of the United States to buy local steel\./);
});
