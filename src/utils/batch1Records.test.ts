import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildCsrGraphIndex } from './csrGraphIndex.ts';
import { formatRelationshipDateContext } from './civicLabelFormatters.ts';
import { extractExecutiveOrderReferences } from './executiveOrderParser.ts';
import { resolveUltimateParent } from './graphKernel.ts';
import { parseDistrictCode } from './districtParser.ts';
import { normalizeDisplayName } from './displayNormalization.ts';
import { groupProfileRelationships } from './relationshipGrouping.ts';
import type { GraphEdgeRecord } from '../types/graph.ts';

function makeEdge(overrides: Partial<GraphEdgeRecord>): GraphEdgeRecord {
  return {
    key: overrides.key ?? 'e1',
    subjectId: overrides.subjectId ?? 'person:1',
    subjectLabel: overrides.subjectLabel ?? 'Test Person',
    subjectKind: overrides.subjectKind ?? 'person',
    relationshipType: overrides.relationshipType ?? 'officer_of',
    objectId: overrides.objectId ?? 'org:1',
    objectLabel: overrides.objectLabel ?? 'Test Org',
    objectKind: overrides.objectKind ?? 'organization',
    conflict: overrides.conflict ?? false,
    sourceCatalog: overrides.sourceCatalog ?? 'test',
    ...overrides,
  };
}

describe('Batch 1 pure utilities (H1, H5, H7, H11, H15, H16, H17)', () => {
  it('H1: csrGraphIndex.resolveNode matches exact ID/label only, never prefix or substring', () => {
    const edges: GraphEdgeRecord[] = [
      makeEdge({
        key: 'e-tx',
        subjectId: 'org:tx27',
        subjectLabel: 'Tx27 Recount Fund',
        subjectKind: 'organization',
        objectId: 'org:fec',
        objectLabel: 'FEC',
        objectKind: 'agency',
      }),
      makeEdge({
        key: 'e-va',
        subjectId: 'org:va',
        subjectLabel: 'Veterans Affairs Department',
        subjectKind: 'agency',
        objectId: 'org:gov',
        objectLabel: 'U.S. Government',
        objectKind: 'agency',
      }),
      makeEdge({
        key: 'e-menendez',
        subjectId: 'person:dad',
        subjectLabel: 'Robert Menendez Sr.',
        subjectKind: 'person',
        objectId: 'org:senate-fr',
        objectLabel: 'Senate Foreign Relations Committee',
        objectKind: 'committee',
      }),
    ];
    const index = buildCsrGraphIndex(edges);
    assert.equal(index.resolveNode('M001226'), null);
    assert.equal(index.resolveNode('Robert Menendez'), null);
    assert.equal(index.resolveNode('Texas'), null);
    assert.equal(index.resolveNode('Virginia'), null);
    assert.equal(index.resolveNode('org:tx27')?.label, 'Tx27 Recount Fund');
  });

  it('H5: formatRelationshipDateContext labels appointed_to start date Appointed, not Nominated', () => {
    const label = formatRelationshipDateContext({
      relationshipType: 'appointed_to',
      validFrom: '2003-08-06',
      isCurrent: true,
    });
    assert.equal(label.toLowerCase().includes('nominated'), false);
    assert.ok(label.includes('Appointed'));
  });

  it('H7: extractExecutiveOrderReferences reads Revoked by / Amended by / Superseded by in reverse and does not truncate at 12', () => {
    const refs = extractExecutiveOrderReferences(
      'See Executive Order 13992.',
      '13771',
      'Revoked by EO 13992; Amended by EO 13800; Superseded by EO 14000.'
    );
    const eo13992 = refs.referencedOrders.find((r) => r.eoNumber === '13992');
    const eo13800 = refs.referencedOrders.find((r) => r.eoNumber === '13800');
    const eo14000 = refs.referencedOrders.find((r) => r.eoNumber === '14000');
    assert.equal(eo13992?.relation, 'Revoked by');
    assert.equal(eo13800?.relation, 'Amended by');
    assert.equal(eo14000?.relation, 'Superseded by');

    const manyBody = Array.from({ length: 15 }, (_, i) => `Pursuant to Executive Order ${12000 + i}.`).join(' ');
    const manyRefs = extractExecutiveOrderReferences(manyBody, '14999');
    assert.equal(manyRefs.referencedOrders.length, 15);
  });

  it('H11: resolveUltimateParent never returns raw org: ID and relationshipGrouping sets Subsidiary direction', () => {
    const edges: GraphEdgeRecord[] = [
      makeEdge({
        key: 'e-gp',
        subjectId: 'org:motion',
        subjectLabel: 'MOTION INDUSTRIES, INC.',
        subjectKind: 'organization',
        relationshipType: 'ultimate_parent',
        objectId: 'org:4d85ec915cdd5494',
        objectLabel: 'GENUINE PARTS COMPANY',
        objectKind: 'organization',
      }),
    ];
    const resolved = resolveUltimateParent('org:4d85ec915cdd5494', edges);
    assert.equal(resolved.parentId, 'org:4d85ec915cdd5494');
    assert.equal(resolved.parentName, 'GENUINE PARTS COMPANY');
    assert.equal(/^org:/.test(resolved.parentName), false);

    const groupsFromParent = groupProfileRelationships(edges, {
      dossierKey: 'org:4d85ec915cdd5494',
      selfTitle: 'GENUINE PARTS COMPANY',
    });
    assert.equal(groupsFromParent.length, 1);
    assert.equal(groupsFromParent[0].roles[0].roleLabel, 'Subsidiary');

    const groupsFromChild = groupProfileRelationships(edges, {
      dossierKey: 'org:motion',
      selfTitle: 'MOTION INDUSTRIES, INC.',
    });
    assert.equal(groupsFromChild[0].roles[0].roleLabel, 'Parent company');
  });

  it('H15: parseDistrictCode distinguishes West Virginia from Virginia and Washington, D.C. from Washington', () => {
    assert.equal(parseDistrictCode('West Virginia')?.stateAbbr, 'WV');
    assert.equal(parseDistrictCode('Washington, D.C.')?.stateAbbr, 'DC');
    assert.equal(parseDistrictCode('Washington D.C.')?.stateAbbr, 'DC');
    assert.equal(parseDistrictCode('Virginia')?.stateAbbr, 'VA');
    assert.equal(parseDistrictCode('Washington')?.stateAbbr, 'WA');
  });

  it('H16: normalizeDisplayName preserves uppercase middle initials A and V', () => {
    assert.equal(normalizeDisplayName('WILLIAM V HILLEARY'), 'William V Hilleary');
    assert.equal(normalizeDisplayName('JOHN A. SMITH'), 'John A. Smith');
    assert.equal(normalizeDisplayName('Roe v. Wade'), 'Roe v. Wade');
    assert.equal(normalizeDisplayName('Smith v Jones'), 'Smith v Jones');
  });

  it('H17: groupProfileRelationships shows separate periods instead of merging 1995-1999 and 2021-present into 1995 to present', () => {
    const edges: GraphEdgeRecord[] = [
      makeEdge({
        key: 'e-old',
        // A role with real terms. Dates on officer and director records are SEC filing dates.
        relationshipType: 'committee_member',
        subjectId: 'person:p1',
        objectId: 'org:c1',
        objectLabel: 'Example Corp',
        validFrom: '1995-01-01',
        validThrough: '1999-12-31',
        isCurrent: false,
      }),
      makeEdge({
        key: 'e-new',
        relationshipType: 'committee_member',
        subjectId: 'person:p1',
        objectId: 'org:c1',
        objectLabel: 'Example Corp',
        validFrom: '2021-03-01',
        validThrough: undefined,
        isCurrent: true,
      }),
    ];
    const groups = groupProfileRelationships(edges, { dossierKey: 'person:p1' });
    assert.equal(groups.length, 1);
    assert.equal(groups[0].dateSummary, '1995–1999; 2021 to present');
  });

  it('A2: extractExecutiveOrderReferences captures Revokes in part, Suspends, and carries verb across semicolon lists', () => {
    const refs = extractExecutiveOrderReferences(
      'Section 1. Executive Order 13920 is hereby suspended for 90 days.',
      '13990',
      'Revokes: EO 13766, Jan 2017; EO 13778, Feb 2017; EO 13783, Mar 2017. Revokes in part: EO 13834, May 2018. Suspends: EO 13920, May 2020.'
    );
    const byNum = new Map(refs.referencedOrders.map((r) => [r.eoNumber, r.relation]));
    assert.equal(byNum.get('13766'), 'Revokes');
    assert.equal(byNum.get('13778'), 'Revokes');
    assert.equal(byNum.get('13783'), 'Revokes');
    assert.equal(byNum.get('13834'), 'Revokes in part');
    assert.equal(byNum.get('13920'), 'Suspends');
  });

  it('A3: normalizeDisplayName never converts uppercase middle initial V. into legal versus v.', () => {
    assert.equal(normalizeDisplayName('WILLIAM V. HILLEARY'), 'William V. Hilleary');
    assert.equal(normalizeDisplayName('GEORGE V. VOINOVICH'), 'George V. Voinovich');
    assert.equal(normalizeDisplayName('ROBERT V. DENNEY'), 'Robert V. Denney');
    assert.equal(normalizeDisplayName('Brown v. Board of Education'), 'Brown v. Board of Education');
  });

  it('B7: federalAgencyMatching keeps DOE mapped to Energy Department and excludes SSA from HHS and PBGC from DOL', async () => {
    const { findAgencyRecord, matchesOiraAgency, getAgencyNameVariants } = await import('./federalAgencyMatching.ts');
    const agencies = [
      { resource_iri: 'urn:ref:federal-register-agency:140', fr_id: '140', slug: 'energy-department', name: 'Energy Department', short_name: 'DOE', parent: '', regulations_gov_codes: ['DOE'] },
      { resource_iri: 'urn:ref:federal-register-agency:139', fr_id: '139', slug: 'eere', name: 'Energy Efficiency and Renewable Energy Office', short_name: 'DOE', parent: 'urn:ref:federal-register-agency:140', regulations_gov_codes: ['EERE'] },
    ];
    assert.equal(findAgencyRecord(agencies, 'DOE')?.name, 'Energy Department');
    assert.equal(getAgencyNameVariants('Federal Register Office').includes('Federal Register'), false);
    assert.equal(matchesOiraAgency('Social Security Administration', 'SSA', '0960-AA01', 'Health and Human Services Department', 'HHS', ['HHS']), false);
    assert.equal(matchesOiraAgency('Centers for Medicare & Medicaid Services', 'CMS', '0938-AA01', 'Health and Human Services Department', 'HHS', ['HHS']), true);
    assert.equal(matchesOiraAgency('Pension Benefit Guaranty Corporation', 'PBGC', '1212-AA01', 'Labor Department', 'DOL', ['DOL']), false);
    assert.equal(matchesOiraAgency('Occupational Safety and Health Administration', 'OSHA', '1218-AA01', 'Labor Department', 'DOL', ['DOL']), true);
  });

  it('B9: asOptionalNumber returns null for missing values instead of 0', async () => {
    const { asOptionalNumber } = await import('./civicPrimitives.ts');
    assert.equal(asOptionalNumber(null), null);
    assert.equal(asOptionalNumber(undefined), null);
    assert.equal(asOptionalNumber(''), null);
    assert.equal(asOptionalNumber('   '), null);
    assert.equal(asOptionalNumber(0), 0);
    assert.equal(asOptionalNumber('42.5'), 42.5);
  });

  it('B8: buildDossierPolicyTopics returns empty list instead of guessing congress when no keywords match', async () => {
    const { buildDossierPolicyTopics } = await import('./dossierAppearsIn.ts');
    const topics = buildDossierPolicyTopics({
      key: 'org:example',
      archetype: 'corporate-family',
      archetypeLabel: 'Company',
      engineGroup: 'organizations',
      title: 'Acme Widgets LLC',
      subtitle: 'Private company',
      catalogSources: [],
      servingTable: 'organizations',
      rollupMode: 'legal',
      supportsParentRollup: false,
      inConnectionGraph: false,
      notableTwoHopPaths: [],
      conflictCount: 0,
      plainSummary: 'No matching policy terms here.',
      whyItMatters: '',
      identifiersHeading: '',
      identifiers: [],
      stats: [],
      relationships: [
        {
          key: 'edge:example',
          subjectId: 'org:example',
          subjectLabel: 'Acme Widgets LLC',
          subjectKind: 'organization',
          relationshipType: 'connected_organization',
          objectId: 'org:senate-pac',
          objectLabel: 'Senate Victory Fund',
          objectKind: 'organization',
          roleDetail: 'court filing',
          isCurrent: true,
          conflict: false,
          sourceCatalog: 'test',
        },
      ],
      tables: [],
      ddkTables: [],
    });
    assert.deepEqual(topics, []);
  });
});
