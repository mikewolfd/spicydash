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
  it('provides natural singular and plural labels for all 22 record types', () => {
    assert.equal(ALL_22_ARCHETYPES.length, 22);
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
    assert.match(epaText, /1995–2026/);

    const arthrotec: LiveArchetypeDossier = {
      ...epa,
      key: 'Arthrotec 50',
      archetype: 'atlas-concept',
      title: 'Arthrotec 50',
      stats: [],
      relationships: [],
    };
    const arthText = buildProfileAtAGlance(arthrotec);
    assert.ok(arthText.length > 40);
    assert.match(arthText, /Arthrotec 50/);
  });

  it('produces non-boilerplate hand-written summaries for all 30 dashboards and 4 topics', () => {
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

    const topicText = buildTopicAtAGlance({
      topicId: 'topic-healthcare',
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
