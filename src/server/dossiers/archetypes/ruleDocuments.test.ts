import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import { createLookupFiler } from '../../core/lookupFiles.ts';
import type { OpenDocket } from '../../openCommentPeriods.ts';
import { transformFederalRuleDossier } from './federalRuleDossier.ts';
import {
  hasRulePage,
  openDocketOfDocument,
  readRuleDocument,
  readRuleHistory,
  RULE_DOCUMENTS,
  RULE_HISTORY,
  summarizeRuleDocument,
} from './ruleDocuments.ts';

const TODAY = '2026-12-24';
const spec = ALL_ARCHETYPES.find((a) => a.id === 'federal-rule')!;
const UNREAD = { rows: [], coverage: { state: 'confirmed_empty' as const } };
const FRA = [
  '{"name":"Transportation Department","id":492,"parent_id":null}',
  '{"name":"Federal Railroad Administration","id":185,"parent_id":492}',
];

const source = (fields: Record<string, unknown> = {}) => ({
  document_number: '2026-25227', type: 'Rule', publication_date: new Date('2026-12-11'), title: 'Brake System Safety Standards',
  abstract: 'Trains at 40 [deg]F.', action: 'Final rule.', effective_on: new Date('2027-02-09'), comments_close_on: null,
  html_url: 'https://www.federalregister.gov/documents/2026/12/11/2026-25227/brakes', regulation_id_numbers: ['2130-AC82'],
  docket_ids: ['Docket No. FRA-2019-0072', 'Notice No. 2'], cfr_references: ['{"part":"232","title":49}'], agencies: FRA, ...fields,
});
const shaped = (fields?: Record<string, unknown>) => RULE_DOCUMENTS.shape!.of(source(fields));
const documentOf = (fields?: Record<string, unknown>) => {
  const row = shaped(fields);
  return readRuleDocument([row], String(row.number))!;
};
const historyOf = (...rows: Record<string, unknown>[]) => readRuleHistory(rows.map((r) => RULE_HISTORY.shape!.of(source(r))));
const PROPOSAL = { document_number: '2026-01002', type: 'Proposed Rule', publication_date: '2026-01-20', title: 'Brake proposal', action: 'Notice of proposed rulemaking (NPRM).' };
const OLD = { document_number: '2019-01002', type: 'Proposed Rule', publication_date: '2019-01-20', title: 'Early brake proposal' };

const openPage = (history = historyOf({}, PROPOSAL, OLD)) => {
  const document = documentOf();
  return transformFederalRuleDossier(spec, document.number, 'legal', [], [], undefined, undefined, { agenda: UNREAD, gaoReports: UNREAD, document, history })!;
};

describe('pages of published rules', () => {
  it('has a page for exactly the documents that the build files', () => {
    for (const [fields, files] of [
      [{}, true],
      [{ type: 'Notice' }, false],
      [{ publication_date: '2020-12-31' }, false],
      [{ document_number: 'C1-2026-25227' }, true],
      [{ document_number: '2026-25227-Filed' }, false],
    ] as const) {
      const row = source(fields);
      assert.equal(RULE_DOCUMENTS.keysOf!(row).length === 1, files, JSON.stringify(fields));
      if (row.type === 'Rule') assert.equal(hasRulePage(row.document_number, new Date(row.publication_date).toISOString().slice(0, 10)), files);
    }
  });

  it('opens with the kind of rule, its agency and its dates', () => {
    assert.equal(
      summarizeRuleDocument(documentOf(), TODAY),
      'This is a final rule from the Federal Railroad Administration, published on Dec 11, 2026. Its effective date is Feb 9, 2027.'
    );
    const proposed = { type: 'Proposed Rule', action: 'Notice of proposed rulemaking.', effective_on: null };
    assert.match(summarizeRuleDocument(documentOf({ ...proposed, comments_close_on: '2027-01-04' }), TODAY), /a proposed rule .* You can comment on it until Jan 4, 2027\.$/);
    assert.match(summarizeRuleDocument(documentOf({ ...proposed, comments_close_on: '2026-12-01' }), TODAY), /Public comments closed on Dec 1, 2026\.$/);
    assert.match(summarizeRuleDocument(documentOf({ action: 'Final rule; correction.' }), TODAY), /^This is a correction to a final rule from/);
    assert.match(summarizeRuleDocument(documentOf({ action: 'Interim final rule.' }), TODAY), /weighed, from the Federal Railroad Administration, published/);
    assert.doesNotMatch(summarizeRuleDocument(documentOf({ action: 'Interim final rule.', agencies: [] }), TODAY), /,,/);
  });

  it('shows the summary and links the earlier steps, to our page where there is one', () => {
    const page = openPage();
    assert.equal(page.key, '2026-25227');
    assert.equal(page.title, 'Brake System Safety Standards');
    assert.deepEqual(page.tables.map((t) => t.id), ['rule-abstract', 'rule-documents']);
    assert.equal(page.tables[0].rows[0].cells.text, 'Trains at 40 °F.');
    const [proposal, old] = page.tables[1].rows;
    assert.equal(proposal.cellDestinations?.title.kind === 'archetype' && proposal.cellDestinations.title.key, '2026-01002');
    assert.equal(old.cellDestinations, undefined);
    assert.equal(old.cellHrefs?.title.url, 'https://www.federalregister.gov/d/2019-01002');
    assert.equal(page.externalLinks?.[0].url, source().html_url);
    assert.equal(page.identifiers.find((i) => i.label === 'Regulations affected')?.href, 'https://www.ecfr.gov/current/title-49/part-232');
    // It was never reviewed, so the page does not count reviews or meetings.
    assert.deepEqual(page.stats, []);
  });

  it('does not mix up rules that share a number', () => {
    const filer = createLookupFiler(RULE_HISTORY, 1);
    filer.add(Array.from({ length: 80 }, (_, i) => source({ document_number: `2026-${10000 + i}`, regulation_id_numbers: ['2120-AA64'] })));
    const [file] = filer.contents.values();
    assert.equal(file['2120-aa64'].length, 60);
    const rows = file['2120-aa64'].map((values) => Object.fromEntries(RULE_HISTORY.shape!.columns.map((c, i) => [c, values[i]])));
    assert.equal(readRuleHistory(rows), undefined);
    assert.deepEqual(openPage([]).tables.map((t) => t.id), ['rule-abstract']);
  });

  it('opens a rule number without a White House review when something was published under it', () => {
    const page = transformFederalRuleDossier(spec, '2130-ac82', 'legal', [], [], undefined, undefined, { agenda: UNREAD, gaoReports: UNREAD, history: historyOf({}, PROPOSAL) });
    assert.equal(page?.key, '2130-AC82');
    assert.match(page?.plainSummary ?? '', /has 2 documents in the Federal Register\.$/);
    assert.equal(page?.tables[0].rows.length, 2);
  });

  it('finds the docket by its number inside the text of the Register, while comments are open', () => {
    const docket: OpenDocket = { id: 'FRA-2019-0072', title: 'Brakes', agencyCode: 'FRA', rins: [], opened: '2026-12-11', closes: '2027-01-04', comments: 3 };
    assert.equal(openDocketOfDocument([docket], documentOf({ comments_close_on: '2027-01-04' }), TODAY), docket);
    assert.equal(openDocketOfDocument([docket], documentOf(), TODAY), undefined);
  });
});
