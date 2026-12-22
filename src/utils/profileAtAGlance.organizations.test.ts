import assert from 'node:assert/strict';
import test from 'node:test';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import { buildProfileAtAGlance } from './profileAtAGlance.ts';

test('a company whose name mentions a court is described by its registration, not as a court', () => {
  const samCourtNameDossier: LiveArchetypeDossier = {
    key: 'org:0a84630e62b97cf8',
    archetype: 'corporate-family',
    archetypeLabel: 'SAM.gov registrant',
    engineGroup: 'organizations',
    title: 'TEP FLINT BANKRUPTCY COURT LLC',
    subtitle: 'SAM.gov registrant',
    catalogSources: ['spicyentities'],
    servingTable: 'organizations',
    rollupMode: 'parent',
    supportsParentRollup: false,
    conflictCount: 0,
    plainSummary: '',
    whyItMatters: '',
    identifiers: [{ label: 'UEI', value: 'EMNJU3TEBLS7', system: 'plain' }],
    stats: [],
    relationships: [],
    tables: [],
    ddkTables: [],
  };
  const summary = buildProfileAtAGlance(samCourtNameDossier);
  assert.doesNotMatch(summary, /bankruptcy court\b/i);
  assert.match(summary, /SAM\.gov registrant/i);
});

test('P3 & P4 moved education/health orgs never claim Medicare-certified and emit computed lead insights with source and date', () => {
  const georgetown: LiveArchetypeDossier = {
    key: 'org:d96dad9ec8acc521',
    archetype: 'hospital-research',
    archetypeLabel: 'College or university',
    engineGroup: 'organizations',
    title: 'Georgetown University',
    subtitle: 'College or university',
    catalogSources: ['spicyentities'],
    servingTable: 'S04 graph_edges_by_subject',
    rollupMode: 'parent',
    supportsParentRollup: false,
    conflictCount: 0,
    plainSummary: 'Georgetown University (College or university) has 82 linked records (as of Nov 22, 2026).',
    whyItMatters: '',
    identifiers: [
      { label: 'IRS EIN', value: '530196603', system: 'ein' },
      { label: 'State', value: 'DC', system: 'plain' },
    ],
    stats: [
      { label: 'Linked records', value: '82', scopeNote: 'As of Nov 22, 2026', plainNote: '', stafferNote: '' },
      { label: 'Congressional testimony', value: '82', scopeNote: 'As of Nov 22, 2026', plainNote: '', stafferNote: '' },
    ],
    relationships: [
      {
        key: 'r1',
        relationshipType: 'testified_representing',
        subjectId: 'person:a',
        subjectLabel: 'Jeffrey Huther',
        subjectKind: 'person',
        objectId: 'org:d96dad9ec8acc521',
        objectLabel: 'Georgetown University',
        objectKind: 'organization',
        validFrom: '2026-03-18',
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
      {
        key: 'r2',
        relationshipType: 'testified_representing',
        subjectId: 'person:b',
        subjectLabel: 'Laura K. Cooper',
        subjectKind: 'person',
        objectId: 'org:d96dad9ec8acc521',
        objectLabel: 'Georgetown University',
        objectKind: 'organization',
        validFrom: '2025-12-16',
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
    ],
    tables: [],
    ddkTables: [],
  };

  const guSummary = buildProfileAtAGlance(georgetown);
  assert.doesNotMatch(guSummary, /medicare-certified/i);
  assert.doesNotMatch(guSummary, /in this release/i);
  assert.match(guSummary, /College or university/i);
  assert.match(guSummary, /testified before Congress 82 times/i);
  assert.match(guSummary, /Mar 18, 2026/);
  assert.match(guSummary, /Nov 22, 2026/);

  const cmsHospital: LiveArchetypeDossier = {
    ...georgetown,
    key: '050454',
    title: 'UCSF Medical Center',
    archetypeLabel: 'University, hospital, or research center',
    servingTable: 'hospital_cost_reports',
    identifiers: [{ label: 'CMS CCN', value: '050454', system: 'plain' }],
    stats: [{ label: 'Cost reports', value: '5', plainNote: '', stafferNote: '' }],
    relationships: [],
  };
  assert.match(buildProfileAtAGlance(cmsHospital), /Medicare-certified hospital \(CMS CCN 050454\)/);

  const scotus: LiveArchetypeDossier = {
    ...georgetown,
    key: 'org:6c6ab6a741ef4ab8',
    archetype: 'court',
    archetypeLabel: 'Court',
    title: 'Supreme Court of the United States',
    identifiers: [],
    stats: [{ label: 'Linked records', value: '141', scopeNote: 'As of Nov 22, 2026', plainNote: '', stafferNote: '' }],
    relationships: [
      {
        key: 'j1',
        relationshipType: 'judge_of',
        subjectId: 'person:kbj',
        subjectLabel: 'Ketanji Brown Jackson',
        subjectKind: 'person',
        objectId: 'org:6c6ab6a741ef4ab8',
        objectLabel: 'Supreme Court of the United States',
        objectKind: 'organization',
        validFrom: '2022-04-08',
        isCurrent: true,
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
      {
        key: 'j2',
        relationshipType: 'judge_of',
        subjectId: 'person:breyer',
        subjectLabel: 'Stephen Breyer',
        subjectKind: 'person',
        objectId: 'org:6c6ab6a741ef4ab8',
        objectLabel: 'Supreme Court of the United States',
        objectKind: 'organization',
        validFrom: '1994-08-03',
        validThrough: '2022-06-30',
        isCurrent: false,
        roleDetail: 'Retired (senior status 2022-06-30)',
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
      {
        key: 't1',
        relationshipType: 'testified_representing',
        subjectId: 'person:w1',
        subjectLabel: 'Chief Justice Witness',
        subjectKind: 'person',
        objectId: 'org:6c6ab6a741ef4ab8',
        objectLabel: 'Supreme Court of the United States',
        objectKind: 'organization',
        validFrom: '2026-07-14',
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
    ],
  };
  const scSummary = buildProfileAtAGlance(scotus);
  assert.doesNotMatch(scSummary, /in this release/i);
  assert.match(scSummary, /Links 2 federal judges \(1 currently serving\b/i);
  assert.match(scSummary, /latest appointment Apr 8, 2022/);
  assert.match(scSummary, /Federal Judicial Center/i);
  assert.match(scSummary, /Nov 22, 2026/);

  // An appointment dated January 1 is a day when the source says so, and a year when it does not.
  const onNewYear = (datePrecision?: string): LiveArchetypeDossier => ({
    ...scotus,
    relationships: scotus.relationships.map((r) =>
      r.validFrom === '2022-04-08' ? { ...r, validFrom: '2027-01-01', ...(datePrecision ? { datePrecision } : {}) } : r
    ),
  });
  assert.match(buildProfileAtAGlance(onNewYear('exact_day')), /latest appointment Jan 1, 2027/);
  assert.match(buildProfileAtAGlance(onNewYear()), /latest appointment 2027/);
});
