import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_22_ARCHETYPES } from '../data/archetypeRegistry';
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
} from './atAGlanceSummary';

describe('recordTypeLabels', () => {
  it('provides natural singular and plural labels for all 22 record types', () => {
    assert.equal(ALL_22_ARCHETYPES.length, 22);
    for (const spec of ALL_22_ARCHETYPES) {
      const entry = RECORD_TYPE_LABELS[spec.id];
      assert.ok(entry, `missing label entry for ${spec.id}`);
      assert.ok(entry.singular.trim().length > 0);
      assert.ok(entry.plural.trim().length > 0);
      assert.ok(!/\band\b.*\brecord\b/i.test(entry.singular), `awkward label for ${spec.id}: ${entry.singular}`);
      const cap = getCapitalizedRecordTypeLabel(spec.id);
      assert.equal(cap[0], cap[0].toUpperCase());
    }
    assert.equal(getRecordTypeLabel('bill-diff'), 'bill');
    assert.equal(getRecordTypeLabel('bill-diff', 2), 'bills');
  });
});

describe('atAGlanceSummary', () => {
  it('omits partial, missing, zero, and N/A stats from profile At a glance text', () => {
    const dossier: LiveArchetypeDossier = {
      archetype: 'federal-agency',
      archetypeLabel: 'Federal agency',
      engineGroup: 'organizations',
      key: 'EPA',
      title: 'Environmental Protection Agency',
      subtitle: 'Independent federal agency',
      catalogSources: [],
      servingTable: 'agencies',
      rollupMode: 'legal',
      supportsParentRollup: false,
      conflictCount: 0,
      plainSummary: 'Environmental agency.',
      whyItMatters: 'Issues environmental regulations.',
      identifiers: [],
      ddkTables: [],
      stats: [
        {
          label: 'Federal rules',
          value: '4,569',
          plainNote: 'Published rules',
          stafferNote: 'fr',
        },
        {
          label: 'Partial contracts',
          value: '12',
          plainNote: 'Sampled',
          stafferNote: 'usaspending',
          coverage: {
            state: 'partial_sample',
            loadedRows: 100,
            sourceTotalRows: 1000,
            matchedInSample: 12,
            reason: 'Sampled source file',
          },
        },
        {
          label: 'Empty count',
          value: '0',
          plainNote: 'None',
          stafferNote: 'x',
        },
        {
          label: 'Unknown stat',
          value: 'N/A',
          plainNote: 'None',
          stafferNote: 'y',
        },
      ],
      relationships: [],
      tables: [],
      staleData: { stale: true, asOf: '2026-01-15', sources: ['cached'] },
    };

    const text = buildProfileAtAGlance(dossier);
    assert.match(text, /Environmental Protection Agency/);
    assert.match(text, /4,569 federal rules/);
    assert.doesNotMatch(text, /Partial contracts|12/);
    assert.doesNotMatch(text, /Empty count/);
    assert.doesNotMatch(text, /N\/A/);
    assert.match(text, /2026/);
  });

  it('builds grounded At a glance text for dashboards and topics without inventing missing numbers', () => {
    const dashText = buildDashboardAtAGlance({
      title: 'GAO oversight reports',
      stats: [
        {
          label: 'Reports tracked',
          value: '1,234',
          plainNote: 'Published GAO reports',
          stafferNote: 'gao',
        },
      ],
      updatedDate: '2026-03-01',
    });
    assert.match(dashText, /GAO oversight reports/);
    assert.match(dashText, /1,234 reports tracked/i);

    const topicText = buildTopicAtAGlance({
      topicName: 'Energy & Climate',
      stats: [
        {
          label: 'Linked entities',
          value: '10',
          plainNote: 'Matched',
          stafferNote: 'x',
        },
        {
          label: 'Recent bills',
          value: '0',
          plainNote: 'None',
          stafferNote: 'y',
        },
        {
          label: 'Lobbying issues',
          value: '5',
          plainNote: 'Disclosures',
          stafferNote: 'z',
        },
      ],
      updatedDate: '2026-02-01',
    });
    assert.match(topicText, /Energy & Climate/);
    assert.match(topicText, /10 linked entities/);
    assert.match(topicText, /5 lobbying issues/);
    assert.doesNotMatch(topicText, /0 recent bills/);
  });
});
