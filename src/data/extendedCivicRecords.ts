import { CIVIC_RECORDS } from './civicGraph.ts';
import type { CivicRecord, EntityTemplate } from '../types/civic.ts';

/**
 * Adds structured domain sections (lifecycle steppers, sortable data tables,
 * and topic tags) onto the existing core records without duplicating civicGraph.ts.
 */
const RECORD_ENHANCEMENTS: Record<string, Partial<CivicRecord>> = {
  'sen-elena-vance': {
    template: 'person',
    topics: ['energy', 'environment', 'budget'],
    tables: [
      {
        id: 'vance-disclosures',
        title: 'Recent Senate Financial Disclosure Transactions',
        subtitle: 'Under the STOCK Act, senators report stock and bond trades over $1,000 within 45 days in dollar ranges rather than exact amounts.',
        sourceTable: 'senate_disclosure_transactions',
        columns: [
          { key: 'date', label: 'Date', mono: true },
          { key: 'asset', label: 'Asset' },
          { key: 'type', label: 'Type' },
          { key: 'amount', label: 'Reported Range', align: 'right', mono: true },
        ],
        rows: [
          {
            id: 'tx-v1',
            cells: {
              date: 'Nov 08, 2026',
              asset: 'U.S. Treasury 5-Year Note',
              type: 'Purchase',
              amount: '$15,001 - $50,000',
            },
            sortValues: { date: '2026-11-08', amount: 50000 },
            stafferNote: 'PTR Report #SD-2026-04118 · Spouse joint account',
          },
          {
            id: 'tx-v2',
            cells: {
              date: 'Aug 19, 2026',
              asset: 'Vanguard Total Stock Market Index (VTI)',
              type: 'Purchase',
              amount: '$50,001 - $100,000',
            },
            sortValues: { date: '2026-08-19', amount: 100000 },
            stafferNote: 'PTR Report #SD-2026-02891 · Broad diversified ETF',
          },
          {
            id: 'tx-v3',
            cells: {
              date: 'Apr 02, 2026',
              asset: 'Ohio Municipal Infrastructure Bond',
              type: 'Sale (Full)',
              amount: '$15,001 - $50,000',
            },
            sortValues: { date: '2026-04-02', amount: 50000 },
            stafferNote: 'PTR Report #SD-2026-01104 · Divested prior to H.R. 4182 markup',
          },
        ],
        visual: {
          kind: 'range-bar',
          minBound: 10_000,
          maxBound: 250_000,
          ticks: [
            { value: 15_000, label: '$15K' },
            { value: 50_000, label: '$50K' },
            { value: 100_000, label: '$100K' },
            { value: 250_000, label: '$250K' },
          ],
          legend: [
            { key: 'purchase', label: 'Purchase', color: '#245c3a' },
            { key: 'sale', label: 'Sale', color: '#b84434' },
          ],
          items: [
            {
              id: 'tx-v1',
              label: 'U.S. Treasury 5-Year Note',
              sublabel: 'Spouse joint',
              lowValue: 15_001,
              highValue: 50_000,
              rangeLabel: '$15,001 - $50,000',
              directionKey: 'purchase',
              directionLabel: 'Purchase',
              color: '#245c3a',
              dateLabel: 'Nov 08, 2026',
              detail: 'Fixed-income Treasury note held in spouse joint account.',
              stafferNote: 'PTR Report #SD-2026-04118',
            },
            {
              id: 'tx-v2',
              label: 'Vanguard Total Stock Market Index (VTI)',
              sublabel: 'Broad ETF',
              lowValue: 50_001,
              highValue: 100_000,
              rangeLabel: '$50,001 - $100,000',
              directionKey: 'purchase',
              directionLabel: 'Purchase',
              color: '#245c3a',
              dateLabel: 'Aug 19, 2026',
              detail: 'Broad diversified market index ETF.',
              stafferNote: 'PTR Report #SD-2026-02891',
            },
            {
              id: 'tx-v3',
              label: 'Ohio Municipal Infrastructure Bond',
              sublabel: 'Divested',
              lowValue: 15_001,
              highValue: 50_000,
              rangeLabel: '$15,001 - $50,000',
              directionKey: 'sale',
              directionLabel: 'Sale (Full)',
              color: '#b84434',
              dateLabel: 'Apr 02, 2026',
              detail: 'Divested prior to H.R. 4182 Senate Energy committee markup.',
              stafferNote: 'PTR Report #SD-2026-01104',
            },
          ],
        },
      },
    ],
  },
  'rep-marcus-thorne': {
    template: 'person',
    topics: ['energy', 'budget'],
    tables: [
      {
        id: 'thorne-disclosures',
        title: 'Recent House Financial Disclosure Transactions',
        subtitle: 'Under the STOCK Act, House members report stock and bond trades over $1,000 within 45 days in dollar ranges.',
        sourceTable: 'house_disclosure_transactions',
        columns: [
          { key: 'date', label: 'Date', mono: true },
          { key: 'asset', label: 'Asset' },
          { key: 'type', label: 'Type' },
          { key: 'amount', label: 'Reported Range', align: 'right', mono: true },
        ],
        rows: [
          {
            id: 'tx-t1',
            cells: {
              date: 'Oct 22, 2026',
              asset: 'U.S. Treasury 6-Month T-Bill',
              type: 'Purchase',
              amount: '$50,001 - $100,000',
            },
            sortValues: { date: '2026-10-22', amount: 100000 },
            stafferNote: 'House PTR #HD-2026-08914 · Filed within 14 days',
          },
          {
            id: 'tx-t2',
            cells: {
              date: 'Jun 11, 2026',
              asset: 'S&P 500 Index ETF (SPY)',
              type: 'Purchase',
              amount: '$15,001 - $50,000',
            },
            sortValues: { date: '2026-06-11', amount: 50000 },
            stafferNote: 'House PTR #HD-2026-04120 · Diversified index fund',
          },
        ],
        visual: {
          kind: 'range-bar',
          minBound: 10_000,
          maxBound: 250_000,
          ticks: [
            { value: 15_000, label: '$15K' },
            { value: 50_000, label: '$50K' },
            { value: 100_000, label: '$100K' },
            { value: 250_000, label: '$250K' },
          ],
          legend: [{ key: 'purchase', label: 'Purchase', color: '#245c3a' }],
          items: [
            {
              id: 'tx-t1',
              label: 'U.S. Treasury 6-Month T-Bill',
              sublabel: 'Self',
              lowValue: 50_001,
              highValue: 100_000,
              rangeLabel: '$50,001 - $100,000',
              directionKey: 'purchase',
              directionLabel: 'Purchase',
              color: '#245c3a',
              dateLabel: 'Oct 22, 2026',
              detail: 'Short-term Treasury bill disclosed within 14 days of purchase.',
              stafferNote: 'House PTR #HD-2026-08914',
            },
            {
              id: 'tx-t2',
              label: 'S&P 500 Index ETF (SPY)',
              sublabel: 'Broad ETF',
              lowValue: 15_001,
              highValue: 50_000,
              rangeLabel: '$15,001 - $50,000',
              directionKey: 'purchase',
              directionLabel: 'Purchase',
              color: '#245c3a',
              dateLabel: 'Jun 11, 2026',
              detail: 'Diversified S&P 500 index fund.',
              stafferNote: 'House PTR #HD-2026-04120',
            },
          ],
        },
      },
    ],
  },
  'hr-4182-clean-grid': {
    template: 'bill',
    topics: ['energy', 'environment', 'budget'],
    lifecycle: {
      title: 'Legislative Progress',
      subtitle: 'Step-by-step path of H.R. 4182 from introduction to Public Law 119-84.',
      stages: [
        { label: 'Introduced', date: 'Mar 19, 2026', detail: 'House Energy & Commerce', status: 'complete' },
        { label: 'CBO Scored', date: 'Aug 04, 2026', detail: '+$3.1B 10-yr deficit', status: 'complete' },
        { label: 'Passed House', date: 'Sep 30, 2026', detail: '268-161 bipartisan', status: 'complete' },
        { label: 'Passed Senate', date: 'Oct 14, 2026', detail: '62-38 (14 crossovers)', status: 'complete' },
        { label: 'Signed Law', date: 'Oct 29, 2026', detail: 'Public Law 119-84', status: 'complete' },
      ],
    },
    tables: [
      {
        id: 'hr4182-diffs',
        title: 'Key Section Changes & U.S. Code Impact',
        subtitle: 'Major text revisions between House draft and enrolled law.',
        sourceTable: 'section_diffs',
        columns: [
          { key: 'section', label: 'Section', mono: true },
          { key: 'change', label: 'Plain-English Change' },
          { key: 'usc', label: 'U.S. Code', mono: true },
          { key: 'cost', label: '10-Yr Cost', align: 'right', mono: true },
        ],
        rows: [
          {
            id: 'diff-1',
            cells: {
              section: 'Sec. 201',
              change: 'Sets 2-year FERC deadline for interstate power-line permits',
              usc: '16 U.S.C. 824p',
              cost: '+$0.4B',
            },
            sortValues: { cost: 400 },
            inlineVisuals: {
              cost: {
                kind: 'diverging-bar',
                value: 400,
                max: 8400,
                sublabel: 'Outlay',
              },
            },
            stafferNote: 'Amended by S.Amdt. 2411 (Senate Energy markup)',
            targetRecordId: 'rule-ferc-grid-siting-2026',
          },
          {
            id: 'diff-2',
            cells: {
              section: 'Sec. 304',
              change: 'Creates $8.4B federal matching grants for high-voltage lines',
              usc: '42 U.S.C. 18715',
              cost: '+$8.4B',
            },
            sortValues: { cost: 8400 },
            inlineVisuals: {
              cost: {
                kind: 'diverging-bar',
                value: 8400,
                max: 8400,
                sublabel: 'Grant spending',
              },
            },
            stafferNote: 'Offset by Sec. 502 corridor lease fees (-$5.3B; net +$3.1B)',
          },
          {
            id: 'diff-4',
            cells: {
              section: 'Sec. 502',
              change: 'Collects federal transmission corridor lease & right-of-way fees',
              usc: '43 U.S.C. 1764',
              cost: '-$5.3B',
            },
            sortValues: { cost: -5300 },
            inlineVisuals: {
              cost: {
                kind: 'diverging-bar',
                value: -5300,
                max: 8400,
                sublabel: 'Revenue offset',
              },
            },
            stafferNote: 'CBO Estimate Card #62409 · Offsets 63% of Sec. 304 grants',
          },
          {
            id: 'diff-3',
            cells: {
              section: 'Sec. 412',
              change: 'Requires regional grid operators to publish congestion costs quarterly',
              usc: '16 U.S.C. 824d',
              cost: '+$0.1B',
            },
            sortValues: { cost: 100 },
            inlineVisuals: {
              cost: {
                kind: 'diverging-bar',
                value: 100,
                max: 8400,
                sublabel: 'Admin cost',
              },
            },
            stafferNote: 'Added in House floor Manager Amendment',
          },
        ],
      },
    ],
  },
  'cbo-budget-outlook': {
    template: 'agency',
    topics: ['budget'],
  },
  'epa-agency': {
    template: 'agency',
    topics: ['environment', 'energy'],
    tables: [
      {
        id: 'epa-active-rules',
        title: 'Major EPA Rules & Dockets',
        subtitle: 'Active rules tracked across the Unified Agenda, Regulations.gov, and OIRA.',
        sourceTable: 'unified_agenda',
        columns: [
          { key: 'rule', label: 'Rule Title' },
          { key: 'rin', label: 'RIN', mono: true },
          { key: 'stage', label: 'Stage' },
          { key: 'comments', label: 'Comments', align: 'right', mono: true },
        ],
        rows: [
          {
            id: 'epa-r1',
            cells: {
              rule: 'Steam Electric Power Plant Clean Water Rule',
              rin: '2040-AG12',
              stage: 'Final (Challenged)',
              comments: '42,810',
            },
            sortValues: { comments: 42810 },
            inlineVisuals: {
              comments: { kind: 'bar', value: 42810, max: 42810, tone: 'forest' },
            },
            stafferNote: 'Docket EPA-HQ-OW-2025-0411 · 40 CFR Part 423',
            targetRecordId: 'rule-epa-clean-water-2026',
          },
          {
            id: 'epa-r2',
            cells: {
              rule: 'PFAS Drinking Water Monitoring Update',
              rin: '2040-AG38',
              stage: 'Proposed Rule',
              comments: '18,440',
            },
            sortValues: { comments: 18440 },
            inlineVisuals: {
              comments: { kind: 'bar', value: 18440, max: 42810, tone: 'teal' },
            },
            stafferNote: 'Docket EPA-HQ-OW-2026-0118 · 40 CFR Part 141',
          },
          {
            id: 'epa-r3',
            cells: {
              rule: 'Heavy-Duty Truck Emissions Phase 4',
              rin: '2060-AV91',
              stage: 'OIRA Review',
              comments: '31,205',
            },
            sortValues: { comments: 31205 },
            inlineVisuals: {
              comments: { kind: 'bar', value: 31205, max: 42810, tone: 'marigold' },
            },
            stafferNote: 'Docket EPA-HQ-OAR-2025-0722 · 40 CFR Part 1036',
          },
        ],
      },
    ],
  },
  'ftc-agency': {
    template: 'agency',
    topics: ['healthcare', 'environment'],
  },
  'case-apex-v-epa': {
    template: 'court_case',
    topics: ['energy', 'environment'],
    lifecycle: {
      title: 'Case Posture & Procedural History',
      subtitle: 'D.C. Circuit review of EPA Clean Water Rule (No. 24-1108).',
      stages: [
        { label: 'Petition Filed', date: 'May 11, 2026', detail: 'Apex challenges 40 CFR 423', status: 'complete' },
        { label: 'Stay Denied', date: 'Jul 02, 2026', detail: 'Rule remains active', status: 'complete' },
        { label: 'Briefing Closed', date: 'Sep 18, 2026', detail: '22 amicus briefs', status: 'complete' },
        { label: 'Oral Argument', date: 'Nov 14, 2026', detail: '3-judge D.C. Cir. panel', status: 'current' },
        { label: 'Panel Opinion', date: 'Est. Spring 2027', detail: 'Decision pending', status: 'upcoming' },
      ],
    },
    tables: [
      {
        id: 'apex-precedents',
        title: 'Key Cited Precedents',
        subtitle: 'Major Supreme Court and D.C. Circuit rulings cited in briefs.',
        sourceTable: 'court_citation_map',
        columns: [
          { key: 'caseName', label: 'Precedent' },
          { key: 'citation', label: 'Citation', mono: true },
          { key: 'role', label: 'Why Cited' },
        ],
        rows: [
          {
            id: 'prec-1',
            cells: {
              caseName: 'Loper Bright Enterprises v. Raimondo',
              citation: '603 U.S. 369 (2024)',
              role: 'Limits agency deference; courts read Clean Water Act text directly',
            },
            inlineVisuals: {
              caseName: {
                kind: 'stance',
                stanceLabel: 'Cited by Petitioner (Apex Energy)',
                tone: 'crimson',
              },
            },
            stafferNote: 'SCDB case_id 2023-054 · Cited 14 times by petitioner Apex Energy',
          },
          {
            id: 'prec-2',
            cells: {
              caseName: 'West Virginia v. EPA',
              citation: '597 U.S. 697 (2022)',
              role: 'Major Questions Doctrine limits on agency economic rules',
            },
            inlineVisuals: {
              caseName: {
                kind: 'stance',
                stanceLabel: 'Cited by Petitioner (Apex Energy)',
                tone: 'crimson',
              },
            },
            stafferNote: 'SCDB case_id 2021-058 · Cited on zero-discharge filter cost',
          },
          {
            id: 'prec-3',
            cells: {
              caseName: 'Entergy Corp. v. Riverkeeper, Inc.',
              citation: '556 U.S. 208 (2009)',
              role: 'EPA authority to weigh cost and technology under Clean Water Act',
            },
            inlineVisuals: {
              caseName: {
                kind: 'stance',
                stanceLabel: 'Cited by Defense (DOJ / EPA)',
                tone: 'forest',
              },
            },
            stafferNote: 'SCDB case_id 2008-041 · Cited by DOJ defense brief',
          },
        ],
      },
    ],
  },
  'case-ftc-v-meridian': {
    template: 'court_case',
    topics: ['healthcare'],
    lifecycle: {
      title: 'Antitrust Trial Posture',
      subtitle: 'U.S. District Court, S.D.N.Y. (No. 25-cv-0412).',
      stages: [
        { label: 'Complaint Filed', date: 'Aug 18, 2026', detail: 'FTC & DOJ Clayton Act Sec. 7', status: 'complete' },
        { label: 'TRO Entered', date: 'Aug 24, 2026', detail: 'Merger paused during review', status: 'complete' },
        { label: 'Discovery', date: 'Oct 20, 2026', detail: 'CMS & IRS 990 data admitted', status: 'complete' },
        { label: 'Evidentiary Hearing', date: 'Dec 04, 2026', detail: 'Closing arguments complete', status: 'current' },
        { label: 'Injunction Ruling', date: 'Est. Jan 2027', detail: 'Hon. David Callahan presiding', status: 'upcoming' },
      ],
    },
  },
  'apex-energy-corp': {
    template: 'organization',
    topics: ['energy', 'environment'],
  },
  'meridian-health-systems': {
    template: 'organization',
    topics: ['healthcare'],
  },
};

/**
 * Additional records powering the new templates (Judge, Lobbyist/Revolving Door,
 * Individual Rule/Docket, Open-Comment Rule, Congressional Committee, and Place/ZIP).
 */
const ADDITIONAL_RECORDS: CivicRecord[] = [
  {
    id: 'judge-david-callahan',
    entityUid: 'jud_fjc_1396520',
    name: 'Hon. David Callahan',
    subtitle: 'U.S. District Judge · S.D.N.Y. (Manhattan) · Appointed by President Obama (2016, Confirmed 81-16)',
    branch: 'judicial',
    kind: 'Judge',
    template: 'person',
    jurisdiction: 'U.S. District Court, S.D.N.Y. (Manhattan)',
    updatedDate: 'Dec 10, 2026',
    plainSummary:
      'David Callahan is a federal trial judge in Manhattan (Southern District of New York), appointed by President Barack Obama in 2016 and confirmed 81-16 by the U.S. Senate after serving as an Assistant U.S. Attorney. Public court records show his 148 published opinions, annual financial disclosure filings, and active antitrust dockets.',
    whyItMatters:
      'Federal district judges decide whether multi-billion-dollar hospital mergers can close or whether federal rules take effect while appeals play out.',
    takeaways: [
      'Presiding over United States & FTC v. Meridian Health Systems, with a preliminary injunction ruling expected in January 2027.',
      'Published 148 written opinions in CourtListener with an 88% affirmance rate on Second Circuit appeal.',
      'Annual judicial disclosures show $1.4M in broad index funds and NY municipal bonds (exempt from recusal under federal ethics law 28 U.S.C. 455) and zero individual healthcare stocks.',
    ],
    stafferBrief:
      'FJC NID 1396520 / CourtListener person_id 8419. Confirmed by U.S. Senate (81-16) in 2016. Linked via court_people.fjc_id -> fjc_judges.jid_raw and court_financial_disclosures.person_id across 10 annual filing years (2016-2025).',
    identifiers: [
      { label: 'FJC Judge NID', value: '1396520' },
      { label: 'CourtListener ID', value: 'CL-P-8419' },
      { label: 'Court ID', value: 'nysd (S.D.N.Y.)' },
      { label: 'Disclosure Filings', value: '10 Annual Reports' },
    ],
    stats: [
      {
        label: 'Written Opinions',
        value: '148',
        plainNote: 'Published federal rulings',
        stafferNote: 'court_opinions · author_id=8419',
      },
      {
        label: 'Active Major Dockets',
        value: '24',
        plainNote: 'Civil & antitrust cases',
        stafferNote: 'court_dockets · nysd',
      },
      {
        label: 'Disclosed Assets',
        value: '$1.4M',
        plainNote: 'Index funds & municipal bonds',
        stafferNote: 'court_financial_disclosure_investments',
      },
      {
        label: 'Recusal Conflicts',
        value: '0',
        plainNote: 'No healthcare holdings flagged',
        stafferNote: 'Cross-checked vs. Meridian EIN',
      },
    ],
    moneySectionTitle: 'Disclosed Judicial Holdings (2025 Filing)',
    moneySectionNote: 'Public Judicial Conference financial disclosure report.',
    moneyItems: [
      {
        label: 'Broad U.S. & International Equity Index Funds',
        amountUsd: 890_000,
        sharePct: 64,
        sourceLabel: 'Judicial Financial Disclosure (Part VII)',
        filingRef: 'court_financial_disclosure_investments · Exempt Mutual Funds',
      },
      {
        label: 'New York & Treasury Municipal Bonds',
        amountUsd: 350_000,
        sharePct: 25,
        sourceLabel: 'Judicial Financial Disclosure (Part VII)',
        filingRef: 'court_financial_disclosure_investments · Fixed Income',
      },
      {
        label: 'Cash & Money Market Accounts',
        amountUsd: 160_000,
        sharePct: 11,
        sourceLabel: 'Judicial Financial Disclosure (Part VII)',
        filingRef: 'court_financial_disclosure_investments · Cash',
      },
    ],
    scorecardSectionTitle: 'Judicial Record Metrics',
    scorecards: [
      {
        group: 'Second Circuit Affirmance Rate',
        topic: 'Appellate review of written rulings',
        score: 88,
        maxScore: 100,
        cycle: '2017-2026',
        plainNote: '88% of appealed rulings were upheld by the federal appeals court.',
        stafferMethodology: 'court_opinion_clusters joined to appellate dispositions',
      },
      {
        group: 'Financial Disclosure Timeliness',
        topic: 'Annual Ethics in Government filings',
        score: 100,
        maxScore: 100,
        cycle: '2016-2025',
        plainNote: 'Filed all 10 annual financial disclosures on time with zero late amendments.',
        stafferMethodology: 'court_financial_disclosures · on-time filing audit',
      },
    ],
    tables: [
      {
        id: 'callahan-dockets',
        title: 'Notable Presided Dockets',
        subtitle: 'High-impact cases assigned to Judge Callahan.',
        sourceTable: 'court_dockets',
        columns: [
          { key: 'caseName', label: 'Case' },
          { key: 'docket', label: 'Docket No.', mono: true },
          { key: 'status', label: 'Status' },
        ],
        rows: [
          {
            id: 'cd-1',
            cells: {
              caseName: 'United States & FTC v. Meridian Health Systems',
              docket: '25-cv-0412',
              status: 'Injunction Ruling Pending',
            },
            inlineVisuals: {
              status: {
                kind: 'stance',
                stanceLabel: 'Active · Est. ruling Jan 2027',
                tone: 'marigold',
              },
            },
            stafferNote: 'Clayton Act Sec. 7 hospital merger challenge',
            targetRecordId: 'case-ftc-v-meridian',
          },
          {
            id: 'cd-2',
            cells: {
              caseName: 'SEC v. Harborlight Credit Advisors',
              docket: '24-cv-8190',
              status: 'Consent Judgment ($42M)',
            },
            inlineVisuals: {
              status: {
                kind: 'stance',
                stanceLabel: 'Resolved · Closed Jun 2026',
                tone: 'forest',
              },
            },
            stafferNote: 'Securities Exchange Act enforcement · Closed Jun 2026',
          },
        ],
      },
    ],
    events: [
      {
        id: 'ev-callahan-1',
        date: 'Dec 04, 2026',
        branch: 'judicial',
        stream: 'courts',
        title: 'Heard Closing Arguments in FTC v. Meridian Health Systems',
        outcome: 'Ruling Expected Jan 2027',
        tone: 'caution',
        plainDetail: 'Questioned hospital economists on ER wait times and local insurance rates.',
        stafferCitation: 'S.D.N.Y. 25-cv-0412 · Minute Entry #142',
        ddkTable: 'court_dockets',
      },
      {
        id: 'ev-callahan-2',
        date: 'May 15, 2026',
        branch: 'judicial',
        stream: 'money',
        title: 'Filed 2025 Annual Judicial Financial Disclosure Report',
        outcome: 'Public Filing',
        tone: 'neutral',
        plainDetail: 'Reported $1.4M in diversified index funds and bonds with no individual company stocks.',
        stafferCitation: 'court_financial_disclosures · ID 99241',
        ddkTable: 'court_financial_disclosures',
      },
    ],
    links: [
      {
        targetId: 'case-ftc-v-meridian',
        branch: 'judicial',
        role: 'Presiding Judge',
        plainWhy: 'Deciding whether to block Meridian Health Systems from buying three competing hospitals.',
        stafferJoinKey: 'court_dockets.assigned_to_id = 8419',
      },
      {
        targetId: 'ftc-agency',
        branch: 'executive',
        role: 'Plaintiff Agency',
        plainWhy: 'FTC attorneys argued their merger challenge before Judge Callahan.',
        stafferJoinKey: 'court_dockets.party_agency = FTC',
      },
      {
        targetId: 'meridian-health-systems',
        branch: 'money',
        role: 'Defendant Organization',
        plainWhy: 'Hospital chain seeking court approval for its $2.9B acquisition.',
        stafferJoinKey: 'court_dockets.defendant_ein = 13-3910421',
      },
    ],
    ddkTables: [
      {
        tableName: 'court_people',
        plainRole: 'Federal judge biography and court assignments',
        filterHint: "WHERE fjc_id = '1396520'",
      },
      {
        tableName: 'fjc_judges',
        plainRole: 'Federal Judicial Center confirmation and tenure history',
        filterHint: "WHERE nid = '1396520'",
      },
      {
        tableName: 'court_financial_disclosures',
        plainRole: 'Annual judicial investment, gift, and position filings',
        filterHint: 'WHERE person_id = 8419',
      },
    ],
    searchAliases: ['judge callahan', 'david callahan', '1396520', 'sdny', 'nysd', 'judge'],
    topics: ['healthcare'],
  },
  {
    id: 'lobbyist-claire-bennett',
    entityUid: 'per_lda_40119822',
    name: 'Claire Bennett',
    subtitle: 'Registered Lobbyist · Former DOE Senior Counsel · Witness & Revolving-Door Match',
    branch: 'money',
    kind: 'Lobbyist',
    template: 'person',
    jurisdiction: 'Washington, D.C. (Senate LDA)',
    updatedDate: 'Dec 06, 2026',
    plainSummary:
      'Claire Bennett served as Senior Counsel at the Department of Energy (2021-May 2024) before registering in June 2025 as a federal lobbyist at Potomac Grid Advisors after observing the federal 1-year agency cooling-off period (18 U.S.C. 207). Public records link her prior government hearing testimony directly to her 2026 lobbying disclosures for electric utilities including Apex Energy Corp.',
    whyItMatters:
      'Tracking when former senior agency officials register to lobby Congress or agencies on the same energy and water rules they once shaped helps citizens spot revolving-door influence.',
    takeaways: [
      'Verified cross-registry identity matching connects her 2023 DOE congressional testimony directly to her 2025-2026 Senate lobbying filings (covered official disclosure).',
      'Reported $1.85M in lobbying activity across 4 energy clients in 2026, led by Apex Energy Corp ($920K) on H.R. 4182 grid siting and EPA water rules.',
      'Attended an April 4, 2026 White House OIRA review meeting on EPA power-plant water standards alongside Apex Energy executives.',
    ],
    stafferBrief:
      'Senate LDA lobbyist_id 40119822 resolved via person_identity_decisions.external_native_id to DOE witness_key a49c2b018f4412e0 (2023 Senate Energy hearing). Active covered-official disclosure under 2 U.S.C. 1603(b)(6).',
    identifiers: [
      { label: 'LDA Lobbyist ID', value: '40119822' },
      { label: 'Witness Key', value: 'a49c2b018f4412e0' },
      { label: 'Prior Covered Role', value: 'DOE Senior Counsel (2021-2024)' },
      { label: 'Primary Firm', value: 'Potomac Grid Advisors' },
    ],
    stats: [
      {
        label: '2026 Client Spend',
        value: '$1.85M',
        plainNote: 'Across 4 energy clients',
        stafferNote: 'lobbying_quarterly_profiles · FY2026',
      },
      {
        label: 'Active Clients',
        value: '4',
        plainNote: 'Utilities & grid developers',
        stafferNote: 'lobbying_clients · active=true',
      },
      {
        label: 'Covered Gov Role',
        value: 'DOE',
        plainNote: 'Senior Counsel until 2024',
        stafferNote: 'LDA Covered Official Disclosure',
      },
      {
        label: 'OIRA Meetings',
        value: '3',
        plainNote: 'White House rule reviews',
        stafferNote: 'oira_meetings · attendee match',
      },
    ],
    moneySectionTitle: '2026 Lobbying Filings by Client',
    moneySectionNote: 'Quarterly Senate Lobbying Disclosure Act (LDA) reports where Claire Bennett is listed.',
    moneyItems: [
      {
        label: 'Apex Energy Corp (Grid Siting & EPA Water Rules)',
        amountUsd: 920_000,
        sharePct: 50,
        sourceLabel: 'Senate LDA Q1-Q3 2026 Reports',
        filingRef: 'lobbying_filings · Issue Codes ENG, ENV',
      },
      {
        label: 'Midwest Transmission Coalition',
        amountUsd: 540_000,
        sharePct: 29,
        sourceLabel: 'Senate LDA Q1-Q3 2026 Reports',
        filingRef: 'lobbying_filings · Issue Code ENG',
      },
      {
        label: 'Great Lakes Industrial Power Users',
        amountUsd: 390_000,
        sharePct: 21,
        sourceLabel: 'Senate LDA Q1-Q3 2026 Reports',
        filingRef: 'lobbying_filings · Issue Code UTI',
      },
    ],
    scorecardSectionTitle: 'Revolving-Door Identity Signals',
    scorecards: [
      {
        group: 'Cross-Registry Identity Confidence',
        topic: 'Witness appearance to LDA lobbyist match',
        score: 99,
        maxScore: 100,
        cycle: '2026',
        plainNote: 'Confirmed match between her 2023 DOE testimony and 2026 lobbying filings.',
        stafferMethodology: 'person_identity_decisions · deterministic + covered-position match',
      },
    ],
    events: [
      {
        id: 'ev-bennett-1',
        date: 'Oct 18, 2026',
        branch: 'money',
        stream: 'money',
        title: 'Filed Q3 2026 Senate Lobbying Disclosure for Apex Energy Corp',
        outcome: '$310K Q3 Spend',
        tone: 'neutral',
        plainDetail: 'Lobbied Senate Energy committee staff on H.R. 4182 transmission cost allocation.',
        stafferCitation: 'lobbying_filings · LDA Q3 2026 (ENG, ENV)',
        ddkTable: 'lobbying_filings',
      },
      {
        id: 'ev-bennett-2',
        date: 'Jul 09, 2026',
        branch: 'money',
        stream: 'money',
        title: 'Matched as Former DOE Counsel in Revolving-Door Registry',
        outcome: 'Covered Official Flag',
        tone: 'caution',
        plainDetail: 'Public identity matching linked her prior Energy Department counsel role to active utility lobbying.',
        stafferCitation: 'person_identity_decisions · lobbyist_id 40119822',
        ddkTable: 'person_identity_decisions',
      },
    ],
    links: [
      {
        targetId: 'apex-energy-corp',
        branch: 'money',
        role: 'Primary Lobbying Client',
        plainWhy: 'Represents Apex Energy before Congress and White House regulatory reviewers.',
        stafferJoinKey: 'lobbying_activity_lobbyists.lobbyist_id = 40119822',
      },
      {
        targetId: 'cmte-senate-energy',
        branch: 'legislative',
        role: 'Lobbied Committee & Past Witness',
        plainWhy: 'Testified before this committee as a DOE official in 2023 and lobbied it in 2026.',
        stafferJoinKey: 'witness_appearance_decisions.witness_key = a49c2b018f4412e0',
      },
      {
        targetId: 'rule-epa-clean-water-2026',
        branch: 'executive',
        role: 'OIRA Meeting Attendee',
        plainWhy: 'Attended an outside-party White House review meeting on EPA power-plant water limits.',
        stafferJoinKey: 'oira_meetings.rin = 2040-AG12',
      },
    ],
    ddkTables: [
      {
        tableName: 'person_identity_decisions',
        plainRole: 'Cross-registry matches linking former officials and witnesses to lobbyists',
        filterHint: "WHERE external_native_id = '40119822'",
      },
      {
        tableName: 'lobbying_activity_lobbyists',
        plainRole: 'Individual lobbyists and covered government positions per filing',
        filterHint: "WHERE lobbyist_id = '40119822'",
      },
      {
        tableName: 'lobbying_filings',
        plainRole: 'Quarterly Senate LDA client and issue reports',
        filterHint: "WHERE registrant_name ILIKE '%Potomac Grid%'",
      },
    ],
    searchAliases: ['claire bennett', '40119822', 'revolving door', 'lobbyist', 'potomac grid'],
    topics: ['energy', 'environment'],
  },
  {
    id: 'rule-epa-clean-water-2026',
    entityUid: 'reg_rin_2040-AG12',
    name: 'EPA Clean Water Rule (RIN 2040-AG12)',
    subtitle: '40 CFR Part 423 · Power-Plant Wastewater Standards · Final Rule Challenged in D.C. Cir.',
    branch: 'executive',
    kind: 'Federal Rule',
    template: 'rule',
    jurisdiction: 'EPA · Docket EPA-HQ-OW-2022-0128',
    updatedDate: 'Nov 14, 2026',
    plainSummary:
      'Issued under Sections 301 and 304 of the Clean Water Act, this EPA rule requires 140 coal and gas power plants to install zero-discharge water filters by 2029 to keep heavy metals out of rivers and drinking-water supplies. Over 42,800 citizens, cities, and companies filed public comments before the rule became final on May 4, 2026.',
    whyItMatters:
      'Protects drinking-water intakes downstream from 140 power plants (EPA estimates $3.1B in 10-year health savings) while adding roughly $480M/year in utility compliance costs, triggering a federal appeals court battle.',
    takeaways: [
      'Completed White House OIRA review on April 12, 2026 (94 days) after 19 logged outside-party meetings with utilities, municipal water groups, and unions.',
      'Drew 42,810 public comments on Regulations.gov, including technical cost objections filed by Apex Energy Corp.',
      'Currently active (compliance deadline 2029) while a three-judge D.C. Circuit panel deliberates following November 14, 2026 oral arguments.',
    ],
    stafferBrief:
      'RIN 2040-AG12 / Docket EPA-HQ-OW-2022-0128 / Proceeding proc_2040_ag12. Amends 40 CFR Part 423 under Clean Water Act Sec. 301 & 304. Major rule under CRA (5 U.S.C. 804). OIRA EO 12866 review lasted 94 days with 19 external meetings.',
    identifiers: [
      { label: 'Rule RIN', value: '2040-AG12' },
      { label: 'Docket ID', value: 'EPA-HQ-OW-2022-0128' },
      { label: 'CFR Citation', value: '40 CFR Part 423' },
      { label: 'FR Document', value: '2023-20219' },
    ],
    stats: [
      {
        label: 'Public Comments',
        value: '42,810',
        plainNote: 'Citizens, cities & utilities',
        stafferNote: 'comments · docket_id EPA-HQ-OW-2025-0411',
      },
      {
        label: 'OIRA Review Time',
        value: '94 days',
        plainNote: 'White House budget review',
        stafferNote: 'oira_reviews · EO 12866',
      },
      {
        label: 'OIRA Meetings',
        value: '19',
        plainNote: 'Outside-party lobbying meetings',
        stafferNote: 'oira_meetings · rin=2040-AG12',
      },
      {
        label: 'Est. Compliance Cost',
        value: '$480M/yr',
        plainNote: 'Across 140 power plants',
        stafferNote: 'EPA RIA · 2026 dollars',
      },
    ],
    lifecycle: {
      title: 'Rulemaking Progress',
      subtitle: 'Tracked from Unified Agenda entry through final publication and court review.',
      stages: [
        { label: 'Unified Agenda', date: 'Fall 2024', detail: 'Major rule listed', status: 'complete' },
        { label: 'Proposed Rule', date: 'Jul 14, 2025', detail: '90 FR 31402', status: 'complete' },
        { label: 'Public Comment', date: 'Oct 15, 2025', detail: '42,810 comments closed', status: 'complete' },
        { label: 'OIRA Review', date: 'Apr 12, 2026', detail: '94 days · 19 meetings', status: 'complete' },
        { label: 'Final / In Court', date: 'May 04, 2026', detail: 'Active · D.C. Cir. review', status: 'current' },
      ],
    },
    moneySectionTitle: 'Who Met with White House OIRA Reviewers',
    moneySectionNote: 'Breakdown of the 19 logged outside-party EO 12866 meetings before final approval.',
    moneyItems: [
      {
        label: 'Electric Utilities & Trade Groups',
        amountUsd: 11,
        valueLabel: '11 meetings',
        sharePct: 58,
        sourceLabel: 'Includes Apex Energy Corp & Edison Electric Institute',
        filingRef: 'oira_meetings · Industry attendees (58%)',
      },
      {
        label: 'Environmental & Drinking-Water Groups',
        amountUsd: 5,
        valueLabel: '5 meetings',
        sharePct: 26,
        sourceLabel: 'Clean Water Action, Earthjustice & municipal utilities',
        filingRef: 'oira_meetings · Public-interest attendees (26%)',
      },
      {
        label: 'State Regulators & Labor Unions',
        amountUsd: 3,
        valueLabel: '3 meetings',
        sharePct: 16,
        sourceLabel: 'State environmental directors & IBEW representatives',
        filingRef: 'oira_meetings · State/Labor attendees (16%)',
      },
    ],
    scorecardSectionTitle: 'Rule Transparency Indicators',
    scorecards: [
      {
        group: 'Public Comment Responsiveness',
        topic: 'EPA final preamble citations to major comment themes',
        score: 84,
        maxScore: 100,
        cycle: '2026 Final Rule',
        plainNote: 'EPA responded to all 14 major technical comment categories before finalizing.',
        stafferMethodology: 'rulemaking_lifecycles + federal_register_document_bodies',
      },
    ],
    tables: [
      {
        id: 'oira-log-2040',
        title: 'White House OIRA Meeting Log',
        subtitle: 'Selected outside-party meetings recorded during EO 12866 review.',
        sourceTable: 'oira_meetings',
        columns: [
          { key: 'date', label: 'Date', mono: true },
          { key: 'org', label: 'Outside Group' },
          { key: 'position', label: 'Stated Position' },
        ],
        rows: [
          {
            id: 'om-1',
            cells: {
              date: 'Apr 04, 2026',
              org: 'Apex Energy Corp & Potomac Grid Advisors',
              position: 'Requested 4-year extension on zero-discharge filters',
            },
            inlineVisuals: {
              org: { kind: 'stance', stanceLabel: 'Industry · Sought delay', tone: 'crimson' },
            },
            stafferNote: 'Attendees included Claire Bennett (LDA 40119822)',
            targetRecordId: 'apex-energy-corp',
          },
          {
            id: 'om-2',
            cells: {
              date: 'Mar 22, 2026',
              org: 'Ohio River Municipal Water Association',
              position: 'Supported immediate heavy-metal limits for drinking water',
            },
            inlineVisuals: {
              org: { kind: 'stance', stanceLabel: 'Public utility · Supported rule', tone: 'forest' },
            },
            stafferNote: 'Represented 18 Ohio Valley public water utilities',
            targetRecordId: 'place-oh-09',
          },
          {
            id: 'om-3',
            cells: {
              date: 'Feb 19, 2026',
              org: 'National Rural Electric Cooperative Assoc.',
              position: 'Sought small-plant exemption under 300 MW',
            },
            inlineVisuals: {
              org: { kind: 'stance', stanceLabel: 'Industry · Sought exemption', tone: 'marigold' },
            },
            stafferNote: 'Submitted cost study entered into EPA-HQ-OW-2025-0411',
          },
        ],
      },
    ],
    events: [
      {
        id: 'ev-rule-cw-1',
        date: 'May 04, 2026',
        branch: 'executive',
        stream: 'rulemaking',
        title: 'Published Final Clean Water Power-Plant Rule in Federal Register',
        outcome: 'Final Rule Effective',
        tone: 'positive',
        plainDetail: 'EPA finalized 40 CFR Part 423 wastewater limits after reviewing 42,810 comments.',
        stafferCitation: '91 FR 19402 · Doc 2026-08419 · RIN 2040-AG12',
        ddkTable: 'rulemaking_lifecycles',
      },
      {
        id: 'ev-rule-cw-2',
        date: 'Apr 04, 2026',
        branch: 'executive',
        stream: 'rulemaking',
        title: 'White House OIRA Met with Apex Energy on Final Rule Cost',
        outcome: 'Meeting Logged',
        tone: 'caution',
        plainDetail: 'Apex Energy and lobbyist Claire Bennett urged White House reviewers to delay compliance deadlines.',
        stafferCitation: 'oira_meetings · RIN 2040-AG12 · Apr 4, 2026',
        ddkTable: 'oira_meetings',
      },
    ],
    links: [
      {
        targetId: 'epa-agency',
        branch: 'executive',
        role: 'Issuing Agency',
        plainWhy: 'EPA Office of Water drafted and finalized this rule.',
        stafferJoinKey: 'dockets.agency_code = EPA',
      },
      {
        targetId: 'case-apex-v-epa',
        branch: 'judicial',
        role: 'Federal Court Challenge',
        plainWhy: 'Apex Energy is asking the D.C. Circuit to strike down this rule.',
        stafferJoinKey: 'court_dockets.challenged_rin = 2040-AG12',
      },
      {
        targetId: 'apex-energy-corp',
        branch: 'money',
        role: 'Commenter & OIRA Attendee',
        plainWhy: 'Submitted formal comments and met with White House reviewers before suing.',
        stafferJoinKey: 'oira_meetings.rin = 2040-AG12',
      },
      {
        targetId: 'lobbyist-claire-bennett',
        branch: 'money',
        role: 'Registered Lobbyist',
        plainWhy: 'Represented Apex Energy at the April 2026 OIRA review meeting.',
        stafferJoinKey: 'lobbying_filings.issue_rin = 2040-AG12',
      },
    ],
    ddkTables: [
      {
        tableName: 'unified_agenda',
        plainRole: 'Official RIN metadata, priority, and rulemaking stage',
        filterHint: "WHERE rin = '2040-AG12'",
      },
      {
        tableName: 'oira_meetings',
        plainRole: 'White House outside-party review meetings',
        filterHint: "WHERE rin = '2040-AG12'",
      },
      {
        tableName: 'comments',
        plainRole: 'All 42,810 public comments filed on Regulations.gov',
        filterHint: "WHERE docket_id = 'EPA-HQ-OW-2022-0128'",
      },
      {
        tableName: 'cfr_sections',
        plainRole: 'Exact 40 CFR Part 423 regulatory text sections updated',
        filterHint: "WHERE title = 40 AND part = '423'",
      },
    ],
    searchAliases: ['2040-ag12', 'rin 2040-ag12', 'epa-hq-ow-2022-0128', 'epa-hq-ow-2025-0411', 'clean water rule', '40 cfr 423'],
    topics: ['environment', 'energy'],
  },
  {
    id: 'rule-ferc-grid-siting-2026',
    entityUid: 'reg_rin_1902-AG44',
    name: 'FERC Fast-Track Power-Line Permitting Rule (RIN 1902-AG44)',
    subtitle: '18 CFR Part 50 · Open for Public Comment Through Dec 27, 2026',
    branch: 'executive',
    kind: 'Federal Rule',
    template: 'rule',
    jurisdiction: 'FERC · Docket RM22-7-000',
    updatedDate: 'Dec 11, 2026',
    plainSummary:
      'Following the Clean Grid Modernization Act (H.R. 4182), the Federal Energy Regulatory Commission proposed a rule to cut permitting timelines for multistate high-voltage power lines from 7 years to 2 years. The public comment window is open right now.',
    whyItMatters:
      'Determines how electric bills split the cost of new interstate transmission lines and how landowners are notified before projects break ground.',
    takeaways: [
      'Public comments are open until December 27, 2026 (12 days remaining) with 6,420 submissions filed so far.',
      'Directly implements Section 201 of the Clean Grid Modernization Act signed into law in October 2026.',
      'Requires utilities applying for federal permits to disclose landowner outreach plans and regional cost-sharing formulas.',
    ],
    stafferBrief:
      'FERC Docket RM22-7-000 / FR Doc 2024-10879 (18 CFR Part 50). Notice of Proposed Rulemaking pursuant to P.L. 119-84 Sec. 201. Active 30-day comment period closes Dec 27, 2026.',
    identifiers: [
      { label: 'FERC Docket', value: 'RM22-7-000' },
      { label: 'FR Document', value: '2024-10879' },
      { label: 'CFR Citation', value: '18 CFR Part 50' },
      { label: 'Authorizing Law', value: 'Public Law 119-84' },
    ],
    openComment: {
      docketId: 'RM22-7-000',
      rin: '1902-AG44',
      closesDate: 'Dec 27, 2026',
      commentCount: 6420,
      regulationsUrl: 'https://ferconline.ferc.gov/QuickComment.aspx',
      existingCommentsUrl:
        'https://elibrary.ferc.gov/eLibrary/docketsheet?docket_number=RM22-7-000',
    },
    stats: [
      {
        label: 'Comment Deadline',
        value: 'Dec 27',
        plainNote: 'Open now · 12 days left',
        stafferNote: 'comment_periods · active=true',
      },
      {
        label: 'Comments Filed',
        value: '6,420',
        plainNote: 'Landowners, states & utilities',
        stafferNote: 'comments_index · FERC-2026-0819',
      },
      {
        label: 'Permit Cap',
        value: '2 Years',
        plainNote: 'Down from 7-year average',
        stafferNote: '18 CFR 50.4 proposed',
      },
      {
        label: 'Grant Pool Linked',
        value: '$8.4B',
        plainNote: 'Authorized by H.R. 4182',
        stafferNote: 'P.L. 119-84 Sec. 304',
      },
    ],
    lifecycle: {
      title: 'Rulemaking Progress',
      subtitle: 'Public comment window is currently open for citizen and stakeholder input.',
      stages: [
        { label: 'Law Enacted', date: 'Oct 29, 2026', detail: 'P.L. 119-84 mandate', status: 'complete' },
        { label: 'Proposed Rule', date: 'Nov 26, 2026', detail: '91 FR 52810', status: 'complete' },
        { label: 'Public Comment', date: 'Closes Dec 27', detail: '6,420 comments · Open', status: 'current' },
        { label: 'OIRA Review', date: 'Est. Feb 2027', detail: 'EO 12866 review', status: 'upcoming' },
        { label: 'Final Rule', date: 'Est. Apr 2027', detail: '180-day statutory deadline', status: 'upcoming' },
      ],
    },
    moneySectionTitle: 'Comment Volume by Stakeholder Group',
    moneySectionNote: 'Breakdown of the 6,420 public comments filed so far.',
    moneyItems: [
      {
        label: 'Rural Landowners & Farmers',
        amountUsd: 2950,
        valueLabel: '2,950 comments',
        sharePct: 46,
        sourceLabel: 'Focus on easement notice & property compensation',
        filingRef: 'comments · Individual submissions',
      },
      {
        label: 'Clean Energy & Grid Developers',
        amountUsd: 2120,
        valueLabel: '2,120 comments',
        sharePct: 33,
        sourceLabel: 'Support 2-year permitting cap & cost allocation',
        filingRef: 'comments · Organization submissions',
      },
      {
        label: 'State Utility Commissions & Cities',
        amountUsd: 1350,
        valueLabel: '1,350 comments',
        sharePct: 21,
        sourceLabel: 'Seeking state siting coordination safeguards',
        filingRef: 'comments · State/Local government filings',
      },
    ],
    scorecardSectionTitle: 'Statutory Compliance Track',
    scorecards: [
      {
        group: 'Statutory 180-Day Implementation Pace',
        topic: 'Progress toward P.L. 119-84 deadline',
        score: 72,
        maxScore: 100,
        cycle: 'Nov 2026 - Apr 2027',
        plainNote: 'FERC issued the draft rule 28 days after the law was signed, staying ahead of schedule.',
        stafferMethodology: 'rulemaking_lifecycles vs. P.L. 119-84 Sec. 201(c)',
      },
    ],
    events: [
      {
        id: 'ev-ferc-open-1',
        date: 'Dec 11, 2026',
        branch: 'executive',
        stream: 'rulemaking',
        title: 'Public Comment Period Open on Fast-Track Power-Line Permitting',
        outcome: 'Open · Closes Dec 27',
        tone: 'positive',
        plainDetail: 'Citizens, landowners, and utilities have 12 days left to comment on FERC rules implementing the Clean Grid Act.',
        stafferCitation: 'comment_periods · FERC Docket RM22-7-000 · FR 2024-10879',
        ddkTable: 'comment_periods',
        openComment: {
          docketId: 'RM22-7-000',
          rin: '1902-AG44',
          closesDate: 'Dec 27, 2026',
          commentCount: 6420,
          regulationsUrl: 'https://ferconline.ferc.gov/QuickComment.aspx',
          existingCommentsUrl:
            'https://elibrary.ferc.gov/eLibrary/docketsheet?docket_number=RM22-7-000',
        },
      },
    ],
    links: [
      {
        targetId: 'hr-4182-clean-grid',
        branch: 'legislative',
        role: 'Authorizing Law',
        plainWhy: 'This rule implements the 2-year permitting deadline from H.R. 4182.',
        stafferJoinKey: 'unified_agenda.legal_authority = P.L. 119-84',
      },
      {
        targetId: 'apex-energy-corp',
        branch: 'money',
        role: 'Major Industry Commenter',
        plainWhy: 'Apex Energy stands to qualify for faster grid permits under this rule.',
        stafferJoinKey: 'comments.docket_id = FERC-2026-0819',
      },
      {
        targetId: 'cmte-senate-energy',
        branch: 'legislative',
        role: 'Oversight Committee',
        plainWhy: 'Senate Energy Committee oversees FERC implementation of P.L. 119-84.',
        stafferJoinKey: 'committees.system_code = SSEG',
      },
    ],
    ddkTables: [
      {
        tableName: 'comment_periods',
        plainRole: 'Open and upcoming public comment deadlines',
        filterHint: "WHERE docket_id = 'FERC-2026-0819'",
      },
      {
        tableName: 'comments',
        plainRole: 'Submitted public comments on FERC-2026-0819',
        filterHint: "WHERE docket_id = 'FERC-2026-0819'",
      },
      {
        tableName: 'unified_agenda',
        plainRole: 'RIN 1902-AG44 regulatory schedule',
        filterHint: "WHERE rin = '1902-AG44'",
      },
    ],
    searchAliases: ['1902-ag44', 'rin 1902-ag44', 'ferc-2026-0819', 'ferc', 'power line rule', 'open comment'],
    topics: ['energy', 'environment'],
  },
  {
    id: 'cmte-senate-energy',
    entityUid: 'leg_cmte_SSEG',
    name: 'Senate Energy & Natural Resources Committee',
    subtitle: 'U.S. Senate Standing Committee · 10 Democrats, 9 Republicans · Chair Sen. Vance (D-OH) · Ranking Sen. Alvarez (R-TX)',
    branch: 'legislative',
    kind: 'Committee',
    template: 'committee',
    jurisdiction: 'U.S. Senate (119th Congress · 10 D / 9 R)',
    updatedDate: 'Dec 08, 2026',
    plainSummary:
      'This 19-member Senate committee (10 Democrats, 9 Republicans) writes national energy, power-grid, public lands, and water laws. Chaired by Sen. Elena Vance (D-OH) with Ranking Member Sen. Robert Alvarez (R-TX), it holds public oversight hearings questioning utility CEOs, regulators, and independent experts before bills reach the Senate floor.',
    whyItMatters:
      'Controls which energy bills advance, confirms Department of Energy and FERC nominees, and attracts heavy lobbying from electric utilities, clean-energy developers, and unions.',
    takeaways: [
      'Chaired by Sen. Elena Vance (D-OH) with Ranking Member Sen. Robert Alvarez (R-TX); reported the Clean Grid Modernization Act (H.R. 4182) with bipartisan support.',
      'Held 28 public hearings in the 119th Congress featuring 114 witnesses across utilities, grid operators, and consumer advocates.',
      'Committee members collectively received $9.4M from energy and labor PACs during the 2024-2026 election cycle.',
    ],
    stafferBrief:
      'Committee system_code SSEG (119th Congress). 19 assigned senators (committee_assignments), 42 referred bills (bill_committees), 28 hearings (committee_meetings / hearing_transcripts), and 14 linked GAO/CBO oversight letters.',
    identifiers: [
      { label: 'Committee Code', value: 'SSEG' },
      { label: 'Chair Bioguide', value: 'V000142 (Sen. Vance)' },
      { label: 'Jurisdiction', value: 'DOE, FERC, Public Lands' },
      { label: 'Active Bills', value: '42 Referred (119th)' },
    ],
    stats: [
      {
        label: 'Committee Members',
        value: '19',
        plainNote: '10 majority · 9 minority',
        stafferNote: 'committee_assignments · SSEG',
      },
      {
        label: 'Hearings Held',
        value: '28',
        plainNote: '114 testifying witnesses',
        stafferNote: 'committee_meetings · 119th Cong.',
      },
      {
        label: 'Bills Reported',
        value: '11',
        plainNote: '3 enacted into law',
        stafferNote: 'bill_committees · SSEG',
      },
      {
        label: 'Lobbying Mentions',
        value: '318',
        plainNote: 'Quarterly LDA filings in 2026',
        stafferNote: 'lobbying_activities · ENG/UTI',
      },
    ],
    moneySectionTitle: 'Top Donor Sectors to Committee Members (2024-2026)',
    moneySectionNote: 'Aggregated FEC PAC and itemized industry contributions to all 19 committee senators.',
    moneyItems: [
      {
        label: 'Electric Utilities & Grid Operators',
        amountUsd: 4_120_000,
        sharePct: 44,
        sourceLabel: 'FEC Schedule A · Sector Classification',
        filingRef: 'fec_contribution_profiles · Sector: Electric Utilities',
      },
      {
        label: 'Clean Energy & Renewable Developers',
        amountUsd: 2_630_000,
        sharePct: 28,
        sourceLabel: 'FEC Schedule A · Sector Classification',
        filingRef: 'fec_contribution_profiles · Sector: Renewables',
      },
      {
        label: 'Energy & Building Trades Unions',
        amountUsd: 1_780_000,
        sharePct: 19,
        sourceLabel: 'FEC Schedule A · Labor PACs',
        filingRef: 'fec_contribution_profiles · Sector: Labor',
      },
      {
        label: 'Oil, Gas & Mining Producers',
        amountUsd: 870_000,
        sharePct: 9,
        sourceLabel: 'FEC Schedule A · Fossil Fuel PACs',
        filingRef: 'fec_contribution_profiles · Sector: Oil & Gas',
      },
    ],
    scorecardSectionTitle: 'Committee Activity Benchmarks',
    scorecards: [
      {
        group: 'Bipartisan Bill Reporting Rate',
        topic: 'Bills reported with votes from both parties',
        score: 82,
        maxScore: 100,
        cycle: '119th Congress',
        plainNote: '9 of 11 bills cleared the committee with bipartisan backing.',
        stafferMethodology: 'bill_committee_activities · SSEG',
      },
    ],
    tables: [
      {
        id: 'sseg-roster',
        title: 'Key Committee Roster & Top Donor Sector',
        subtitle: 'Committee leadership and active members paired with FEC donor profiles.',
        sourceTable: 'committee_assignments',
        columns: [
          { key: 'member', label: 'Senator' },
          { key: 'role', label: 'Committee Role' },
          { key: 'topSector', label: 'Top Donor Sector' },
          { key: 'raised', label: 'Cycle Raised', align: 'right', mono: true },
        ],
        rows: [
          {
            id: 'cm-1',
            cells: {
              member: 'Sen. Elena Vance (D-OH)',
              role: 'Chair',
              topSector: 'Individual Voters & Labor',
              raised: '$14.8M',
            },
            sortValues: { raised: 14800000 },
            stafferNote: 'Bioguide V000142 · FEC C00741902',
            targetRecordId: 'sen-elena-vance',
          },
          {
            id: 'cm-2',
            cells: {
              member: 'Sen. Robert Alvarez (R-TX)',
              role: 'Ranking Member',
              topSector: 'Oil, Gas & Utilities',
              raised: '$18.2M',
            },
            sortValues: { raised: 18200000 },
            stafferNote: 'Bioguide A000492 · Co-lead on permitting compromise',
          },
          {
            id: 'cm-3',
            cells: {
              member: 'Sen. Hannah Kowalski (D-MI)',
              role: 'Subcommittee Chair (Power Grid)',
              topSector: 'Manufacturing & Clean Energy',
              raised: '$9.6M',
            },
            sortValues: { raised: 9600000 },
            stafferNote: 'Bioguide K000411 · Great Lakes grid caucus',
          },
        ],
        visual: {
          kind: 'ranked-bar',
          legend: [
            { label: 'Democratic leadership', color: '#2f6f8f' },
            { label: 'Republican leadership', color: '#b84434' },
          ],
          items: [
            {
              id: 'cm-2',
              label: 'Sen. Robert Alvarez (R-TX)',
              sublabel: 'Ranking Member · Oil, Gas & Utilities',
              value: 18200000,
              valueLabel: '$18.2M',
              meta: 'Cycle raised',
              color: '#b84434',
              detail: 'Top donor sector: Oil, Gas & Utilities.',
              stafferNote: 'Bioguide A000492 · Co-lead on permitting compromise',
            },
            {
              id: 'cm-1',
              label: 'Sen. Elena Vance (D-OH)',
              sublabel: 'Chair · Individual Voters & Labor',
              value: 14800000,
              valueLabel: '$14.8M',
              meta: 'Cycle raised',
              color: '#2f6f8f',
              detail: 'Top donor sector: Individual Voters & Labor.',
              stafferNote: 'Bioguide V000142 · FEC C00741902',
              targetRecordId: 'sen-elena-vance',
            },
            {
              id: 'cm-3',
              label: 'Sen. Hannah Kowalski (D-MI)',
              sublabel: 'Subcommittee Chair · Manufacturing & Clean Energy',
              value: 9600000,
              valueLabel: '$9.6M',
              meta: 'Cycle raised',
              color: '#2f6f8f',
              detail: 'Top donor sector: Manufacturing & Clean Energy.',
              stafferNote: 'Bioguide K000411 · Great Lakes grid caucus',
            },
          ],
        },
      },
      {
        id: 'sseg-hearings',
        title: 'Recent Hearings & Witnesses',
        subtitle: 'Public testimony linked to congressional witness and lobbying records.',
        sourceTable: 'hearing_transcripts',
        columns: [
          { key: 'date', label: 'Date', mono: true },
          { key: 'hearing', label: 'Hearing Title' },
          { key: 'witness', label: 'Featured Witness' },
        ],
        rows: [
          {
            id: 'hrg-1',
            cells: {
              date: 'Sep 12, 2026',
              hearing: 'Grid Reliability & Utility Ratepayer Impacts',
              witness: 'Apex Energy Corp CEO (Testified on H.R. 4182)',
            },
            stafferNote: 'event_id 119-SSEG-0912 · Linked to bill_id hr4182-119',
            targetRecordId: 'apex-energy-corp',
          },
          {
            id: 'hrg-2',
            cells: {
              date: 'Jul 28, 2026',
              hearing: 'Interstate Transmission Siting Reform',
              witness: 'FERC Chair & State Utility Regulators',
            },
            stafferNote: 'event_id 119-SSEG-0728 · Preceded RIN 1902-AG44',
            targetRecordId: 'rule-ferc-grid-siting-2026',
          },
        ],
      },
    ],
    events: [
      {
        id: 'ev-sseg-1',
        date: 'Sep 12, 2026',
        branch: 'legislative',
        stream: 'oversight',
        title: 'Held Oversight Hearing on Grid Reliability & Utility Rate Hikes',
        outcome: '4 Witnesses Questioned',
        tone: 'neutral',
        plainDetail: 'Senators questioned Apex Energy and consumer advocates over regional transmission costs.',
        stafferCitation: 'hearing_transcripts · SSEG Event 119-SSEG-0912',
        ddkTable: 'hearing_transcripts',
      },
    ],
    links: [
      {
        targetId: 'sen-elena-vance',
        branch: 'legislative',
        role: 'Committee Chair',
        plainWhy: 'Sets the committee agenda and leads energy oversight hearings.',
        stafferJoinKey: 'committee_assignments.bioguide_id = V000142',
      },
      {
        targetId: 'hr-4182-clean-grid',
        branch: 'legislative',
        role: 'Major Enacted Bill',
        plainWhy: 'Marked up and advanced the Clean Grid Modernization Act to the Senate floor.',
        stafferJoinKey: 'bill_committees.system_code = SSEG',
      },
      {
        targetId: 'rule-ferc-grid-siting-2026',
        branch: 'executive',
        role: 'Agency Rulemaking Oversight',
        plainWhy: 'Monitors FERC fast-track power-line permitting rule under P.L. 119-84.',
        stafferJoinKey: 'committees.jurisdiction_agency = FERC',
      },
      {
        targetId: 'lobbyist-claire-bennett',
        branch: 'money',
        role: 'Past Witness & Lobbyist',
        plainWhy: 'Testified as DOE counsel in 2023 and lobbied committee staff in 2026.',
        stafferJoinKey: 'witness_appearance_decisions.committee_code = SSEG',
      },
    ],
    ddkTables: [
      {
        tableName: 'committees',
        plainRole: 'Congressional committee hierarchy and system codes',
        filterHint: "WHERE system_code = 'SSEG'",
      },
      {
        tableName: 'committee_assignments',
        plainRole: 'Member rosters and chair/ranking roles',
        filterHint: "WHERE system_code = 'SSEG'",
      },
      {
        tableName: 'hearing_transcripts',
        plainRole: 'Full public transcripts and witness links',
        filterHint: "WHERE committee_system_code = 'SSEG'",
      },
    ],
    searchAliases: ['sseg', 'senate energy committee', 'energy and natural resources', 'committee'],
    topics: ['energy', 'environment'],
  },
  {
    id: 'place-oh-09',
    entityUid: 'geo_cd_3909',
    name: 'Ohio District 9 & Central Corridor (OH-09)',
    subtitle: 'Toledo, Bowling Green & Central Ohio · Lucas, Ottawa & Wood Counties · Pop. 784,200',
    branch: 'legislative',
    kind: 'Place / District',
    template: 'place',
    jurisdiction: 'Ohio (Congressional District 9 · GEOID 3909)',
    updatedDate: 'Dec 13, 2026',
    zipCodes: ['43215', '43604', '43402', '43606'],
    plainSummary:
      'Covering Toledo, Bowling Green, and the Lake Erie to Central Ohio grid corridor (Lucas, Ottawa, and Wood Counties; median household income $68,400, 5.8% uninsured, 13.9% poverty rate), this place dashboard connects national spending directly to local employers, federal building leases, hospitals, and Ohio’s congressional delegation.',
    whyItMatters:
      'Connects national headlines about Congress, agency rules, and federal budgets straight to local jobs, electric bills, water plants, and Social Security offices.',
    takeaways: [
      'Represented statewide in the U.S. Senate by Sen. Elena Vance (D-OH), Chair of the Senate Energy Committee overseeing local Lake Erie grid upgrades.',
      'Received $1.28B in federal contracts and grants in FY 2026 across grid modernization ($540M), hospitals ($435M), and defense manufacturing ($218M).',
      'Houses 14 GSA federal building leases ($19.4M/yr rent, including the Toledo Social Security & Veterans hub) and 6 Medicare-certified hospitals.',
    ],
    stafferBrief:
      'Census ACS district_geoid 3909 (OH-09; Lucas, Ottawa, Wood & Sandusky Counties + corridor ZIPs 43604, 43402, 43215). Joined across census_acs_congressional_district_observations, members (current_term_state=OH), sam_entities, usaspending_awards, gsa_iolp_leases, and fec_election_results.',
    identifiers: [
      { label: 'District GEOID', value: '3909 (OH-09)' },
      { label: 'Counties & ZIPs', value: 'Lucas/Ottawa · 43604, 43402, 43215' },
      { label: 'U.S. Senator', value: 'V000142 · Sen. Vance (D-OH)' },
      { label: 'ACS Economics', value: '$68.4K median · 5.8% uninsured' },
    ],
    stats: [
      {
        label: 'FY 2026 Federal Funds',
        value: '$1.28B',
        plainNote: '~$1,630 per local resident',
        stafferNote: 'usaspending_awards · OH-09',
      },
      {
        label: 'Population (ACS)',
        value: '784.2K',
        plainNote: '$68.4K median · 13.9% poverty',
        stafferNote: 'census_acs_congressional_district_observations',
      },
      {
        label: 'GSA Federal Leases',
        value: '14',
        plainNote: '$19.4M annual rent',
        stafferNote: 'gsa_iolp_leases · district 3909',
      },
      {
        label: 'Registered Vendors',
        value: '1,420',
        plainNote: 'Active SAM.gov entities',
        stafferNote: 'sam_entities · state=OH, cd=09',
      },
    ],
    moneySectionTitle: 'Federal Dollars Flowing into OH-09 (FY 2026)',
    moneySectionNote: 'USAspending contracts, grants, and GSA property leases mapped to District 3909.',
    moneyItems: [
      {
        label: 'Grid & Clean Water Infrastructure Grants (DOE / EPA)',
        amountUsd: 540_000_000,
        sharePct: 42,
        sourceLabel: 'USAspending Grants & Apex Grid Substation Awards',
        filingRef: 'usaspending_awards · CFDA 81.086 / 66.468',
      },
      {
        label: 'Medicare & Community Hospital Reimbursements',
        amountUsd: 435_000_000,
        sharePct: 34,
        sourceLabel: 'CMS Provider & Regional Hospital Payments',
        filingRef: 'cms_medicare_provider · OH-09 ZIPs',
      },
      {
        label: 'Defense & Aerospace Manufacturing Contracts',
        amountUsd: 218_000_000,
        sharePct: 17,
        sourceLabel: 'DOD Prime & Subcontractor Awards',
        filingRef: 'usaspending_transactions · recipient_uei',
      },
      {
        label: 'GSA Federal Buildings & Local Office Leases',
        amountUsd: 87_000_000,
        sharePct: 7,
        sourceLabel: '14 leased federal offices & Social Security hubs',
        filingRef: 'gsa_iolp_leases · congressional_district=3909',
      },
    ],
    scorecardSectionTitle: 'District Civic & Economic Indicators (Census ACS)',
    scorecards: [
      {
        group: 'Broadband & Grid Reliability Index',
        topic: 'Census ACS household utility & internet coverage',
        score: 89,
        maxScore: 100,
        cycle: 'ACS 2025 5-Yr',
        plainNote: '89% of OH-09 households have high-speed internet; grid upgrades target rural feeders.',
        stafferMethodology: 'census_acs_congressional_district_observations · GEOID 3909',
      },
      {
        group: 'Voter Turnout (2024 General)',
        topic: 'FEC certified election results',
        score: 68,
        maxScore: 100,
        cycle: '2024 Election',
        plainNote: '68% of registered district voters cast ballots in the last congressional race.',
        stafferMethodology: 'fec_election_results · state=OH, district=09',
      },
    ],
    tables: [
      {
        id: 'oh09-contracts',
        title: 'Largest Local Federal Awards & GSA Leases',
        subtitle: 'Top federal spending items located in OH-09.',
        sourceTable: 'usaspending_awards',
        columns: [
          { key: 'recipient', label: 'Recipient / Building' },
          { key: 'agency', label: 'Agency' },
          { key: 'type', label: 'Category' },
          { key: 'value', label: 'Amount', align: 'right', mono: true },
        ],
        rows: [
          {
            id: 'loc-1',
            cells: {
              recipient: 'Apex Energy Corp (Lake Erie Substation)',
              agency: 'DOE',
              type: 'Grid Contract',
              value: '$142.0M',
            },
            sortValues: { value: 142000000 },
            stafferNote: 'UEI K8M2N9P4Q7R1 · Award DE-GD000419',
            targetRecordId: 'apex-energy-corp',
          },
          {
            id: 'loc-2',
            cells: {
              recipient: 'Toledo Riverfront Clean Water Plant',
              agency: 'EPA',
              type: 'Water Grant',
              value: '$64.5M',
            },
            sortValues: { value: 64500000 },
            stafferNote: 'State Revolving Fund · Linked to 40 CFR 423 upgrades',
            targetRecordId: 'epa-agency',
          },
          {
            id: 'loc-3',
            cells: {
              recipient: 'Federal Plaza Courthouse & SSA Hub (43604)',
              agency: 'GSA',
              type: 'Federal Lease',
              value: '$8.2M/yr',
            },
            sortValues: { value: 8200000 },
            stafferNote: 'gsa_iolp_leases · Lease #LOH04819 · 142,000 sq ft',
          },
        ],
        visual: {
          kind: 'ranked-bar',
          legend: [
            { label: 'Energy contract (DOE)', color: '#245c3a' },
            { label: 'Water grant (EPA)', color: '#2f6f8f' },
            { label: 'Annual federal lease (GSA)', color: '#d99b1e' },
          ],
          items: [
            {
              id: 'loc-1',
              label: 'Apex Energy Corp (Lake Erie Substation)',
              sublabel: 'DOE · Grid Contract',
              value: 142000000,
              valueLabel: '$142.0M',
              color: '#245c3a',
              detail: 'Federal grid modernization contract awarded in Ohio District 9.',
              stafferNote: 'UEI K8M2N9P4Q7R1 · Award DE-GD000419',
              targetRecordId: 'apex-energy-corp',
            },
            {
              id: 'loc-2',
              label: 'Toledo Riverfront Clean Water Plant',
              sublabel: 'EPA · Water Grant',
              value: 64500000,
              valueLabel: '$64.5M',
              color: '#2f6f8f',
              detail: 'State Revolving Fund clean water infrastructure grant.',
              stafferNote: 'State Revolving Fund · Linked to 40 CFR 423 upgrades',
              targetRecordId: 'epa-agency',
            },
            {
              id: 'loc-3',
              label: 'Federal Plaza Courthouse & SSA Hub (43604)',
              sublabel: 'GSA · Federal Lease',
              value: 8200000,
              valueLabel: '$8.2M/yr',
              color: '#d99b1e',
              detail: '10-year federal office and Social Security hub lease in Toledo.',
              stafferNote: 'gsa_iolp_leases · Lease #LOH04819 · 142,000 sq ft',
            },
          ],
        },
      },
    ],
    events: [
      {
        id: 'ev-oh09-1',
        date: 'Nov 02, 2026',
        branch: 'executive',
        stream: 'money',
        title: 'GSA Renewed 10-Year Federal Office & SSA Lease in Toledo (43604)',
        outcome: '$8.2M/yr Lease',
        tone: 'neutral',
        plainDetail: 'Preserves in-person Social Security and Veterans benefits offices for OH-09 residents.',
        stafferCitation: 'gsa_iolp_leases · Lease LOH04819 · GEOID 3909',
        ddkTable: 'gsa_iolp_leases',
      },
    ],
    links: [
      {
        targetId: 'sen-elena-vance',
        branch: 'legislative',
        role: 'U.S. Senator (D-OH)',
        plainWhy: 'Represents Ohio statewide in the U.S. Senate and chairs the Energy Committee.',
        stafferJoinKey: 'members.current_term_state = OH',
      },
      {
        targetId: 'hr-4182-clean-grid',
        branch: 'legislative',
        role: 'Local Grid Funding Law',
        plainWhy: 'Authorizes matching grants for Lake Erie substation and transformer upgrades.',
        stafferJoinKey: 'usaspending_awards · P.L. 119-84',
      },
      {
        targetId: 'apex-energy-corp',
        branch: 'money',
        role: 'Largest Local Federal Contractor',
        plainWhy: 'Operates grid infrastructure and received $142M in federal energy awards in Ohio.',
        stafferJoinKey: 'usaspending_awards.recipient_district = OH-09',
      },
      {
        targetId: 'rule-epa-clean-water-2026',
        branch: 'executive',
        role: 'Local Water Quality Impact',
        plainWhy: 'Ohio River and Lake Erie water utilities commented on EPA Rule 2040-AG12.',
        stafferJoinKey: 'comments.submitter_state = OH',
      },
    ],
    ddkTables: [
      {
        tableName: 'census_acs_congressional_district_observations',
        plainRole: 'Official population, income, and household indicators per district',
        filterHint: "WHERE district_geoid = '3909'",
      },
      {
        tableName: 'usaspending_awards',
        plainRole: 'Federal contracts and grants flowing into local ZIP codes',
        filterHint: "WHERE recipient_state = 'OH' AND recipient_district = '09'",
      },
      {
        tableName: 'gsa_iolp_leases',
        plainRole: 'Federal building leases and square footage by district',
        filterHint: "WHERE congressional_district = '3909'",
      },
      {
        tableName: 'sam_entities',
        plainRole: 'Registered local federal contractors and grantees',
        filterHint: "WHERE state = 'OH' AND congressional_district = '09'",
      },
    ],
    searchAliases: ['oh-09', 'ohio 9', 'toledo', 'columbus', '43215', '43604', '43402', 'zip code', 'district 3909'],
    topics: ['energy', 'budget', 'environment'],
  },
];

function inferTemplate(record: CivicRecord): EntityTemplate {
  if (record.template) return record.template;
  switch (record.kind) {
    case 'Lawmaker':
    case 'Judge':
    case 'Lobbyist':
      return 'person';
    case 'Bill':
      return 'bill';
    case 'Federal Rule':
      return 'rule';
    case 'Federal Agency':
    case 'Fiscal Outlook':
      return 'agency';
    case 'Court Case':
      return 'court_case';
    case 'Committee':
      return 'committee';
    case 'Place / District':
      return 'place';
    default:
      return 'organization';
  }
}

export const ALL_CIVIC_RECORDS: CivicRecord[] = [
  ...CIVIC_RECORDS.map((rec) => {
    const patch = RECORD_ENHANCEMENTS[rec.id];
    const merged = patch ? { ...rec, ...patch } : rec;
    return {
      ...merged,
      template: inferTemplate(merged),
    };
  }),
  ...ADDITIONAL_RECORDS.map((rec) => ({
    ...rec,
    template: inferTemplate(rec),
  })),
];
