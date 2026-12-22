import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_22_ARCHETYPES } from '../data/archetypeRegistry';
import { DASHBOARD_DIRECTORY_30 } from '../data/dashboardDirectory';
import {
  getCapitalizedRecordTypeLabel,
  getRecordTypeLabel,
  RECORD_TYPE_LABELS,
} from '../data/recordTypeLabels';
import type { LiveArchetypeDossier } from '../types/entities';
import {
  buildDashboardAtAGlance,
  buildProfileAtAGlance,
  buildTopicAtAGlance,
  formatActionHeadingLabel,
  formatCountNoun,
  withArticle,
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
  it('handles a/an, singular/plural, and acronym casing in button labels', () => {
    assert.equal(withArticle('U.S. Code section'), 'a U.S. Code section');
    assert.equal(withArticle('executive order'), 'an executive order');
    assert.equal(withArticle('federal agency'), 'a federal agency');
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

  it('produces non-boilerplate hand-written summaries for all 30 dashboards and 4 topics and separates FEC fines (P2)', () => {
    for (const dash of DASHBOARD_DIRECTORY_30) {
      const text = buildDashboardAtAGlance({
        id: dash.id,
        title: dash.title,
        stats: [
          { label: 'Distinct awards', value: '227', plainNote: 'Extract', stafferNote: '' },
          { label: 'Net obligations (extract)', value: '$177.86M', plainNote: 'Extract', stafferNote: '' },
        ],
        updatedDate: '2026-12-20T00:00:00Z',
      });
      assert.doesNotMatch(text, /brings together linked public filings in one searchable view/i);
      assert.doesNotMatch(text, /Exact figures include/i);
      assert.ok(text.length > 40, `Too short for ${dash.id}: ${text}`);
    }

    const fecText = buildDashboardAtAGlance({
      id: 'insight-fec-fara-enforcement',
      title: 'FEC & Lobbying Enforcement',
      stats: [
        { label: 'FEC legal matters', value: '128', plainNote: 'Counted once per matter', stafferNote: '' },
        { label: 'Final determinations', value: '$94,311', plainNote: '16 administrative fines with a reported amount. Payment amounts are separate.', stafferNote: '' },
        { label: 'Lobbying filings', value: '45', plainNote: '', stafferNote: '' },
      ],
      updatedDate: '2026-12-20T00:00:00Z',
    });
    assert.match(fecText, /128 FEC legal matters, including 16 administrative fines with reported determinations totaling \$94,311/);
    assert.doesNotMatch(fecText, /128 FEC legal matters totaling \$94,311/);

    const topicText = buildTopicAtAGlance({
      topicId: 'health',
      topicName: 'Healthcare & Drugs',
      stats: [
        { label: 'Scoped agencies', value: '8', unit: 'agencies', plainNote: '', stafferNote: '' },
        { label: 'Issue lobbying spend', value: '$66.30M', unit: '4 issue codes', plainNote: '', stafferNote: '' },
      ],
      updatedDate: '2026-12-20T00:00:00Z',
    });
    assert.match(topicText, /8 core agencies/);
    assert.match(topicText, /\$66\.30M in reported lobbying across 4 issue codes/);
    assert.doesNotMatch(topicText, /Exact totals include/);
  });
});
