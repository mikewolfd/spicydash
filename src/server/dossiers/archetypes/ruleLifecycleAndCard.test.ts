import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import { buildProfileAtAGlance } from '../../../utils/profileAtAGlance.ts';
import { buildRuleActionCardCsv } from '../../../components/archetype/RuleActionCard.tsx';
import { transformFederalRuleDossier } from './federalRuleDossier.ts';
import {
  extractRegulationsDocketIds,
  formatFrCitation,
  readRuleDocument,
  readRuleHistory,
  resolveCommentCloseDate,
  RULE_DOCUMENTS,
} from './ruleDocuments.ts';

const spec = ALL_ARCHETYPES.find((a) => a.id === 'federal-rule')!;
const UNREAD = { rows: [], coverage: { state: 'confirmed_empty' as const } };
const LOG_2024 = [
  { rin: '0910-AI80', meeting_date: '2024-01-02', meeting_status: 'Completed', requestor_organization: 'AARP' },
  { rin: '0910-AI80', meeting_date: '2024-12-20', meeting_status: 'Completed', requestor_organization: 'AHA' },
];

const frSource = (fields: Record<string, unknown> = {}) => ({
  document_number: '2025-21792',
  type: 'Rule',
  publication_date: '2025-12-03',
  title: 'Medicare and Medicaid Programs; Repeal of Minimum Staffing Standards for Long-Term Care Facilities',
  abstract: 'This interim final rule repeals minimum staffing standards. Comments must be received on or before February 2, 2026.',
  action: 'Interim final rule with comment period.',
  effective_on: '2026-02-02',
  comments_close_on: null,
  html_url: 'https://www.federalregister.gov/d/2025-21792',
  regulation_id_numbers: ['0938-AV55'],
  docket_ids: [],
  cfr_references: ['{"title":42,"part":"483"}'],
  agencies: ['{"name":"Centers for Medicare & Medicaid Services","id":53,"parent_id":221}'],
  volume: 90,
  start_page: 55670,
  end_page: 55712,
  correction_of: '',
  corrections: [],
  disposition_notes: '',
  regulations_dot_gov_info: JSON.stringify({ docket_id: 'CMS-2025-0412', document_id: 'CMS-2025-0412-0001' }),
  ...fields,
});

const docOf = (fields: Record<string, unknown>) => {
  const row = RULE_DOCUMENTS.shape!.of(frSource(fields));
  return readRuleDocument([row], String(row.number))!;
};

describe('ss-g3dv / ss-cuo4 / ss-u9tb planted regression controls', () => {
  it('CMS-5546 (0938-AV74): never promotes OIRA Under Review draft final rule to "This is a final rule"', () => {
    const history = readRuleHistory([
      {
        number: '2025-23710',
        type: 'Proposed Rule',
        date: '2025-12-23',
        title: 'CMS-5546-P GUARD Model',
        action: 'Proposed rule.',
        agency: 'Centers for Medicare & Medicaid Services',
      },
    ]);
    const page = transformFederalRuleDossier(
      spec,
      '0938-AV74',
      'legal',
      [
        {
          rin: '0938-AV74',
          agency_name: 'Centers for Medicare & Medicaid Services',
          title: 'GUARD Model (CMS-5546)',
          stage: 'Final Rule',
          received_date: '2026-11-10',
          concluded_date: null,
          review_status: 'Under Review',
          review_days: null,
          economically_significant: 'Yes',
        },
      ],
      LOG_2024,
      undefined,
      undefined,
      { agenda: UNREAD, gaoReports: UNREAD, history },
      undefined,
      { first: '2024-01-02', last: '2024-12-20' },
      { today: '2026-12-24' }
    )!;

    const lead = buildProfileAtAGlance(page);
    assert.doesNotMatch(lead, /^This is a final rule/i);
    assert.doesNotMatch(page.plainSummary, /^This is a final rule/i);
    assert.match(lead, /unpublished draft final rule/i);
    assert.match(page.identifiers.find((i) => i.label === 'Latest stage')?.value ?? '', /Proposed Rule \(Draft Final Rule under White House OIRA review — unpublished\)/);
    assert.equal(page.legalPostureBanner?.tone, 'warn');
    assert.match(page.legalPostureBanner?.heading ?? '', /not yet published or in effect/i);
    assert.match(page.legalPostureBanner?.message ?? '', /Not yet published in the Federal Register/i);
    assert.doesNotMatch(page.legalPostureBanner?.message ?? '', /Historical Federal Register publication/i);
    assert.equal(page.stats.find((s) => s.label === 'Meetings with outside groups')?.value, 'Not in 2024 log');
    assert.equal(page.tables.find((t) => t.id === 'rule-oira-reviews')?.rows[0].cells.days, '44 (open)');
  });

  it('ATF Stabilizing Braces (2023-01001): mandatory legal-posture banner links eCFR and ATF court challenges', () => {
    const doc = docOf({
      document_number: '2023-01001',
      publication_date: '2023-01-31',
      title: 'Factoring Criteria for Firearms With Attached Stabilizing Braces',
      action: 'Final rule.',
      abstract: 'Final rule amending firearm criteria.',
      effective_on: '2023-01-31',
      regulation_id_numbers: ['1140-AA55'],
      cfr_references: ['{"title":27,"part":"478"}', '{"title":27,"part":"479"}'],
      agencies: ['{"name":"Bureau of Alcohol, Tobacco, Firearms, and Explosives","id":21,"parent_id":268}'],
      volume: 88,
      start_page: 6478,
      end_page: null,
      regulations_dot_gov_info: '',
      docket_ids: ['ATF-2021R-08F'],
    });
    const page = transformFederalRuleDossier(
      spec,
      doc.number,
      'legal',
      [],
      LOG_2024,
      undefined,
      undefined,
      { agenda: UNREAD, gaoReports: UNREAD, document: doc, history: [] },
      undefined,
      { first: '2024-01-02', last: '2024-12-20' },
      { today: '2026-12-24' }
    )!;
    assert.ok(page.legalPostureBanner);
    assert.match(page.legalPostureBanner.message, /check eCFR and court dockets for subsequent vacaturs, stays, or repeals/i);
    assert.ok(page.legalPostureBanner.links?.some((l) => l.destination?.kind === 'dashboard' && l.destination.insightId === 'agency-court-challenges'));
    assert.equal(page.identifiers.find((i) => i.label === 'FR citation')?.value, '88 FR 6478');
  });

  it('CMS Nursing Home Staffing (2024-08273) warns about Repeal IFR (2025-21792), and 2025-21792 populates docket & close date', () => {
    const repealIfr = docOf({});
    assert.equal(formatFrCitation(90, 55670, 55712), '90 FR 55670–55712');
    assert.deepEqual(extractRegulationsDocketIds([], JSON.stringify({ docket_id: 'CMS-2025-0412' })), ['CMS-2025-0412']);
    assert.equal(resolveCommentCloseDate(repealIfr), '2026-02-02');

    const ifrPage = transformFederalRuleDossier(
      spec,
      repealIfr.number,
      'legal',
      [],
      LOG_2024,
      undefined,
      undefined,
      { agenda: UNREAD, gaoReports: UNREAD, document: repealIfr, history: [] },
      undefined,
      { first: '2024-01-02', last: '2024-12-20' },
      { today: '2026-01-15' }
    )!;
    assert.equal(ifrPage.identifiers.find((i) => i.label === 'Docket')?.value, 'CMS-2025-0412');
    assert.equal(ifrPage.identifiers.find((i) => i.label === 'Comments close')?.value, 'Feb 2, 2026');
    assert.equal(ifrPage.externalLinks?.[0].label, 'Submit comment on Regulations.gov');
    assert.equal(ifrPage.externalLinks?.[0].primary, true);

    const originalRule = docOf({
      document_number: '2024-08273',
      publication_date: '2024-05-10',
      title: 'Minimum Staffing Standards for Long-Term Care Facilities',
      action: 'Final rule.',
      abstract: 'Establishes staffing standards. Applicability date May 10, 2026. Phase-in begins May 10, 2027.',
      effective_on: '2024-06-21',
      volume: 89,
      start_page: 40876,
    });
    const origPage = transformFederalRuleDossier(
      spec,
      originalRule.number,
      'legal',
      [],
      LOG_2024,
      undefined,
      undefined,
      { agenda: UNREAD, gaoReports: UNREAD, document: originalRule, history: [] },
      undefined,
      { first: '2024-01-02', last: '2024-12-20' },
      {
        today: '2026-01-15',
        cfrRows: [
          {
            key: '42-cfr-483',
            number: '2025-21792',
            date: '2025-12-03',
            name: 'Repeal of Minimum Staffing Standards for Long-Term Care Facilities',
            kind: 'Rule',
          },
        ],
      }
    )!;
    assert.equal(origPage.legalPostureBanner?.tone, 'err');
    assert.match(origPage.legalPostureBanner?.message ?? '', /2025-21792/);
    assert.equal(origPage.ruleActionCard?.phasedComplianceDates.length, 3);
  });

  it('CIRCIA correction (2024-12084) refuses referenced NPRM publication date Apr 4, 2024 and returns Jul 3, 2024', () => {
    const correction = docOf({
      document_number: '2024-12084',
      type: 'Proposed Rule',
      publication_date: '2024-06-03',
      title: 'Cyber Incident Reporting for Critical Infrastructure Act (CIRCIA) Reporting Requirements; Correction',
      action: 'Notice of proposed rulemaking; correction.',
      abstract: 'Corrects the NPRM published on April 4, 2024. Comments must be received on or before July 3, 2024.',
      comments_close_on: '2024-04-04',
      correction_of: '2024-06526',
    });
    const closeDate = resolveCommentCloseDate(correction, [
      {
        number: '2024-06526',
        kind: 'proposed',
        date: '2024-04-04',
        title: 'CIRCIA NPRM',
        action: 'Proposed rule',
        agency: 'CISA',
      },
    ]);
    assert.equal(closeDate, '2024-07-03');
  });

  it('HUD NSPIRE (2023-09693) and OCC Bank Merger (2024-21560): cross-RIN later CFR actions + expanded CFR list', () => {
    const nspire = docOf({
      document_number: '2023-09693',
      publication_date: '2023-05-11',
      title: 'HUD NSPIRE Final Rule',
      action: 'Final rule.',
      cfr_references: Array.from({ length: 12 }, (_, i) => `{"title":24,"part":"${900 + i}"}`),
    });
    const page = transformFederalRuleDossier(
      spec,
      nspire.number,
      'legal',
      [],
      LOG_2024,
      undefined,
      undefined,
      { agenda: UNREAD, gaoReports: UNREAD, document: nspire, history: [] },
      undefined,
      { first: '2024-01-02', last: '2024-12-20' },
      {
        today: '2026-01-15',
        cfrRows: [
          { key: '24-cfr-902', number: '2025-18988', date: '2025-09-30', name: 'NSPIRE Extension CPD', kind: 'Rule' },
          { key: '24-cfr-902', number: '2025-19070', date: '2025-09-30', name: 'NSPIRE Extension HCV/PBV', kind: 'Rule' },
        ],
      }
    )!;
    const cfrTable = page.tables.find((t) => t.id === 'rule-later-cfr-actions')!;
    assert.deepEqual(cfrTable.rows.map((r) => r.cells.scope), ['Different RIN', 'Different RIN']);
    assert.deepEqual(cfrTable.rows.map((r) => r.id), ['later-cfr-2025-19070', 'later-cfr-2025-18988']);
    assert.equal(page.identifiers.filter((i) => i.label === 'Regulation changed').length, 10);
    assert.equal(page.identifiers.find((i) => i.label === 'Also changed')?.value, '2 more parts');
    assert.equal(page.legalPostureBanner?.tone, 'warn');

    const occ = docOf({
      document_number: '2024-21560',
      publication_date: '2024-09-25',
      title: 'Business Combinations Under the Bank Merger Act',
      action: 'Final rule.',
      effective_on: '2025-01-01',
      cfr_references: ['{"title":12,"part":"5"}'],
      volume: 89,
      start_page: 78207,
    });
    const occPage = transformFederalRuleDossier(
      spec,
      occ.number,
      'legal',
      [],
      LOG_2024,
      undefined,
      undefined,
      { agenda: UNREAD, gaoReports: UNREAD, document: occ, history: [] },
      undefined,
      { first: '2024-01-02', last: '2024-12-20' },
      {
        today: '2026-01-15',
        cfrRows: [
          { key: '12-cfr-5', number: '2025-08500', date: '2025-05-15', name: 'Rescission of 2024 Bank Merger Act Rule', kind: 'Rule' },
        ],
      }
    )!;
    assert.equal(occPage.legalPostureBanner?.tone, 'err');
    assert.match(occPage.legalPostureBanner?.message ?? '', /2025-08500/);
    assert.match(occPage.subtitle, /89 FR 78207/);
  });

  it('Rule-to-State Action Card (ss-u9tb) + inline comments + LDA + CRA: strictly drops PII and escapes CSV formulas', () => {
    const doc = docOf({
      document_number: '2025-06008',
      publication_date: '2025-04-15',
      title: 'Medicare Advantage Policy Update (CMS-4208-F)',
      action: 'Final rule.',
      regulation_id_numbers: ['0938-AV40'],
      docket_ids: ['CMS-2024-0345'],
      regulations_dot_gov_info: '',
    });
    const page = transformFederalRuleDossier(
      spec,
      doc.number,
      'legal',
      [],
      LOG_2024,
      undefined,
      undefined,
      {
        agenda: UNREAD,
        gaoReports: {
          rows: [
            {
              report_id: 'GAO-25-1000',
              title: 'CMS Major Rule Report',
              published_date: '2025-04-29',
              url: 'https://www.gao.gov/products/gao-25-1000',
              major_rule_rins: ['0938-AV40'],
              major_rule_fr_citations: ['90 FR 15000'],
            },
          ],
          coverage: { state: 'complete', count: 1 },
        },
        document: doc,
        history: [],
      },
      undefined,
      { first: '2024-01-02', last: '2024-12-20' },
      {
        today: '2026-01-15',
        totalComments: 1200,
        commenterRows: [
          { comment_id: 'CMS-2024-0345-1', organization: 'California Hospital Association', posted_date: '2025-01-10' },
          { comment_id: 'CMS-2024-0345-2', organization: 'california hospital association', posted_date: '2025-01-12' },
          { comment_id: 'CMS-2024-0345-3', organization: 'Jane Doe', posted_date: '2025-01-13' },
          { comment_id: 'CMS-2024-0345-4', organization: 'Acme Corp alice@example.com', posted_date: '2025-01-14' },
          { comment_id: 'CMS-2024-0345-5', organization: 'Texas Hospital Association', posted_date: '2025-01-15' },
        ],
        lobbyingRows: [
          { filingUuid: 'uuid-1', year: '2025', client: 'Sylvamo', registrant: 'Firm A', income: 120000, description: '0938-AV40 CMS-4208-F advocacy', url: 'https://lda.senate.gov/filings/public/filing/uuid-1/print/' },
        ],
        lobbyingCoverage: { state: 'complete', count: 1 },
      }
    )!;
    assert.ok(page.ruleActionCard);
    assert.deepEqual(
      page.ruleActionCard.commenters.map((c) => c.commentId),
      ['CMS-2024-0345-1', 'CMS-2024-0345-5']
    );
    assert.deepEqual(page.ruleActionCard.stateOptions, ['CA', 'TX']);
    assert.match(page.ruleActionCard.craCue ?? '', /CRA 60-session-day window/);
    assert.equal(page.tables.find((t) => t.id === 'rule-lobbying')?.rows[0].cells.client, 'Sylvamo');
    assert.equal(page.tables.find((t) => t.id === 'rule-commenters')?.coverage?.state, 'partial_sample');
    assert.equal(page.tables.find((t) => t.id === 'rule-gao-reports')?.rows[0].cellSubtext?.report, 'FR citation: 90 FR 15000');

    const csvCa = buildRuleActionCardCsv(page.ruleActionCard, 'CA');
    assert.match(csvCa, /California Hospital Association/);
    assert.doesNotMatch(csvCa, /Jane Doe|alice@example\.com|Texas Hospital/);

    const csvFormula = buildRuleActionCardCsv(
      {
        ...page.ruleActionCard,
        commenters: [
          {
            organization: '=HYPERLINK("https://evil.example","Click")',
            commentId: 'CMS-2024-0345-9',
            postedDate: '2025-01-15',
            url: 'https://www.regulations.gov/comment/CMS-2024-0345-9',
            state: 'TX',
          },
        ],
      },
      'TX'
    );
    assert.match(csvFormula, /"'=HYPERLINK/);
  });

  it('overlapping 2024 review with zero held meetings shows "0 (2024 only)"', () => {
    const page = transformFederalRuleDossier(
      spec,
      '0938-AV11',
      'legal',
      [{ rin: '0938-AV11', agency_name: 'CMS', title: 'Fees', stage: 'Final Rule', received_date: '2024-05-01', concluded_date: '2024-06-20', review_status: 'Concluded' }],
      LOG_2024,
      undefined,
      undefined,
      undefined,
      undefined,
      { first: '2024-01-02', last: '2024-12-20' }
    )!;
    assert.equal(page.stats.find((s) => s.label === 'Meetings with outside groups')?.value, '0 (2024 only)');
  });
});
