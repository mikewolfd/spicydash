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
  assert.equal(summary, 'TEP FLINT BANKRUPTCY COURT LLC is registered on SAM.gov to do business with the federal government.');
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
      { label: 'Main connections', value: '82', scopeNote: 'As of Nov 22, 2026', plainNote: '', stafferNote: '' },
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
  assert.match(guSummary, /testified before Congress for Georgetown University 82 times/);
  assert.match(guSummary, /Mar 18, 2026/);

  const cmsHospital: LiveArchetypeDossier = {
    ...georgetown,
    key: '050454',
    title: 'UCSF Medical Center',
    archetypeLabel: 'University, hospital, or research center',
    servingTable: 'hospital_cost_reports',
    identifiers: [{ label: 'CMS CCN', value: '050454', system: 'plain' }],
    plainSummary: '',
    stats: [{ label: 'Cost reports', value: '5', plainNote: '', stafferNote: '' }],
    relationships: [],
  };
  assert.match(buildProfileAtAGlance(cmsHospital), /^UCSF Medical Center is a hospital certified by Medicare\./);

  const scotus: LiveArchetypeDossier = {
    ...georgetown,
    key: 'org:6c6ab6a741ef4ab8',
    archetype: 'court',
    archetypeLabel: 'Court',
    title: 'Supreme Court of the United States',
    identifiers: [],
    stats: [{ label: 'Main connections', value: '141', scopeNote: 'As of Nov 22, 2026', plainNote: '', stafferNote: '' }],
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
  assert.equal(scSummary, 'Of the 3 newest records on the Supreme Court of the United States, 2 name judges, 1 of them now serving.');

  // An appointment dated January 1 is a day when the source says so, and a year when it does not.
  const onNewYear = (datePrecision?: string): LiveArchetypeDossier => ({
    ...scotus,
    stats: [],
    relationships: scotus.relationships.map((r) =>
      r.validFrom === '2022-04-08' ? { ...r, validFrom: '2027-01-01', ...(datePrecision ? { datePrecision } : {}) } : r
    ),
  });
  assert.match(buildProfileAtAGlance(onNewYear('exact_day')), /The newest was appointed on Jan 1, 2027\./);
  assert.match(buildProfileAtAGlance(onNewYear()), /The newest was appointed in 2027\./);
});

test('a company that reported lobbying costs opens with them', () => {
  const summary = buildProfileAtAGlance({
    key: 'org:1', archetype: 'corporate-family', archetypeLabel: 'SEC registrant', title: 'Pfizer Inc.', subtitle: 'SEC registrant',
    plainSummary: '', identifiers: [], relationships: [], tables: [],
    stats: [{ label: 'Spent on lobbying', value: '$12.63M', periodLabel: '2025' }],
  } as unknown as LiveArchetypeDossier);
  assert.equal(summary, 'Pfizer Inc. reported spending $12.63 million on lobbying in 2025. Pfizer Inc. files reports with the Securities and Exchange Commission (SEC).');
});
