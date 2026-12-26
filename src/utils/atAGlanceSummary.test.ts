import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../data/archetypeRegistry';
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
} from './atAGlanceSummary';

describe('recordTypeLabels', () => {
  it('provides natural singular and plural labels for all 35 record types', () => {
    assert.equal(ALL_ARCHETYPES.length, 37);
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
  it('keeps names and acronyms in button labels', () => {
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
    assert.match(perezText, /^Mia Roberts Perez is a judge on the U\.S\. District Court for the Eastern District of Pennsylvania/);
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
    assert.match(commText, /^The Senate Committee on Commerce and Manufactures no longer exists\. It was active from 1816 to 1825\./);
    assert.doesNotMatch(commText, /current member|hearing/i);

    const ndIll: LiveArchetypeDossier = {
      ...epa,
      key: 'org:03fcc9e80666f237',
      archetype: 'court',
      archetypeLabel: 'Court',
      title: 'District Court, N.D. Illinois',
      subtitle: 'Court',
      stats: [{ label: 'Main connections', value: '30', plainNote: '', stafferNote: '' }],
      relationships: [{ ...epa.relationships[0], validFrom: '2024-11-12', validThrough: undefined }],
    };
    const ndText = buildProfileAtAGlance(ndIll);
    // Only one of its 30 connections is loaded, so the page may not say that it has no judges
    assert.equal(ndText, 'District Court, N.D. Illinois is a federal district court for the Northern District of Illinois.');
    assert.doesNotMatch(ndText, /company/i);

    // The lists of grants, lobbying and board seats load later, so the opening may not say that there is nothing more.
    const person: LiveArchetypeDossier = { ...epa, key: 'person:1', title: 'Gorsky Alex', relationships: [], stats: [] };
    const opening = (archetype: LiveArchetypeDossier['archetype'], archetypeLabel: string) =>
      buildProfileAtAGlance({ ...person, archetype, archetypeLabel });
    assert.equal(opening('lobbyist-witness', 'Lobbyist'), 'Gorsky Alex is listed as a lobbyist in public records.');
    assert.match(opening('corporate-insider', 'Corporate insider'), /named in reports to the SEC .* The SEC puts surnames first\.$/);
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
      ['net-interest', '$969.94B', { periodLabel: 'FY 2025' }],
      ['gross-debt', '$40.86T', { asOfDate: '2026-12-18' }],
    ],
    says: 'Interest on that debt cost $969.94 billion in fiscal year 2025. The debt was $40.86 trillion on Dec 18, 2026, counting money the government owes to itself.',
  },
  'awards-and-leases': {
    headline: 'California Department of Health Care Services received $119.15B in federal awards over the past 12 months, more than any other recipient',
    figures: [
      ['all-awards', '$2.31T', { periodLabel: 'Past 12 months' }],
      // One agency's extract: it must never stand for all federal awards.
      ['net-awards', '$177.86M', { periodLabel: 'FY 2025' }],
    ],
    says: 'All recipients together were awarded $2.31 trillion in contracts, grants, loans and other aid.',
  },
  'lobbying-and-outside-spending': {
    headline: 'Organizations reported $3.30B in lobbying costs in 2025',
    figures: [
      ['lobbying-in-house', '$3.30B', { periodLabel: '2025' }],
      ['lobbying-firm-income', '$2.80B', { periodLabel: '2025' }],
      ['outside-spending', '$4.44B', { periodLabel: '2024 cycle' }],
    ],
    says: 'Lobbying firms separately reported $2.80 billion in client income. Some of it is the same money, so do not add the two. Outside groups reported spending $4.44 billion in the 2024 cycle.',
  },
};

describe('the paragraph under a dashboard finding', () => {
  it('adds figures the finding does not give, found by their key', () => {
    for (const [slug, { figures, headline, says }] of Object.entries(PARAGRAPH_CASES)) {
      const text = paragraphFor(slug, figures, headline);
      assert.ok(text.endsWith(` ${says}`), `${slug}:\n${text}`);
    }
  });

  it('says what each finding means, even without figures', () => {
    for (const { slug } of DASHBOARD_CATALOG_26) {
      const text = buildDashboardAtAGlance({ id: slug, title: 'Title only', stats: [] });
      assert.match(text, /^\p{Lu}.{30,}\.$/u, slug);
      assert.doesNotMatch(text, /Title only|This page (?:also )?covers/, slug);
    }
  });

  it('leaves out a figure the finding already gives, and compares whole figures', () => {
    const priority: Figure[] = [['priority', '28']];
    assert.match(paragraphFor('gao-recommendations', priority, '128 of 15,539 items'), /marks 28 of the open ones/);
    assert.doesNotMatch(paragraphFor('gao-recommendations', priority, '28 of 15,539 items'), /28/);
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
