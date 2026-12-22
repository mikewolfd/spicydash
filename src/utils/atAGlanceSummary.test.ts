import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../data/archetypeRegistry';
import { DASHBOARD_CATALOG_26 } from '../data/dashboardCatalog';
import {
  getCapitalizedRecordTypeLabel,
  getRecordTypeLabel,
  RECORD_TYPE_LABELS,
} from '../data/recordTypeLabels';
import { DASHBOARD_DIRECTORY_26 } from '../data/dashboardDirectory';
import type { LiveArchetypeDossier } from '../types/entities';
import type { KeyStat } from '../types/visualizations';
import {
  buildDashboardAtAGlance,
  buildProfileAtAGlance,
  findUnshownTakeaways,
  formatActionHeadingLabel,
  formatCountNoun,
} from './atAGlanceSummary';

describe('recordTypeLabels', () => {
  it('provides natural singular and plural labels for all 23 record types', () => {
    assert.equal(ALL_ARCHETYPES.length, 23);
    for (const spec of ALL_ARCHETYPES) {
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

  it('shows the sentence of the server for an agency and builds the others from complete data', () => {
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
    // The server writes the agency sentence from complete counts, so the page shows that one.
    assert.equal(buildProfileAtAGlance(epa), epa.plainSummary);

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

type Figure = [key: string, value: string, extra?: Partial<KeyStat>];

function paragraphFor(id: string, figures: Figure[], headline = ''): string {
  return buildDashboardAtAGlance({
    id,
    title: id,
    headline,
    stats: figures.map(([key, value, extra]) => ({
      key,
      // Labels change with the wording of a page, so nothing may depend on them.
      label: `Label of ${key}`,
      value,
      plainNote: '',
      stafferNote: '',
      ...extra,
    })),
  });
}

/** Figures of the live pages on 22 December 2026, and what the paragraph makes of them. */
const PARAGRAPH_CASES: Record<string, { figures: Figure[]; headline: string; says: string }> = {
  'federal-budget': {
    headline: 'The federal government spent $7.01T and collected $5.23T in FY 2025, a $1.78T deficit (5.8% of GDP)',
    figures: [
      ['outlays', '$7.01T', { periodLabel: 'FY 2025' }],
      ['revenue', '$5.23T', { periodLabel: 'FY 2025' }],
      ['net-interest', '$969.94B', { periodLabel: 'FY 2025' }],
      ['gross-debt', '$40.86T', { asOfDate: '2026-12-18' }],
    ],
    says: 'This page also covers $969.94B in interest on the debt in FY 2025. The federal debt, a separate daily figure, was $40.86T on Dec 18, 2026.',
  },
  'awards-and-leases': {
    headline: 'California Department of Health Care Services received $119.15B in federal awards over the past 12 months, more than any other recipient',
    figures: [
      ['all-awards', '$2.31T', { periodLabel: 'Past 12 months' }],
      ['leases', '7,075'],
      // One agency's extract: it must never stand for all federal awards.
      ['net-awards', '$177.86M', { periodLabel: 'FY 2025' }],
      ['awards', '227', { periodLabel: 'FY 2025' }],
    ],
    says: 'This page also covers $2.31T in contracts, grants, loans and other aid from the whole federal government over the past 12 months and 7,075 building leases.',
  },
  'lobbying-and-outside-spending': {
    headline: 'Organizations reported $3.30B in lobbying costs in 2025, and lobbying firms reported $2.80B in client income',
    figures: [
      ['lobbying-in-house', '$3.30B', { periodLabel: '2025' }],
      ['lobbying-firm-income', '$2.80B', { periodLabel: '2025' }],
      ['outside-spending', '$4.44B', { periodLabel: '2024 cycle' }],
      ['fec-matters', '128'],
    ],
    says: 'This page also covers $4.44B in outside election spending (2024 cycle) and 128 FEC legal matters. In-house lobbying costs and firm income overlap, so do not add them.',
  },
  'former-officials-and-data-flags': {
    headline: '49% of the 9,478 former officials in lobbying filings once worked for the U.S. House of Representatives',
    figures: [['former-officials', '9,478'], ['disagreements', '9,418']],
    says: 'This page also covers 9,418 records where sources disagree.',
  },
  'federal-rulemaking': {
    headline: '',
    figures: [['pending-reviews', '174'], ['review-median', '36 days'], ['proposal-to-final-median', '259 days'], ['meetings', '1']],
    says: 'This page covers 174 reviews under way, a 36-day median for finished reviews, a 259-day median from proposal to final rule, and 1 completed meeting with outside groups.',
  },
  'executive-orders-and-statements': {
    headline: 'Donald Trump signed 518 of the 1,555 executive orders on record since Dec 30, 1993',
    figures: [['orders', '1,555'], ['policy-statements', '5,663'], ['latest-order', 'Dec 11, 2026', { asOfDate: '2026-12-11' }]],
    says: 'This page also covers 5,663 White House statements on bills. The latest order was signed on Dec 11, 2026.',
  },
};

describe('the paragraph under a dashboard finding', () => {
  it('adds figures the finding does not give, found by their key', () => {
    for (const [slug, { figures, headline, says }] of Object.entries(PARAGRAPH_CASES)) {
      const text = paragraphFor(slug, figures, headline);
      assert.ok(text.endsWith(` ${says}`), `${slug}:\n${text}`);
    }
  });

  it('says what each dashboard holds, even without figures', () => {
    for (const { slug } of DASHBOARD_CATALOG_26) {
      const text = buildDashboardAtAGlance({ id: slug, title: 'Title only', stats: [] });
      assert.match(text, /^\p{Lu}.{30,}\.$/u, slug);
      assert.doesNotMatch(text, /Title only|This page/, slug);
    }
  });

  it('compares whole figures, so 28 is not mistaken for a part of 128', () => {
    assert.match(
      paragraphFor('gao-recommendations', [['priority', '28'], ['reports', '5,539']], '128 of 15,539 items'),
      /covers 28 priority recommendations and 5,539 reports/
    );
  });

  it('leaves out missing and partial figures instead of stating them', () => {
    const partial: Partial<KeyStat> = {
      coverage: { state: 'partial_sample', loadedRows: 100, sourceTotalRows: 1000, matchedInSample: 12, reason: 'Sampled' },
    };
    const text = paragraphFor('gao-recommendations', [['open', '12', partial], ['priority', '0'], ['reports', 'Not available']]);
    assert.doesNotMatch(text, /\d|Not available|This page/);
  });

  it('falls back to the description given for a dashboard it does not know', () => {
    assert.equal(
      buildDashboardAtAGlance({ id: 'new-page', title: 'New page', stats: [], fallbackSummary: 'Records about ports.' }),
      'Records about ports.'
    );
  });
});

describe('findUnshownTakeaways', () => {
  it('keeps only the findings that the page has not stated yet', () => {
    const [base] = DASHBOARD_DIRECTORY_26;
    const insight = {
      ...base,
      cardHeadline: 'Duke paid for the most trips: 9 of 40',
      stats: [{ label: 'Trips', value: '40', plainNote: 'Paid for by others', scopeNote: '3 lines are blank', stafferNote: '' }],
      comparisonChart: { ...base.comparisonChart, subtitle: 'Covers 2020 to 2023. Older reports are missing.' },
      supportingCharts: [{ ...base.comparisonChart, subtitle: 'Fines are final amounts.' }],
      takeaways: [
        'Duke paid for the most trips: 9 of 40, in reports for 2023.',
        '3 lines are blank.',
        'Older reports are missing.',
        'Fines are final amounts.',
        'This page covers 40 trips.',
        'Half of the trips were to one city.',
      ],
    };
    assert.deepEqual(findUnshownTakeaways(insight, 'Trips by judges. This page covers 40 trips.'), [
      'Half of the trips were to one city.',
    ]);
  });
});
