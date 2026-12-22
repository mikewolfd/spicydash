import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_22_ARCHETYPES } from '../data/archetypeRegistry';
import { DASHBOARD_CATALOG_26 } from '../data/dashboardCatalog';
import {
  getCapitalizedRecordTypeLabel,
  getRecordTypeLabel,
  RECORD_TYPE_LABELS,
} from '../data/recordTypeLabels';
import type { LiveArchetypeDossier } from '../types/entities';
import type { KeyStat } from '../types/visualizations';
import {
  buildDashboardAtAGlance,
  buildProfileAtAGlance,
  formatActionHeadingLabel,
  formatCountNoun,
} from './atAGlanceSummary';

describe('recordTypeLabels', () => {
  it('provides natural singular and plural labels for all 23 record types', () => {
    assert.equal(ALL_22_ARCHETYPES.length, 23);
    for (const spec of ALL_22_ARCHETYPES) {
      const entry = RECORD_TYPE_LABELS[spec.id];
      assert.ok(entry, `Missing recordTypeLabels entry for ${spec.id}`);
      assert.ok(entry.singular.length > 0);
      assert.ok(entry.plural.length > 0);
      assert.equal(getRecordTypeLabel(spec.id, 1), entry.singular);
      assert.equal(getRecordTypeLabel(spec.id, 2), entry.plural);
      assert.equal(
        getCapitalizedRecordTypeLabel(spec.id, 1).charAt(0),
        entry.singular.charAt(0).toUpperCase()
      );
    }
  });
});

describe('atAGlanceSummary hand-written templates (N3, N4)', () => {
  it('handles singular/plural and keeps names and acronyms in button labels', () => {
    assert.equal(formatCountNoun('1', 'linked record'), '1 linked record');
    assert.equal(formatCountNoun('25', 'linked record'), '25 linked records');
    assert.equal(formatCountNoun('0', 'linked record'), null);
    assert.equal(
      formatActionHeadingLabel('View', 'OIRA rulemaking reviews'),
      'View OIRA rulemaking reviews'
    );
    assert.equal(
      formatActionHeadingLabel('View', 'CMS hospital cost report measures'),
      'View CMS hospital cost report measures'
    );
    assert.equal(
      formatActionHeadingLabel('View', 'Census American Community Survey (ACS) indicators'),
      'View Census American Community Survey (ACS) indicators'
    );
    assert.equal(formatActionHeadingLabel('View', 'Payments to Pfizer in Virginia'), 'View payments to Pfizer in Virginia');
    assert.equal(formatActionHeadingLabel('View', 'U.S. Code sections'), 'View U.S. Code sections');
    assert.equal(formatActionHeadingLabel('View', ''), 'View');
    assert.equal(formatCountNoun('Not available', 'filing'), null);
  });

  it('produces crisp, singular-safe EPA and sparse atlas-concept summaries without partial data', () => {
    const epa: LiveArchetypeDossier = {
      key: 'urn:ref:federal-register-agency:145',
      archetype: 'federal-agency',
      archetypeLabel: 'Federal agency',
      engineGroup: 'legal-policy',
      title: 'Environmental Protection Agency',
      subtitle: 'Independent federal agency',
      catalogSources: ['spicygov'],
      servingTable: 'agency_profiles',
      rollupMode: 'legal',
      supportsParentRollup: false,
      inConnectionGraph: true,
      conflictCount: 0,
      plainSummary: 'EPA rules and audits.',
      whyItMatters: '',
      identifiers: [],
      stats: [
        {
          label: 'OIRA rule reviews',
          value: '4,569',
          plainNote: 'Reviews',
          stafferNote: '',
          coverage: { state: 'complete', count: 4569 },
        },
        {
          label: 'GAO recommendations',
          value: '1',
          plainNote: 'Open GAO recommendation',
          stafferNote: '',
          coverage: { state: 'complete', count: 1 },
        },
        {
          label: 'Partial contracts',
          value: '12',
          plainNote: 'Sampled',
          stafferNote: '',
          coverage: {
            state: 'partial_sample',
            loadedRows: 100,
            sourceTotalRows: 1000,
            matchedInSample: 12,
            reason: 'Sampled extract',
          },
        },
      ],
      relationships: [
        {
          key: 'r1',
          relationshipType: 'former_official_of',
          subjectId: 'a',
          subjectLabel: 'Official',
          subjectKind: 'person',
          objectId: 'b',
          objectLabel: 'EPA',
          objectKind: 'org',
          validFrom: '1995-01-01',
          validThrough: '2026-01-01',
          conflict: false,
          sourceCatalog: 'spicygov',
        },
      ],
      destinations: {},
      tables: [],
      ddkTables: [],
    };
    const epaText = buildProfileAtAGlance(epa);
    assert.match(epaText, /4,569 OIRA rule reviews/);
    assert.match(epaText, /1 GAO recommendation\b/);
    assert.doesNotMatch(epaText, /1 GAO recommendations/);
    assert.doesNotMatch(epaText, /Partial contracts/);
    // Years read from the links on the page do not date the full totals.
    assert.doesNotMatch(epaText, /1995|2026/);

    const arthrotec: LiveArchetypeDossier = {
      ...epa,
      key: 'Arthrotec 50',
      archetype: 'atlas-concept',
      title: 'Arthrotec 50',
      stats: [],
      relationships: [],
    };
    const arthText = buildProfileAtAGlance(arthrotec);
    assert.ok(arthText.length > 25);
    assert.doesNotMatch(arthText, /\bis an?\b.*\bprofile\b/i);

    const perez: LiveArchetypeDossier = {
      ...epa,
      key: '12912486',
      archetype: 'federal-judge',
      archetypeLabel: 'Federal judge',
      title: 'Mia Roberts Perez',
      subtitle: 'Judge · Appointed by Joseph R. Biden',
      stats: [
        { label: 'Judicial appointments', value: '1', plainNote: '', stafferNote: '' },
        { label: 'Financial disclosures', value: '0', plainNote: '', stafferNote: '' },
        { label: 'Travel reimbursements', value: '0', plainNote: '', stafferNote: '' },
        { label: 'Disclosed gifts', value: '0', plainNote: '', stafferNote: '' },
      ],
      tables: [
        {
          id: 'judge-appointments',
          title: 'Appointments',
          subtitle: 'Federal Judicial Center service record',
          sourceTable: 'fjc',
          columns: [],
          rows: [{ id: 'a1', cells: { title: 'Judge', president: 'Joseph R. Biden (Democratic)', nominated: '2022-07-12' } }],
        },
      ],
      relationships: [
        {
          key: 'r1',
          relationshipType: 'appointed_to',
          subjectId: 'p',
          subjectLabel: 'Mia Roberts Perez',
          subjectKind: 'person',
          objectId: 'c',
          objectLabel: 'U.S. District Court for the Eastern District of Pennsylvania',
          objectKind: 'org',
          validFrom: '2022-12-07',
          conflict: false,
          sourceCatalog: 'spicygov',
        },
      ],
    };
    const perezText = buildProfileAtAGlance(perez);
    assert.match(perezText, /^Federal judge/);
    assert.match(perezText, /1 seat in 2022/);
    assert.doesNotMatch(perezText, /profile|financial disclosure|travel|gift/i);

    const aoCourts: LiveArchetypeDossier = {
      ...epa,
      key: 'urn:ref:federal-register-agency:3',
      archetype: 'federal-agency',
      archetypeLabel: 'Federal agency',
      title: 'Administrative Office of United States Courts',
      subtitle: 'AO · Federal agency profile',
      stats: [{ label: 'Relationship records', value: '4', plainNote: '', stafferNote: '' }],
      relationships: [
        { ...epa.relationships[0], validFrom: '2015-01-01', validThrough: '2018-12-31' },
      ],
    };
    const aoText = buildProfileAtAGlance(aoCourts);
    assert.match(aoText, /Federal agency \(AO\)/);
    assert.match(aoText, /4 links to people and organizations/);
    assert.doesNotMatch(aoText, /2015|2018/);
    assert.doesNotMatch(aoText, /OIRA|GAO|executive order/i);

    const commerceHist: LiveArchetypeDossier = {
      ...epa,
      key: 'n81096145',
      archetype: 'congressional-committee',
      archetypeLabel: 'Congressional committee',
      title: 'Commerce and Manufactures',
      subtitle: 'Senate committee · N81096145 · Historical',
      stats: [],
      relationships: [],
      tables: [
        {
          id: 'committee-names',
          title: 'Names',
          subtitle: 'Historical committee names',
          sourceTable: 'committees',
          columns: [],
          rows: [{ id: 'c1', cells: { name: 'Committee on Commerce and Manufactures', start: '1816-12-10', end: '1825-12-07' } }],
        },
      ],
    };
    const commText = buildProfileAtAGlance(commerceHist);
    assert.match(commText, /Historical Senate committee \(committee code N81096145\), active 1816–1825/);
    assert.match(commText, /Committee on Commerce and Manufactures/);
    assert.doesNotMatch(commText, /current member|hearing/i);

    const ndIll: LiveArchetypeDossier = {
      ...epa,
      key: 'org:03fcc9e80666f237',
      archetype: 'court',
      archetypeLabel: 'Court',
      title: 'District Court, N.D. Illinois',
      subtitle: 'Court',
      stats: [{ label: 'Linked records', value: '30', plainNote: '', stafferNote: '' }],
      relationships: [{ ...epa.relationships[0], validFrom: '2024-11-12', validThrough: undefined }],
    };
    const ndText = buildProfileAtAGlance(ndIll);
    assert.match(ndText, /^Federal district court \(Northern District of Illinois\)/);
    assert.match(ndText, /30 linked records on file, the newest dated Nov 12, 2024/);
    assert.doesNotMatch(ndText, /company/i);
  });
});

type Figure = [label: string, value: string, extra?: Partial<KeyStat>];

const UPDATED = '2026-12-20T00:00:00Z';

function summaryFor(id: string, figures: Figure[]): string {
  return buildDashboardAtAGlance({
    id,
    title: id,
    stats: figures.map(([label, value, extra]) => ({ label, value, plainNote: '', stafferNote: '', ...extra })),
    updatedDate: UPDATED,
  });
}

/** Each dashboard's own figures, and the sentence that states them. */
const SUMMARY_CASES: Record<string, { figures: Figure[]; says: string }> = {
  'federal-budget': {
    figures: [
      ['FY 2025 outlays', '$7.01T', { periodLabel: 'FY 2025' }],
      ['FY 2025 revenue', '$5.23T', { periodLabel: 'FY 2025' }],
      ['FY 2025 net interest', '$970B', { periodLabel: 'FY 2025' }],
      ['Treasury gross debt', '$40.86T', { asOfDate: '2026-12-17' }],
    ],
    says: 'In FY 2025, the government spent $7.01T and collected $5.23T, with $970B going to interest (catalog updated Dec 20, 2026). The federal debt, a separate daily figure, was $40.86T on Dec 17, 2026.',
  },
  'awards-and-leases': {
    figures: [['Distinct awards', '227'], ['Net obligations (extract)', '$177.86M'], ['GSA federal leases', '7,412']],
    says: 'This page covers 227 awards worth $177.86M (a partial set, not all federal spending) and 7,412 leased buildings (catalog updated Dec 20, 2026).',
  },
  'house-office-spending': {
    figures: [['Allowance pages', '96'], ['Activity reports', '1'], ['House disclosures', '4,210']],
    says: 'This page covers 96 pages of office allowances, 1 committee activity report, and 4,210 House financial disclosures (catalog updated Dec 20, 2026).',
  },
  'lobbying-and-outside-spending': {
    figures: [
      ['2025 in-house expenses', '$2.4B', { periodLabel: '2025' }],
      ['2025 firm income', '$1.9B', { periodLabel: '2025' }],
      ['FEC legal matters', '128'],
    ],
    says: 'This page covers $2.4B that organizations spent on their own lobbying and $1.9B paid to lobbying firms in 2025 (the two overlap) and 128 FEC cases (catalog updated Dec 20, 2026).',
  },
  'campaign-committees-and-groups': {
    figures: [['Joint fundraising committees', '1,204'], ['Leadership PACs', '1,062'], ['Organizations', '3,881']],
    says: 'This page covers 1,204 joint fundraising committees, 1,062 leadership PACs, and 3,881 political groups filing with the IRS (catalog updated Dec 20, 2026).',
  },
  'foreign-agent-registrations': {
    figures: [['FARA principals', '17,000'], ['FARA registrants', '7,011'], ['No termination reported', '1,020']],
    says: 'This page covers 17,000 foreign clients, 7,011 registered agents, and 1,020 entries with no end date reported (catalog updated Dec 20, 2026).',
  },
  'company-ownership-and-boards': {
    figures: [['Subsidiaries linked to a parent company', '3,463'], ['Political committees linked to a sponsor', '6,281']],
    says: 'This page covers 3,463 subsidiaries linked to a parent company and 6,281 political committees linked to a sponsor (catalog updated Dec 20, 2026).',
  },
  'sec-corporate-reports': {
    figures: [['SEC filings', '2,003'], ['SEC financial facts', '51,240']],
    says: 'This page covers 2,003 SEC filings and 51,240 reported figures (catalog updated Dec 20, 2026).',
  },
  'bankruptcy-filings': {
    figures: [['Bankruptcy dockets', '6,412,000'], ['Snapshot date', '2022-08-02']],
    says: 'This page covers 6,412,000 archived cases, copied on Aug 2, 2022 (catalog updated Dec 20, 2026).',
  },
  'official-financial-disclosures': {
    figures: [['Senate transactions', '8,350'], ['Executive transactions', '1,911'], ['Reimbursement entries', '30,102'], ['Reported gifts', '2,204']],
    says: 'This page covers 8,350 Senate trades, 1,911 executive branch trades, 30,102 trips paid for judges, and 2,204 gifts to judges (catalog updated Dec 20, 2026).',
  },
  'former-officials-and-data-flags': {
    figures: [['Former official links', '12,176'], ['Source disagreements', '1']],
    says: 'This page covers 12,176 records of an earlier government job and 1 record where sources disagree (catalog updated Dec 20, 2026).',
  },
  'hearings-and-witnesses': {
    figures: [['Witness appearances by lobbyists', '1,740'], ['Hearing videos', '9,300']],
    says: 'This page covers 1,740 appearances by registered lobbyists and 9,300 hearing videos (catalog updated Dec 20, 2026).',
  },
  'scorecards-and-votes': {
    figures: [['Scorecard publishers', '14'], ['Scorecard editions', '88'], ['Distinct roll calls', '640']],
    says: 'This page covers 14 advocacy groups, 88 scorecards, and 640 recorded votes (catalog updated Dec 20, 2026).',
  },
  'bill-version-changes': {
    figures: [['Version comparisons', '4,151'], ['Policy statements', '2,900'], ['Most section changes', '119-hr-1'], ['Latest version date', '2026-12-01']],
    says: 'This page covers 4,151 version comparisons and 2,900 White House statements through Dec 1, 2026; H.R. 1 (119th Congress) changed the most (catalog updated Dec 20, 2026).',
  },
  'popular-acts-and-us-code': {
    figures: [['Index entries', '14,201'], ['U.S.C. titles covered', '53'], ['Most referenced title', 'Title 42']],
    says: 'This page covers 14,201 names in the index and 53 titles of the Code, most often in Title 42 (catalog updated Dec 20, 2026).',
  },
  'executive-orders-and-statements': {
    figures: [['Distinct order numbers', '1,579'], ['White House SAPs', '2,900'], ['Latest order signed', '2026-12-09']],
    says: 'This page covers 1,579 executive orders and 2,900 White House statements on bills, with the latest order signed on Dec 9, 2026 (catalog updated Dec 20, 2026).',
  },
  'federal-rulemaking': {
    figures: [['Pending OIRA reviews', '112'], ['Concluded review median', '61 days'], ['Proposal-to-final median', '402 days']],
    says: 'This page covers a 61-day median for finished reviews, a 402-day median from proposal to final rule, and 112 reviews under way (catalog updated Dec 20, 2026).',
  },
  'fcc-filings': {
    figures: [['FCC filings', '14,884'], ['Proceedings', '1,120'], ['Latest filing', '2026-12-18']],
    says: 'This page covers 14,884 filings and 1,120 proceedings through Dec 18, 2026 (catalog updated Dec 20, 2026).',
  },
  'gao-recommendations': {
    figures: [['Open recommendations', '5,010'], ['Priority open items', '430'], ['Published GAO reports', '61,002']],
    says: 'This page covers 5,010 open recommendations, 430 priority recommendations, and 61,002 reports (catalog updated Dec 20, 2026).',
  },
  'medicare-medicaid-drugs': {
    figures: [['Top 5 Part D + Medicaid (2024)', '$67.53B', { periodLabel: '2024' }], ['Hospital cost reports (2010)', '6,100', { periodLabel: '2010' }]],
    says: 'This page covers $67.53B for the costliest drugs in 2024 and 6,100 hospital cost reports in 2010 (catalog updated Dec 20, 2026).',
  },
  'clinician-industry-payments': {
    figures: [['General payments', '$3.3B'], ['General payment count', '15,400,000'], ['Research payments', '$8.1B']],
    says: 'This page covers $3.3B in 15,400,000 general payments and $8.1B in research payments (catalog updated Dec 20, 2026).',
  },
  'agency-history': {
    figures: [['Agency records', '472'], ['Alternate names', '1,310'], ['Recorded reorganizations', '96']],
    says: 'This page covers 472 agency records, 1,310 other names, and 96 reorganizations (catalog updated Dec 20, 2026).',
  },
  'supreme-court-cases': {
    figures: [['SCOTUS decisions', '29,000'], ['Justice votes', '260,000'], ['Altered precedent', '265']],
    says: 'This page covers 29,000 decisions, 260,000 votes by justices, and 265 rulings that changed precedent (catalog updated Dec 20, 2026).',
  },
  'agency-court-challenges': {
    figures: [['CFR section records', '220,000'], ['Federal Register citations', '910,000']],
    says: 'This page covers 220,000 sections of federal rules and 910,000 citations of those rules (catalog updated Dec 20, 2026).',
  },
  'policy-topic-vocabularies': {
    figures: [['Vocabularies', '30'], ['Source entries', '34,543'], ['Relationships', '51,000']],
    says: 'This page covers 30 subject lists, 34,543 subjects, and 51,000 links between subjects (catalog updated Dec 20, 2026).',
  },
  'identifier-verification': {
    figures: [['Connected public archives', '6'], ['Indexed public datasets', '410'], ['Recorded status changes', '2,961']],
    says: 'This page covers 6 connected archives, 410 datasets, and 2,961 recorded changes (catalog updated Dec 20, 2026).',
  },
};

describe('dashboard opening paragraphs', () => {
  it('states each dashboard\'s own figures', () => {
    assert.deepEqual(Object.keys(SUMMARY_CASES).sort(), DASHBOARD_CATALOG_26.map((d) => d.slug).sort());
    for (const [slug, { figures, says }] of Object.entries(SUMMARY_CASES)) {
      const text = summaryFor(slug, figures);
      assert.ok(text.endsWith(` ${says}`), `${slug}:\n${text}`);
    }
  });

  it('dates the national debt by its own day, never by the budget year', () => {
    const { figures } = SUMMARY_CASES['federal-budget'];
    const text = summaryFor('insight-budget', figures.map(([label, value, extra]) =>
      extra?.periodLabel ? [label.replace('2025', '2026'), value, { periodLabel: 'FY 2026' }] : [label, value, extra]
    ));
    assert.match(text, /^What the federal government collects, spends, and owes\. In FY 2026,/);
    assert.doesNotMatch(text, /2025/);
    const budgetSentence = text.split('. ').find((sentence) => sentence.includes('FY 2026'));
    assert.doesNotMatch(budgetSentence ?? '', /debt|\$40/);
  });

  it('leaves out missing and partial figures instead of stating them', () => {
    assert.equal(summaryFor('gao-recommendations', []), 'Fixes that the Government Accountability Office asked agencies to make, and which are still open.');
    const partial: Partial<KeyStat> = {
      coverage: { state: 'partial_sample', loadedRows: 100, sourceTotalRows: 1000, matchedInSample: 12, reason: 'Sampled' },
    };
    assert.doesNotMatch(summaryFor('gao-recommendations', [['Open recommendations', '12', partial], ['Priority open items', '0']]), /\d+ (?:open|priority)/);
    assert.doesNotMatch(summaryFor('bill-version-changes', [['Version comparisons', '9'], ['Most section changes', 'Not available'], ['Latest version date', 'Undated']]), /Not available|Undated/);
  });

  it('falls back to the description given for a dashboard it does not know', () => {
    assert.equal(
      buildDashboardAtAGlance({ id: 'new-page', title: 'New page', stats: [], fallbackSummary: 'Records about ports.' }),
      'Records about ports.'
    );
  });
});
