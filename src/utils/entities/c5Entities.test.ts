import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RELATIONSHIP_GROUPS, relationshipGroupOf } from '../../data/connectionGroups.ts';
import { FLAG_IS_CURRENT, FLAG_IS_LINK, FLAG_IS_STRICT_LINK, OWNERSHIP_CHILD_TO_PARENT } from '../../data/spicyEntitiesMeta.ts';
import { buildCommitteeActivity } from '../../server/dossiers/archetypes/committeeActivity.ts';
import {
  createLobbyingTally,
  describeCompanyLobbying,
  matchCompanies,
  planCompanyMatch,
} from '../../server/dossiers/archetypes/companyLobbying.ts';
import { buildEntityGraphLinksAndIdentifiers, buildEntityGraphRelationshipsTable } from '../../server/dossiers/archetypes/entityGraphDossierTransforms.ts';
import { describeEntity } from '../../server/dossiers/archetypes/entityGraphNarrative.ts';
import type { ResolvedEntityGraphRecord } from '../../server/dossiers/archetypes/entityGraphResolver.ts';
import {
  abolishedAgencyNote,
  buildAgencyHierarchyTable,
  isAbolishedAgency,
} from '../../server/dossiers/archetypes/federalAgencyMatching.ts';
import { equivalentLegalNames, gseConservatorshipNotice } from '../../server/dossiers/archetypes/legalNames.ts';
import { NONPROFIT } from '../../server/dossiers/definedRecords/nonprofit.ts';
import { readPassage } from '../../server/dossiers/definedRecords/passages.ts';
import { agencyPassage } from '../../server/graph/agencyDescriptions.ts';
import { archetypeForOrgKind, uniqueCommitteeByName } from '../../server/graph/graphIndexBuilders.ts';
import type { RefspecAgencyRow } from '../../server/graph/graphTypes.ts';
import type { RecordDirectory } from '../../server/graph/recordDirectory.ts';
import { joinGrantPairs, newestReturns, normalizeGrantRecipientKey } from '../../server/publish/nonprofitJoins.ts';
import type { CsrGraphIndex } from '../../types/spicyEntities.ts';
import { buildAppRouteHash, parseAppHashRoute } from '../destinationModel.ts';
import { normalizeEntityMatchText } from '../entityGraphMatching.ts';
import { matchesAgencyPrimaryCfr } from '../federalAgencyProfile.ts';
import { connectionDetail } from './connectionDetail.ts';
import { listOfConnection } from './connectionLists.ts';
import {
  formatEntityName,
  formatEntityRelLabel,
  isVerifiedOfacLeiEntity,
  SANCTIONS_SCOPE_NOTICE,
} from './format.ts';
import { findShortestPaths } from './graphPaths.ts';
import { lobbyingAmountOf } from './moreConnections.ts';

function buildCsrGraph(
  names: string[],
  edges: [number, number, string, number?][]
): CsrGraphIndex {
  const numNodes = names.length;
  const relTypeVocab = [...new Set(edges.map(([, , rel]) => rel))];
  const relId = new Map(relTypeVocab.map((rel, idx) => [rel, idx]));
  const adj: { nb: number; edgeIdx: number; relTypeId: number; dir: 1 | -1; flags: number }[][] =
    Array.from({ length: numNodes }, () => []);
  edges.forEach(([u, v, rel, flags = FLAG_IS_CURRENT | FLAG_IS_LINK | FLAG_IS_STRICT_LINK], edgeIdx) => {
    const relTypeId = relId.get(rel)!;
    adj[u].push({ nb: v, edgeIdx, relTypeId, dir: 1, flags });
    adj[v].push({ nb: u, edgeIdx, relTypeId, dir: -1, flags });
  });
  const adjOffset = new Int32Array(numNodes + 1);
  const totalAdj = adj.reduce((sum, list) => sum + list.length, 0);
  const adjNeighbor = new Int32Array(totalAdj);
  const adjEdgeIdx = new Int32Array(totalAdj);
  const adjRelTypeId = new Int16Array(totalAdj);
  const adjDir = new Int8Array(totalAdj);
  const adjFlags = new Uint8Array(totalAdj);
  const strictDegree = new Int32Array(numNodes);
  const linkDegree = new Int32Array(numNodes);
  let ptr = 0;
  for (let u = 0; u < numNodes; u++) {
    adjOffset[u] = ptr;
    for (const step of adj[u]) {
      adjNeighbor[ptr] = step.nb;
      adjEdgeIdx[ptr] = step.edgeIdx;
      adjRelTypeId[ptr] = step.relTypeId;
      adjDir[ptr] = step.dir;
      adjFlags[ptr] = step.flags;
      ptr++;
    }
    strictDegree[u] = adj[u].length;
    linkDegree[u] = adj[u].length;
  }
  adjOffset[numNodes] = ptr;
  return {
    numNodes,
    numDirectedEdges: totalAdj,
    entityIds: names,
    canonicalNames: names,
    entityKinds: new Int8Array(numNodes),
    strictDegree,
    linkDegree,
    relTypeVocab,
    adjOffset,
    adjNeighbor,
    adjEdgeIdx,
    adjRelTypeId,
    adjDir,
    adjFlags,
    entityToIdx: new Map(names.map((name, idx) => [name, idx])),
    estimatedBytes: totalAdj * 16,
  };
}

describe('Cluster 5 entity & graph regressions', () => {
  it('routes Schedule R, EPA TRI, FACA, OFAC, and FARA to dedicated groups while preserving campaigns (ss-vznh, ss-0y7e, ss-9kpf)', () => {
    assert.ok(RELATIONSHIP_GROUPS.some((g) => g.id === 'campaigns'));
    assert.equal(relationshipGroupOf('controlled_by_exempt_org')?.id, 'schedule_r_related');
    assert.equal(relationshipGroupOf('epa_tri_parent_of')?.id, 'epa_facilities');
    assert.equal(relationshipGroupOf('faca_committee_member_of')?.id, 'advisory_committees');
    assert.equal(relationshipGroupOf('lobbied_agency')?.id, 'lobbying_domestic');
    assert.equal(relationshipGroupOf('fara_agent_at')?.id, 'fara');
    assert.equal(relationshipGroupOf('ofac_related_to')?.id, 'ofac_sanctions');
    assert.equal(relationshipGroupOf('excluded_by_agency')?.id, 'enforcement');
    assert.equal(OWNERSHIP_CHILD_TO_PARENT.has('controlled_by_exempt_org'), true);
    assert.equal(OWNERSHIP_CHILD_TO_PARENT.has('epa_tri_parent_of'), true);
    assert.equal(listOfConnection('controlled_by_exempt_org', 'outgoing'), 'schedule_r_related');
    assert.equal(listOfConnection('epa_tri_parent_of', 'outgoing'), 'epa_facilities');
  });

  it('recognizes verified OFAC SDN + GLEIF LEI entities only when both anchors exist (ss-9kpf)', () => {
    assert.equal(
      isVerifiedOfacLeiEntity([
        { system: 'ofac_uid', value: '45123' },
        { system: 'lei', value: '5493001234567890ABCD' },
      ]),
      true
    );
    assert.equal(isVerifiedOfacLeiEntity([{ system: 'ofac_uid', value: '45123' }]), false);
    assert.equal(
      isVerifiedOfacLeiEntity([
        { system: 'ofac_uid', value: 'ofac:0123456789abcdef' },
        { system: 'lei', value: '5493001234567890ABCD' },
      ]),
      false
    );
    assert.match(SANCTIONS_SCOPE_NOTICE, /individuals excluded/i);
    assert.match(formatEntityRelLabel('ofac_related_to', 'subject'), /OFAC Sanctions Designation/);
    assert.match(
      connectionDetail('list_type=SDN;program=RUSSIA-EO14024;aka=Haokun') ?? '',
      /List: SDN.*Program: RUSSIA-EO14024.*AKA: Haokun/
    );
  });

  it('reconciles NetChoice Form 990 $0 Part IX vs Schedule I and collapses casing variants (ss-vznh)', () => {
    const returns = newestReturns([
      {
        ein: '453796191',
        filing_id: '2025001',
        amended_raw: '',
        organization_name: 'NetChoice',
        tax_period_begin: '2024-01-01',
        tax_period_end: '2024-12-31',
        revenue_usd: 10_000_000,
        expenses_usd: 9_000_000,
        grants_paid_usd: 0,
      },
    ]);
    const pairs = new Map();
    joinGrantPairs(pairs, returns, new Set(['453796191']), [
      { ein: '453796191', filing_id: '2025001', recipient_ein: '', recipient_name: 'Techfreedom', cash_usd: 100_000 },
      { ein: '453796191', filing_id: '2025001', recipient_ein: '', recipient_name: 'Tech Freedom', cash_usd: 250_000 },
    ]);
    assert.equal(normalizeGrantRecipientKey('Techfreedom'), normalizeGrantRecipientKey('Tech Freedom'));
    assert.equal(pairs.size, 1);
    const [pair] = [...pairs.values()];
    assert.equal(pair.takerName, 'Tech Freedom');
    assert.equal(pair.total, 350_000);
    assert.equal(returns.get('453796191')?.[0].schedI, 350_000);

    const summary = NONPROFIT.summary?.({
      key: '453796191',
      row: {
        ein: '453796191',
        name: 'NetChoice',
        subsection: '06',
        end: '2024-12-31',
        years: [['2024-12-31', 10_000_000, 9_000_000, 0, 12, 350_000]],
      },
      related: {},
    });
    assert.match(summary ?? '', /Schedule I cash grants/);
    assert.doesNotMatch(summary ?? '', /\$0 of it/);
  });

  it('matches Fannie Mae statutory aliases, NetChoice spelling, self-lobbying dedup, and FKA KPI caveat (ss-jx1c, ss-vznh, ss-9nhh)', () => {
    assert.ok(equivalentLegalNames('fannie mae').includes('federal national mortgage association'));
    assert.ok(equivalentLegalNames('netchoice').includes('net choice'));
    assert.match(gseConservatorshipNotice('Federal National Mortgage Association') ?? '', /FHFA.*conservatorship.*2008/i);
    assert.equal(gseConservatorshipNotice('Microsoft Corporation'), null);

    const plan = planCompanyMatch(['Fannie Mae', 'PJM Interconnection LLC']);
    const tally = createLobbyingTally(plan.concerns);
    tally.add([
      {
        client_name: 'FEDERAL NATIONAL MORTGAGE ASSOCIATION',
        client_id: 'c1',
        registrant_name: 'FNMA',
        registrant_id: 'r1',
        filing_type: 'Q1',
        filing_year: 2025,
        filing_period: 'first_quarter',
        dt_posted: '2025-04-20T00:00:00Z',
        expenses: 2_000_000,
      },
      {
        client_name: 'Fannie Mae Holdings',
        client_id: 'c2',
        registrant_name: 'Outside Firm',
        registrant_id: 'r2',
        filing_type: 'Q1',
        filing_year: 2025,
        filing_period: 'first_quarter',
        dt_posted: '2025-04-20T00:00:00Z',
        income: 50_000,
      },
      {
        client_name: 'PJM Interconnection LLC',
        client_id: 'pjm-client',
        registrant_name: 'PJM Interconnection LLC',
        registrant_id: 'pjm-reg-1',
        filing_type: 'Q1',
        filing_year: 2025,
        filing_period: 'first_quarter',
        dt_posted: '2025-04-20T00:00:00Z',
        expenses: 400_000,
      },
      {
        client_name: 'PJM Interconnection LLC',
        client_id: 'pjm-client-dup',
        registrant_name: 'PJM Interconnection LLC',
        registrant_id: 'pjm-reg-2',
        filing_type: 'Q1',
        filing_year: 2025,
        filing_period: 'first_quarter',
        dt_posted: '2025-04-21T00:00:00Z',
        expenses: 400_000,
      },
    ]);
    const matched = matchCompanies(plan, tally.finish());
    const fannie = matched.get('fannie mae');
    assert.equal(fannie?.years.length, 1);
    assert.equal(fannie?.years[0].expenses, 2_000_000);
    const [fannieStat] = describeCompanyLobbying(fannie, '2026-12-23').stats;
    assert.match(fannieStat.scopeNote ?? '', /similar\/former-name filing excluded/i);

    const pjm = matched.get('pjm interconnection llc');
    assert.equal(pjm?.years[0].reports, 1);
  });

  it('never skips >5,000-edge endpoints while blocking >5,000-edge intermediate hubs (ss-2qoi)', () => {
    const names = ['org:lilly', 'person:bridge', 'gov:hhs', ...Array.from({ length: 5005 }, (_, i) => `leaf:${i}`)];
    const edges: [number, number, string][] = [
      [0, 1, 'employed_by'],
      [1, 2, 'former_official_of'],
    ];
    for (let i = 3; i < names.length; i++) {
      edges.push([2, i, 'granted_to']);
    }
    const graph = buildCsrGraph(names, edges);
    const result = findShortestPaths(graph, {
      srcEntityId: 'org:lilly',
      dstEntityId: 'gov:hhs',
      maxHops: 3,
      tier1HubCap: 5000,
      tier2HubCap: 5000,
    });
    assert.equal(result.found, true);
    assert.deepEqual(result.paths[0].entityIds, ['org:lilly', 'person:bridge', 'gov:hhs']);

    // Negative control: routing THROUGH gov:hhs (>5,000 edges) as an intermediate hub stays blocked.
    const transit = findShortestPaths(graph, {
      srcEntityId: 'leaf:0',
      dstEntityId: 'leaf:1',
      maxHops: 3,
      tier1HubCap: 5000,
      tier2HubCap: 5000,
    });
    assert.equal(transit.found, false);
    assert.match(transit.hubCapExplanation, /only as intermediate steps/i);
  });

  it('aliases #/connections to #/entities, preserves ?q=, fixes Lobbied Congress, and sorts agency lobbying by spend (ss-2qoi, c4-charts)', () => {
    const alias = parseAppHashRoute('#/connections?q=Huawei');
    assert.equal(alias?.kind, 'entities');
    if (alias?.kind === 'entities') {
      assert.equal(alias.tab, 'dossier');
      assert.equal(alias.query, 'Huawei');
    }
    const pathAlias = parseAppHashRoute('#/connections?view=paths&src=org%3Aa&dst=org%3Ab');
    assert.equal(pathAlias?.kind, 'entities');
    if (pathAlias?.kind === 'entities') {
      assert.equal(pathAlias.tab, 'six-degrees');
      assert.equal(pathAlias.src, 'org:a');
      assert.equal(pathAlias.dst, 'org:b');
    }
    assert.equal(buildAppRouteHash({ kind: 'entities', tab: 'dossier', query: 'NetChoice' }), '#/entities?q=NetChoice');

    assert.equal(formatEntityRelLabel('lobbied_agency', 'subject', 'United States Senate'), 'Lobbied Congress');
    assert.equal(formatEntityRelLabel('lobbied_agency', 'subject', 'Environmental Protection Agency'), 'Lobbied federal agency');

    assert.equal(lobbyingAmountOf('3 lobbying filings in 2025 reporting $1,250,000 in all'), 1_250_000);
    assert.equal(lobbyingAmountOf('Unrelated note'), -1);
  });

  it('reclassifies CISA, marks OFHEO abolished, cleans VA blurb/dot-leaders, maps DEA 21 CFR, and resolves SSVA00 (ss-0y7e)', () => {
    assert.equal(archetypeForOrgKind('federal_agency_unit', false), 'federal-agency');
    assert.equal(archetypeForOrgKind('federal_agency_registration', false), 'federal-agency');
    assert.equal(archetypeForOrgKind('sec_registrant', false), 'corporate-family');

    const fhfa: RefspecAgencyRow = {
      resource_iri: 'urn:agency:fhfa',
      fr_id: '100',
      name: 'Federal Housing Finance Agency',
      short_name: 'FHFA',
      slug: 'federal-housing-finance-agency',
      parent: '',
      regulations_gov_codes: [],
      current_successors: [],
    };
    const hud: RefspecAgencyRow = {
      resource_iri: 'urn:agency:hud',
      fr_id: '200',
      name: 'Department of Housing and Urban Development',
      short_name: 'HUD',
      slug: 'housing-and-urban-development-department',
      parent: '',
      regulations_gov_codes: [],
      current_successors: [],
    };
    const ofheo: RefspecAgencyRow = {
      resource_iri: 'urn:agency:ofheo',
      fr_id: '300',
      name: 'Office of Federal Housing Enterprise Oversight',
      short_name: 'OFHEO',
      slug: 'federal-housing-enterprise-oversight-office',
      parent: hud.resource_iri,
      regulations_gov_codes: [],
      current_successors: [fhfa.resource_iri],
    };

    assert.equal(isAbolishedAgency(ofheo), true);
    assert.equal(isAbolishedAgency(hud), false);
    assert.match(abolishedAgencyNote(ofheo, [hud, fhfa, ofheo]), /Abolished 2008 \(succeeded by FHFA\)/);
    const hierarchy = buildAgencyHierarchyTable([hud, fhfa, ofheo], hud, []);
    assert.match(hierarchy?.rows[0].cells.kind ?? '', /^Former component — Abolished 2008/);

    assert.equal(agencyPassage('veterans-affairs-department', 'Serves 25 million veterans currently alive.'), undefined);
    const cleaned = readPassage('Department programs......administered nationwide.');
    assert.equal(cleaned.paragraphs[0], 'Department programs administered nationwide.');

    assert.equal(matchesAgencyPrimaryCfr('urn:ref:cfr-part:21:1308', 'DEA', []), true);
    assert.equal(matchesAgencyPrimaryCfr('urn:ref:cfr-part:21:100', 'DEA', []), false);

    const ssva = uniqueCommitteeByName(
      [
        { system_code: 'hsva00', name: "Committee on Veterans' Affairs", chamber: 'House', is_current: true, names: [] },
        { system_code: 'ssva00', name: "Committee on Veterans' Affairs", chamber: 'Senate', is_current: true, names: [] },
      ] as unknown as Parameters<typeof uniqueCommitteeByName>[0],
      normalizeEntityMatchText("Senate Committee on Veterans' Affairs")
    );
    assert.equal(ssva?.system_code, 'ssva00');
  });

  it('scrubs witness footnotes, deduplicates archetype edges, updates NLRB witness date, guards legislator FEC ID, and links committee markup bills (ss-9nhh, c6, c2)', () => {
    assert.equal(formatEntityName('The Heritage Foundation.302'), 'The Heritage Foundation');
    assert.equal(formatEntityName('Section 230'), 'Section 230');
    assert.equal(connectionDetail('See Remarks'), null);

    const edge = {
      key: 'e1',
      relationshipType: 'testified_representing',
      subjectId: 'person:1',
      subjectLabel: 'Jane Doe',
      subjectKind: 'person',
      objectId: 'org:nlrb',
      objectLabel: 'NLRB',
      objectKind: 'organization',
      validFrom: '2026-02-11',
      validThrough: '',
      isCurrent: true,
      conflict: false,
      roleDetail: 'Witness',
    };
    const resolved = {
      key: 'person:1',
      canonicalEntityId: 'person:1',
      displayTitle: 'Jane Doe',
      resolvedOrg: undefined,
      exactCommittee: undefined,
      committeeOrg: undefined,
      person: {
        id: 'person:1',
        name: 'Chuck Schumer',
        bioguide: 'S000148',
        candidate: 'H0NY16010',
        role: 'legislator',
        isCurrent: true,
        asOf: '2026-12-01',
        terms: [{ chamber: 'Senate', state: 'NY', party: 'D', start: '1999-01-03', end: '2029-01-03' }],
        names: [],
      },
      nameCandidates: [],
      allEdges: [edge, { ...edge, key: 'e2' }],
      matchedEdges: [edge, { ...edge, key: 'e2' }],
      relationCounts: new Map([['testified_representing', { asSubject: 2, asObject: 0 }]]),
      currentCommitteeSeats: 0,
      parentOrg: undefined,
      conflictCount: 0,
      nominationTitle: null,
      resolvedGraphNode: null,
      isUnresolvedEntity: false,
    } as unknown as ResolvedEntityGraphRecord;

    const { identifiers } = buildEntityGraphLinksAndIdentifiers(
      { committees: { lookup: () => undefined } } as unknown as RecordDirectory,
      resolved
    );
    assert.equal(identifiers.some((id) => id.system === 'fec_candidate'), false);

    const [table] = buildEntityGraphRelationshipsTable(resolved);
    assert.equal(table.rows.length, 1);

    const narrative = describeEntity({
      ...resolved,
      person: undefined,
      resolvedOrg: { orgId: 'org:nlrb', canonicalName: 'NLRB', orgKind: 'federal_agency', state: '', secCik: '', fecCommitteeId: '', uei: '', ein: '', edgeCount: 2, parentOrgId: '', ldaRegistrantId: '', ldaClientId: '', agencyCode: '' },
      relationCounts: new Map([
        ['testified_representing', { asSubject: 0, asObject: 1 }],
        ['listed_affiliation_at_hearing', { asSubject: 0, asObject: 1 }],
      ]),
      allEdges: [
        { ...edge, validFrom: '2020-03-11' },
        { ...edge, key: 'e3', relationshipType: 'listed_affiliation_at_hearing', validFrom: '2026-02-11' },
      ],
    } as unknown as ResolvedEntityGraphRecord);
    assert.match(narrative, /Feb 11, 2026/);

    const activity = buildCommitteeActivity(
      {
        meetings: [
          {
            event_id: '12345',
            congress: 119,
            chamber: 'house',
            meeting_date: '2026-06-01',
            title: 'Markup of NDAA',
            meeting_type: 'Markup',
            bill_ids: ['119-hr-8800'],
            meeting_status: 'Scheduled',
          },
        ],
        totalMeetings: 1,
        firstCongress: 119,
        subcommittees: [],
        letters: [],
        totalLetters: 0,
      },
      '2026-05-01'
    );
    const row = activity.tables[0].rows[0];
    assert.equal(row.cells.bills, 'H.R. 8800');
    assert.deepEqual(row.cellDestinations?.bills, {
      kind: 'archetype',
      archetype: 'bill-diff',
      key: '119-hr-8800',
      label: 'Open H.R. 8800',
    });
  });
});
