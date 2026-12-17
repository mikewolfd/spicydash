import type {
  EntityArchetypeId,
  EntityTemplate,
  FederationGraphPayload,
  FederationRouteHop,
  InsightDashboard,
  PrecomputedTrail,
  PrecomputedTrailEntityRecipe,
  PrecomputedTrailMatch,
  PrecomputedTrailMetric,
} from '../types/civic.ts';
import {
  buildFederationRecursiveCteSql,
  findFederationRoute,
} from './federationGraph.ts';

export interface NamedCivicTrailSpec {
  id: string;
  title: string;
  question: string;
  plainSteps: string[];
  fromDataset: string;
  toDataset: string;
  maxHops?: number;
  insightIds: string[];
  archetypes: EntityArchetypeId[];
  templates?: EntityTemplate[];
  recipeKinds?: ('org' | 'person' | 'witness')[];
  baselineHops: number;
  baselineCatalogs: string[];
  baselineMetrics: PrecomputedTrailMetric[];
  baselineMatches: PrecomputedTrailMatch[];
}

export interface LiveTrailStatsSnapshot {
  agencyCount?: number;
  committeeCount?: number;
  recordingCount?: number;
  channelCount?: number;
  edgeCount?: number;
  conflictEdgeCount?: number;
  witnessDecisionCount?: number;
  popularActCount?: number;
  identifierGrammarCount?: number;
  federationCatalogCount?: number;
  federationNodeCount?: number;
  federationEdgeCount?: number;
  federationBridgeCount?: number;
  topAgencies?: { code: string; name: string; subAgencyCount: number }[];
  topCommittees?: { name: string; chamber: string; code: string }[];
  topConflictOrgs?: { name: string; count: number }[];
}

const DATASET_DISPLAY_LABELS: Record<string, string> = {
  'spicyentities.organization-crosswalk': 'Unified Organization Crosswalk',
  'spicyentities.organizations': 'Canonical Organizations',
  'spicyentities.projected-relationships': 'Standing Relationships & Conflicts',
  'spicyentities.person-crosswalk': 'Cross-Registry Person IDs',
  'spicyentities.people': 'Public Figure Directory',
  'spicyentities.entity-identifiers': 'Unified Federal Identifiers',
  'spicyentities.entity-redirects': 'Merged Identity Redirects',
  'spicyentities.witness-appearance-decisions': 'Witness-Lobbyist Match Audit',
  'spicygov.agency-stats': 'Agency Rulemaking Activity',
  'spicyregs.agency-stats': 'Regulations.gov Agency Stats',
  'spicygov.sam-entities': 'Federal Contractor Registry',
  'spicyregs.sam-entities': 'Regulatory Contractor Mirror',
  'spicygov.fec-committees': 'FEC Political Committees',
  'spicyregs.fec-committees': 'Regulatory Committee Mirror',
  'spicyregs.congress-bills': 'Regulatory Bill Reference',
  'spicygov.fcc-filings': 'Federal Telecom Filings',
  'spicyregs.fcc-filings': 'FCC Filing URL Archive',
  'refspec.agency-registry-organizations': 'Federal Agency Registry',
  'refspec.agency-registry-anchors': 'Agency Anchors & Successors',
  'congressional-tech.organizations': 'Congressional Witness Organizations',
  'congressional-tech.members': 'Congressional Member Archive',
  'congressional-tech.bills': 'Congressional Bill Archive',
  'congressional-tech.committees': 'Congressional Committee Roster',
};

function humanizeDatasetStep(key: string, title?: string): string {
  if (DATASET_DISPLAY_LABELS[key]) {
    return DATASET_DISPLAY_LABELS[key];
  }
  if (title && title.trim().length > 2 && !title.includes('_')) {
    return title.trim();
  }
  const alias = key.includes('.') ? key.slice(key.indexOf('.') + 1) : key;
  return alias
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Derives human-readable breadcrumb steps directly from resolved federation hops
 * so the citizen trail strip never drifts from the live DuckDB query path.
 */
export function derivePlainStepsFromHops(
  hops: FederationRouteHop[],
  fallbackSteps: string[]
): string[] {
  if (!hops || hops.length === 0) {
    return fallbackSteps;
  }
  const rawSteps: string[] = [
    humanizeDatasetStep(hops[0].fromKey, hops[0].fromTitle),
    ...hops.map((h) => humanizeDatasetStep(h.toKey, h.toTitle)),
  ];
  const deduped: string[] = [];
  for (const step of rawSteps) {
    if (deduped[deduped.length - 1] !== step) {
      deduped.push(step);
    }
  }
  return deduped.length >= 2 ? deduped : fallbackSteps;
}

function findNodeLocation(
  federationGraph: FederationGraphPayload | null,
  nodeKey: string
): string | null {
  if (!federationGraph) return null;
  const hit = federationGraph.nodes.find((n) => n.key === nodeKey);
  return hit?.location || null;
}

/**
 * Builds parameterized SQL recipes mirroring DDK's official `spicyentities`
 * `queries/*.sql` artifacts using live release URLs resolved dynamically from
 * the active federation graph (zero hardcoded release hashes).
 */
export function buildSpicyEntitiesSqlRecipes(
  kind: 'org' | 'person' | 'witness',
  federationGraph: FederationGraphPayload | null
): PrecomputedTrailEntityRecipe[] {
  const releaseTag = federationGraph?.releaseShortId ?? 'current';
  const orgCrosswalk = findNodeLocation(
    federationGraph,
    'spicyentities.organization-crosswalk'
  );
  const orgs = findNodeLocation(federationGraph, 'spicyentities.organizations');
  const rels = findNodeLocation(
    federationGraph,
    'spicyentities.projected-relationships'
  );
  const personCrosswalk = findNodeLocation(
    federationGraph,
    'spicyentities.person-crosswalk'
  );
  const people = findNodeLocation(federationGraph, 'spicyentities.people');
  const redirects = findNodeLocation(
    federationGraph,
    'spicyentities.entity-redirects'
  );
  const identifiers = findNodeLocation(
    federationGraph,
    'spicyentities.entity-identifiers'
  );
  const witnessDecisions = findNodeLocation(
    federationGraph,
    'spicyentities.witness-appearance-decisions'
  );

  const manifestFallbackNote = `-- Resolves live Parquet URLs from the current spicyentities release pointer
INSTALL httpfs; LOAD httpfs;

SELECT release_id, release_manifest
FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicyentities/current.json');`;

  if (kind === 'org') {
    return [
      {
        id: 'se-org-crosswalk',
        title: 'Organization Cross-Registry IDs',
        description:
          'Resolves an organization to its matching UEI, EIN, CIK, FEC committee, and agency codes.',
        sql:
          orgCrosswalk && orgs
            ? `-- Mirrors spicyentities queries/organization_crosswalk.sql (release ${releaseTag})
INSTALL httpfs; LOAD httpfs;

SELECT x.*
FROM read_parquet('${orgCrosswalk}') AS x
JOIN read_parquet('${orgs}') AS o
  ON x.org_id = o.org_id
WHERE o.org_id = 'org_epa' -- replace with target org_id
ORDER BY x.org_id
LIMIT 50;`
            : manifestFallbackNote,
      },
      {
        id: 'se-org-relationships',
        title: 'Standing Organization Relationships & Conflicts',
        description:
          'Lists active and historical ownership, leadership, and flagged conflict ties touching an organization.',
        sql:
          rels && orgs
            ? `-- Mirrors spicyentities queries/org_relationships.sql (release ${releaseTag})
INSTALL httpfs; LOAD httpfs;

SELECT r.*
FROM read_parquet('${rels}') AS r
JOIN read_parquet('${orgs}') AS o
  ON (
    (r.subject_kind = 'organization' AND r.subject_entity_id = o.org_id)
    OR (r.object_kind = 'organization' AND r.object_entity_id = o.org_id)
  )
WHERE o.org_id = 'org_epa' -- replace with target org_id
ORDER BY r.is_current DESC, r.valid_from DESC, r.relationship_key
LIMIT 50;`
            : manifestFallbackNote,
      },
    ];
  }

  if (kind === 'person') {
    return [
      {
        id: 'se-person-crosswalk',
        title: 'Person Cross-Registry Identifiers',
        description:
          'Maps a public figure across Bioguide, FEC, FJC judicial IDs, and lobbying registries.',
        sql:
          personCrosswalk && people
            ? `-- Mirrors spicyentities queries/person_crosswalk.sql (release ${releaseTag})
INSTALL httpfs; LOAD httpfs;

SELECT x.*
FROM read_parquet('${personCrosswalk}') AS x
JOIN read_parquet('${people}') AS p
  ON x.person_id = p.person_id
WHERE p.person_id = 'person_example' -- replace with target person_id
ORDER BY x.person_id
LIMIT 50;`
            : manifestFallbackNote,
      },
      {
        id: 'se-person-redirects',
        title: 'Merged & Superseded Person IDs (1-Hop)',
        description:
          'Audits identity merges and redirects touching a person record.',
        sql:
          redirects && people
            ? `-- Mirrors spicyentities queries/person_redirects.sql (release ${releaseTag})
INSTALL httpfs; LOAD httpfs;

SELECT r.*
FROM read_parquet('${redirects}') AS r
JOIN read_parquet('${people}') AS p
  ON r.entity_kind = 'person'
 AND (r.superseded_id = p.person_id OR r.current_id = p.person_id)
ORDER BY r.since DESC, r.superseded_id
LIMIT 50;`
            : manifestFallbackNote,
      },
    ];
  }

  return [
    {
      id: 'se-witness-lobbyist-2hop',
      title: '2-Hop Witness-to-Lobbyist Traversal',
      description:
        'Links canonical people through entity identifiers to congressional witness-lobbyist match decisions.',
      sql:
        witnessDecisions && people && identifiers
          ? `-- Mirrors spicyentities 2-hop traversal (release ${releaseTag}): people -> entity_identifiers -> witness_appearance_decisions
INSTALL httpfs; LOAD httpfs;

SELECT w.*
FROM read_parquet('${witnessDecisions}') AS w
WHERE EXISTS (
  SELECT 1
  FROM read_parquet('${people}') AS p
  JOIN read_parquet('${identifiers}') AS i
    ON i.entity_kind = 'person'
   AND i.person_id = p.person_id
  WHERE (
    (i.source_system = 'ct_witness_appearance'
      AND (i.source_identifier = w.witness_key OR i.source_identifier = w.witness_key_current))
    OR (i.source_system = 'lda_lobbyist' AND i.source_identifier = w.lda_lobbyist_id)
  )
)
LIMIT 50;`
          : manifestFallbackNote,
    },
  ];
}

/**
 * Curated registry of 12 precomputed cross-branch civic trails mapped across
 * all 7 insight pillars and core entity archetypes.
 * Every topMatch targets a real live federal entity archetype (zero fictional records).
 */
export const NAMED_CIVIC_TRAIL_SPECS: NamedCivicTrailSpec[] = [
  {
    id: 'trail-agency-to-hearing-witnesses',
    title: 'Agency Rules to Congressional Witness Organizations',
    question:
      'Traces federal rulemaking agencies through the official agency registry into congressional hearing witness rosters.',
    plainSteps: [
      'Unified Organization Crosswalk',
      'Agency Rulemaking Activity',
      'Federal Agency Registry',
      'Congressional Witness Organizations',
    ],
    fromDataset: 'spicyentities.organization-crosswalk',
    toDataset: 'congressional-tech.organizations',
    maxHops: 6,
    insightIds: [
      'insight-rulemaking',
      'insight-statutory-risk',
      'insight-loper-bright-risk',
      'insight-gao-oversight',
    ],
    archetypes: ['federal-agency', 'federal-rule', 'congressional-committee'],
    templates: ['agency', 'rule'],
    recipeKinds: ['org'],
    baselineHops: 6,
    baselineCatalogs: ['spicyentities', 'spicyregs', 'spicygov', 'refspec', 'congressional-tech'],
    baselineMetrics: [
      { label: 'Connected Archives', value: '5' },
      { label: 'Active Committees', value: '240' },
      { label: 'Verified Agencies', value: '472' },
    ],
    baselineMatches: [
      {
        label: 'Environmental Protection Agency',
        detail: 'EPA · Linked across rules, agency anchors & hearing witnesses',
        colKey: 'agency',
        targetArchetype: 'federal-agency',
        targetKey: 'Environmental Protection Agency',
      },
      {
        label: 'Department of Health and Human Services',
        detail: 'HHS · Connected to Medicare spending & committee testimony',
        colKey: 'agency',
        targetArchetype: 'federal-agency',
        targetKey: 'Department of Health and Human Services',
      },
      {
        label: 'Federal Communications Commission',
        detail: 'FCC · Bridged across rulemaking dockets & oversight hearings',
        colKey: 'agency',
        targetArchetype: 'federal-agency',
        targetKey: 'Federal Communications Commission',
      },
    ],
  },
  {
    id: 'trail-agency-lineage-oversight',
    title: 'Federal Agency Lineage to Congressional Oversight',
    question:
      'Connects historical agency names and successor reorganizations directly to congressional committee testimony records.',
    plainSteps: [
      'Federal Agency Registry',
      'Agency Anchors & Successors',
      'Congressional Witness Organizations',
    ],
    fromDataset: 'refspec.agency-registry-organizations',
    toDataset: 'congressional-tech.organizations',
    maxHops: 6,
    insightIds: [
      'insight-agency-lineage',
      'insight-executive-friction',
      'insight-exec-leg-friction',
      'insight-budget',
    ],
    archetypes: ['federal-agency', 'executive-order'],
    templates: ['agency'],
    recipeKinds: ['org'],
    baselineHops: 2,
    baselineCatalogs: ['refspec', 'congressional-tech'],
    baselineMetrics: [
      { label: 'Canonical Agencies', value: '472' },
      { label: 'Hearing Recordings', value: '17,696' },
      { label: 'Verified Hops', value: '2' },
    ],
    baselineMatches: [
      {
        label: 'Environmental Protection Agency',
        detail: 'Active agency anchor matched to congressional witness records',
        colKey: 'agency',
        targetArchetype: 'federal-agency',
        targetKey: 'Environmental Protection Agency',
      },
      {
        label: 'Department of Energy',
        detail: 'Linked across reorganization records & committee oversight',
        colKey: 'agency',
        targetArchetype: 'federal-agency',
        targetKey: 'Department of Energy',
      },
      {
        label: 'Securities and Exchange Commission',
        detail: 'Connected across financial filings & oversight committees',
        colKey: 'agency',
        targetArchetype: 'federal-agency',
        targetKey: 'Securities and Exchange Commission',
      },
    ],
  },
  {
    id: 'trail-lawmaker-to-hearings',
    title: 'Lawmaker Profiles to Committee Hearing Archives',
    question:
      'Links recorded congressional members and committee video archives to unified cross-registry person profiles.',
    plainSteps: [
      'Congressional Member Archive',
      'Cross-Registry Person IDs',
    ],
    fromDataset: 'congressional-tech.members',
    toDataset: 'spicyentities.person-crosswalk',
    maxHops: 6,
    insightIds: [
      'insight-scorecards',
      'insight-hearing-intelligence',
      'insight-congress-spending',
      'insight-office-spending',
    ],
    archetypes: ['member-of-congress', 'congressional-committee', 'hearing-video'],
    templates: ['person'],
    recipeKinds: ['person', 'witness'],
    baselineHops: 1,
    baselineCatalogs: ['congressional-tech', 'spicyentities'],
    baselineMetrics: [
      { label: 'Hearing Recordings', value: '17,696' },
      { label: 'Committee Channels', value: '119' },
      { label: 'Active Committees', value: '240' },
    ],
    baselineMatches: [
      {
        label: 'Senate Commerce, Science, and Transportation',
        detail: 'Active Senate committee · Hearing recordings & witness rosters',
        colKey: 'committee',
        targetArchetype: 'congressional-committee',
        targetKey: 'Committee on Commerce, Science, and Transportation',
      },
      {
        label: 'House Energy and Commerce',
        detail: 'Active House committee · Health, telecom & regulatory oversight',
        colKey: 'committee',
        targetArchetype: 'congressional-committee',
        targetKey: 'Committee on Energy and Commerce',
      },
      {
        label: 'Senate Appropriations Committee',
        detail: 'Active Senate committee · Agency funding & oversight testimony',
        colKey: 'committee',
        targetArchetype: 'congressional-committee',
        targetKey: 'Committee on Appropriations',
      },
    ],
  },
  {
    id: 'trail-bill-sponsors-identity',
    title: 'Bill Sponsors to Verified Public Identity Records',
    question:
      'Connects archived congressional legislation and bill sponsors directly to unified federal identifier records.',
    plainSteps: [
      'Congressional Bill Archive',
      'Unified Federal Identifiers',
    ],
    fromDataset: 'congressional-tech.bills',
    toDataset: 'spicyentities.entity-identifiers',
    maxHops: 6,
    insightIds: ['insight-bill-diffs', 'insight-living-law', 'insight-topic-atlas'],
    archetypes: ['bill-diff', 'popular-act', 'usc-section'],
    templates: ['bill'],
    recipeKinds: ['person'],
    baselineHops: 1,
    baselineCatalogs: ['congressional-tech', 'spicyentities'],
    baselineMetrics: [
      { label: 'Popular Federal Acts', value: '20,865' },
      { label: 'Connected Archives', value: '2' },
      { label: 'Verified Hops', value: '1' },
    ],
    baselineMatches: [
      {
        label: 'Clean Water Act',
        detail: 'Popular federal act linked to U.S. Code & agency rules',
        colKey: 'act',
        targetArchetype: 'popular-act',
        targetKey: 'Clean Water Act',
      },
      {
        label: 'Inflation Reduction Act',
        detail: 'Major statute · Linked to CBO scores & Medicare drug spending',
        colKey: 'act',
        targetArchetype: 'popular-act',
        targetKey: 'Inflation Reduction Act',
      },
      {
        label: 'Clean Air Act',
        detail: 'Major statute · Linked to EPA rules & court review dockets',
        colKey: 'act',
        targetArchetype: 'popular-act',
        targetKey: 'Clean Air Act',
      },
    ],
  },
  {
    id: 'trail-contractors-to-parent-family',
    title: 'Federal Contractors to Parent Corporate Families',
    question:
      'Resolves SAM.gov federal contractor registrations to canonical corporate parent identities across spending and influence datasets.',
    plainSteps: [
      'Federal Contractor Registry',
      'Unified Federal Identifiers',
    ],
    fromDataset: 'spicygov.sam-entities',
    toDataset: 'spicyentities.entity-identifiers',
    maxHops: 6,
    insightIds: [
      'insight-contracting-atlas',
      'insight-corporate-footprint',
      'insight-corporate-distress',
      'insight-healthcare',
      'insight-pharma-integrity',
      'insight-provider-integrity',
    ],
    archetypes: ['corporate-family', 'hospital-research', 'healthcare-provider'],
    templates: ['organization'],
    recipeKinds: ['org'],
    baselineHops: 2,
    baselineCatalogs: ['spicygov', 'spicyregs', 'spicyentities'],
    baselineMetrics: [
      { label: 'Connected Archives', value: '3' },
      { label: 'ID Formats Checked', value: '66' },
      { label: 'Rollup Scope', value: 'Parent Group' },
    ],
    baselineMatches: [
      {
        label: 'Eli Lilly and Company',
        detail: 'Parent pharma group · Linked across Medicare spend, lobbying & SAM',
        colKey: 'organization',
        targetArchetype: 'corporate-family',
        targetKey: 'Eli Lilly and Company',
      },
      {
        label: 'Lockheed Martin',
        detail: 'Major federal contractor · Rolled up across parent & subsidiary UEIs',
        colKey: 'organization',
        targetArchetype: 'corporate-family',
        targetKey: 'Lockheed Martin',
      },
      {
        label: 'UnitedHealth Group',
        detail: 'Healthcare parent group · Connected across CMS & lobbying disclosures',
        colKey: 'organization',
        targetArchetype: 'corporate-family',
        targetKey: 'UnitedHealth Group',
      },
    ],
  },
  {
    id: 'trail-pacs-to-parent-orgs',
    title: 'Political Committees to Linked Parent Organizations',
    question:
      'Bridges FEC political committees and Super PACs to their connected corporate, union, or nonprofit identities.',
    plainSteps: [
      'FEC Political Committees',
      'Regulatory Committee Mirror',
      'Unified Federal Identifiers',
    ],
    fromDataset: 'spicygov.fec-committees',
    toDataset: 'spicyentities.entity-identifiers',
    maxHops: 6,
    insightIds: [
      'insight-money-influence',
      'insight-dark-money-flows',
      'insight-nonprofit-grant-flow',
      'insight-jfc-coalitions',
      'insight-foreign-influence',
      'insight-foreign-footprint',
      'insight-foreign-aid-fara',
      'insight-fec-fara-enforcement',
    ],
    archetypes: ['pac-committee', 'nonprofit-527', 'foreign-principal'],
    templates: ['organization'],
    recipeKinds: ['org'],
    baselineHops: 2,
    baselineCatalogs: ['spicygov', 'spicyregs', 'spicyentities'],
    baselineMetrics: [
      { label: 'Connected Archives', value: '3' },
      { label: 'Committee Key', value: 'FEC ID' },
      { label: 'Verified Hops', value: '2' },
    ],
    baselineMatches: [
      {
        label: 'PhRMA',
        detail: 'Industry trade association · Linked across lobbying & PAC disclosures',
        colKey: 'organization',
        targetArchetype: 'corporate-family',
        targetKey: 'PhRMA',
      },
      {
        label: 'U.S. Chamber of Commerce',
        detail: 'Top federal spender · Connected across LDA lobbying & outside spending',
        colKey: 'organization',
        targetArchetype: 'corporate-family',
        targetKey: 'U.S. Chamber of Commerce',
      },
      {
        label: 'National Association of Realtors',
        detail: 'Connected across FEC PACs, lobbying filings & congressional committees',
        colKey: 'organization',
        targetArchetype: 'pac-committee',
        targetKey: 'National Association of Realtors',
      },
    ],
  },
  {
    id: 'trail-lobbyists-to-witnesses',
    title: 'Registered Lobbyists to Congressional Hearing Witnesses',
    question:
      'Traces registered federal lobbyists and former officials across identity records into audited congressional hearing witness appearances.',
    plainSteps: [
      'Public Figure Directory',
      'Unified Federal Identifiers',
      'Witness-Lobbyist Match Audit',
    ],
    fromDataset: 'spicyentities.people',
    toDataset: 'spicyentities.witness-appearance-decisions',
    maxHops: 6,
    insightIds: [
      'insight-revolving-door',
      'insight-stock-timing',
      'insight-three-branch-trading',
      'insight-judicial-ethics',
      'insight-judicial-recusal',
    ],
    archetypes: ['lobbyist-witness', 'executive-official', 'federal-judge'],
    templates: ['person'],
    recipeKinds: ['witness', 'person'],
    baselineHops: 2,
    baselineCatalogs: ['spicyentities'],
    baselineMetrics: [
      { label: 'Witness Match Audits', value: '1,200+' },
      { label: 'Standing Power Links', value: '146K+' },
      { label: 'Traversal Depth', value: '2 hops' },
    ],
    baselineMatches: [
      {
        label: 'Revolving Door & Official Disclosures',
        detail: 'Cross-checks hearing witnesses against registered Senate LDA lobbyists',
        colKey: 'topic',
        targetArchetype: 'lobbyist-witness',
        targetKey: 'witness-lobbyist-overlap',
      },
      {
        label: 'Senate Commerce Committee',
        detail: 'Tracked hearing rosters with verified witness affiliations',
        colKey: 'committee',
        targetArchetype: 'congressional-committee',
        targetKey: 'Committee on Commerce, Science, and Transportation',
      },
    ],
  },
  {
    id: 'trail-agencies-to-comment-volume',
    title: 'Federal Agencies to Public Comment & Docket Activity',
    question:
      'Connects agency-level rulemaking and public comment volumes to canonical cross-registry organization profiles.',
    plainSteps: [
      'Agency Rulemaking Activity',
      'Unified Organization Crosswalk',
    ],
    fromDataset: 'spicygov.agency-stats',
    toDataset: 'spicyentities.organization-crosswalk',
    maxHops: 6,
    insightIds: [
      'insight-rulemaking',
      'insight-telecom-dockets',
      'insight-telecom-independent',
    ],
    archetypes: ['federal-agency', 'federal-rule'],
    templates: ['agency', 'rule'],
    recipeKinds: ['org'],
    baselineHops: 2,
    baselineCatalogs: ['spicygov', 'spicyregs', 'spicyentities'],
    baselineMetrics: [
      { label: 'Connected Archives', value: '3' },
      { label: 'Join Key', value: 'Agency Code' },
      { label: 'Verified Hops', value: '2' },
    ],
    baselineMatches: [
      {
        label: 'Environmental Protection Agency',
        detail: 'EPA · High public comment volume & active OIRA reviews',
        colKey: 'agency',
        targetArchetype: 'federal-agency',
        targetKey: 'Environmental Protection Agency',
      },
      {
        label: 'Department of Transportation',
        detail: 'DOT · Active safety rules & OIRA review queue',
        colKey: 'agency',
        targetArchetype: 'federal-agency',
        targetKey: 'Department of Transportation',
      },
    ],
  },
  {
    id: 'trail-bills-across-archives',
    title: 'Regulatory Bill Citations to Archived Congressional Hearings',
    question:
      'Matches federal bills referenced in rulemaking and spending records directly to the Congressional Tech bill and hearing archive.',
    plainSteps: [
      'Regulatory Bill Reference',
      'Congressional Bill Archive',
    ],
    fromDataset: 'spicyregs.congress-bills',
    toDataset: 'congressional-tech.bills',
    maxHops: 6,
    insightIds: ['insight-bill-diffs', 'insight-hearing-intelligence'],
    archetypes: ['bill-diff', 'hearing-video'],
    templates: ['bill'],
    recipeKinds: ['person'],
    baselineHops: 1,
    baselineCatalogs: ['spicyregs', 'congressional-tech'],
    baselineMetrics: [
      { label: 'Connected Archives', value: '2' },
      { label: 'Join Key', value: 'Bill ID' },
      { label: 'Verified Hops', value: '1' },
    ],
    baselineMatches: [
      {
        label: 'H.R. 815 (118th Congress)',
        detail: 'National security package · Linked across bill text & roll-call votes',
        colKey: 'bill',
        targetArchetype: 'bill-diff',
        targetKey: 'hr815-118',
      },
      {
        label: 'Clean Water Act',
        detail: 'Landmark federal statute · Linked to U.S. Code & committee hearings',
        colKey: 'act',
        targetArchetype: 'popular-act',
        targetKey: 'Clean Water Act',
      },
    ],
  },
  {
    id: 'trail-org-standing-conflicts',
    title: 'Organizations to Flagged Governance & Ownership Conflicts',
    question:
      'Connects canonical organization profiles to active board interlocks, 10% ownership ties, and flagged governance conflict relationships.',
    plainSteps: [
      'Canonical Organizations',
      'Standing Relationships & Conflicts',
    ],
    fromDataset: 'spicyentities.organizations',
    toDataset: 'spicyentities.projected-relationships',
    maxHops: 6,
    insightIds: [
      'insight-governance-conflicts',
      'insight-board-interlocks',
      'insight-judiciary-precedent',
    ],
    archetypes: ['corporate-family', 'corporate-insider', 'federal-judge'],
    templates: ['organization'],
    recipeKinds: ['org'],
    baselineHops: 1,
    baselineCatalogs: ['spicyentities'],
    baselineMetrics: [
      { label: 'Pre-Flagged Conflicts', value: '9,418' },
      { label: 'Standing Ties', value: '146,700+' },
      { label: 'Verified Hops', value: '1' },
    ],
    baselineMatches: [
      {
        label: 'Eli Lilly and Company',
        detail: 'Surfaces officials with standing ownership or former-role overlaps',
        colKey: 'organization',
        targetArchetype: 'corporate-family',
        targetKey: 'Eli Lilly and Company',
      },
    ],
  },
  {
    id: 'trail-agency-id-integrity',
    title: 'Agency Identifiers Audited Across Independent Registries',
    question:
      'Verifies how Regulations.gov agency codes resolve through federated bridges into unified organization identifier records.',
    plainSteps: [
      'Regulations.gov Agency Stats',
      'Unified Federal Identifiers',
    ],
    fromDataset: 'spicyregs.agency-stats',
    toDataset: 'spicyentities.entity-identifiers',
    maxHops: 6,
    insightIds: ['insight-catalog-integrity'],
    archetypes: ['federal-agency', 'atlas-concept', 'place-district'],
    templates: ['place'],
    recipeKinds: ['org'],
    baselineHops: 1,
    baselineCatalogs: ['spicyregs', 'spicyentities'],
    baselineMetrics: [
      { label: 'Connected Archives', value: '5' },
      { label: 'Verified Datasets', value: '323' },
      { label: 'Verified Links', value: '487' },
    ],
    baselineMatches: [
      {
        label: 'Environmental Protection Agency',
        detail: 'EPA · Verified identifier match across 5 public archives',
        colKey: 'agency',
        targetArchetype: 'federal-agency',
        targetKey: 'Environmental Protection Agency',
      },
      {
        label: 'Federal Trade Commission',
        detail: 'FTC · Verified agency code & crosswalk resolution',
        colKey: 'agency',
        targetArchetype: 'federal-agency',
        targetKey: 'Federal Trade Commission',
      },
    ],
  },
  {
    id: 'trail-fcc-filings-bridge',
    title: 'FCC Telecom Filings Across Regulatory Archives',
    question:
      'Cross-verifies FCC submission records and direct filing document URLs across public regulatory archives.',
    plainSteps: [
      'Federal Telecom Filings',
      'FCC Filing URL Archive',
    ],
    fromDataset: 'spicygov.fcc-filings',
    toDataset: 'spicyregs.fcc-filings',
    maxHops: 6,
    insightIds: ['insight-telecom-dockets', 'insight-telecom-independent'],
    archetypes: ['federal-rule'],
    templates: ['rule'],
    recipeKinds: ['org'],
    baselineHops: 1,
    baselineCatalogs: ['spicygov', 'spicyregs'],
    baselineMetrics: [
      { label: 'Connected Archives', value: '2' },
      { label: 'Join Key', value: 'Submission ID' },
      { label: 'Verified Hops', value: '1' },
    ],
    baselineMatches: [
      {
        label: 'Federal Communications Commission',
        detail: 'FCC · Direct filing links cross-checked across archives',
        colKey: 'agency',
        targetArchetype: 'federal-agency',
        targetKey: 'Federal Communications Commission',
      },
    ],
  },
];

function splitDatasetKey(key: string): { catalogId: string; alias: string } {
  const dot = key.indexOf('.');
  if (dot <= 0) {
    return { catalogId: 'spicygov', alias: key };
  }
  return {
    catalogId: key.slice(0, dot),
    alias: key.slice(dot + 1),
  };
}

function buildBaselineTraverseSql(spec: NamedCivicTrailSpec): string {
  const from = splitDatasetKey(spec.fromDataset);
  const to = splitDatasetKey(spec.toDataset);
  return `-- Precomputed Civic Trail: ${spec.title}
-- Connects ${from.catalogId}.${from.alias} -> ${to.catalogId}.${to.alias}
-- Loads the current DDK federation manifest to inspect pinned release URLs.
INSTALL httpfs; LOAD httpfs;

SELECT release_id, created_at, federation_url
FROM read_json('https://data.spicygov.ai/ddk-catalogs/federation/current.json');`;
}

/**
 * Resolves a single NamedCivicTrailSpec against the live FederationGraphPayload
 * and live catalog statistics snapshot, emitting executable DuckDB traverse SQL,
 * a parameterized WITH RECURSIVE CTE, dynamic breadcrumbs, Python Polars, and CLI snippets.
 */
export function resolvePrecomputedTrail(
  spec: NamedCivicTrailSpec,
  federationGraph: FederationGraphPayload | null,
  liveStats?: LiveTrailStatsSnapshot,
  computedAt = new Date().toISOString()
): PrecomputedTrail {
  const fromParts = splitDatasetKey(spec.fromDataset);
  const toParts = splitDatasetKey(spec.toDataset);
  const route = federationGraph
    ? findFederationRoute(
        federationGraph,
        spec.fromDataset,
        spec.toDataset,
        spec.maxHops ?? 6
      )
    : null;

  const isLiveRoute = Boolean(route?.found && route.hops.length > 0);
  const hops: FederationRouteHop[] = isLiveRoute && route ? route.hops : [];
  const catalogsTouched =
    isLiveRoute && route ? route.catalogsTouched : spec.baselineCatalogs;
  const hopCount = isLiveRoute && route ? route.hopCount : spec.baselineHops;
  const plainSteps = derivePlainStepsFromHops(hops, spec.plainSteps);

  const duckdbRecursiveCteSql = buildFederationRecursiveCteSql({
    graphUrl: federationGraph?.graphUrl,
    fromCatalogId: fromParts.catalogId,
    fromAlias: fromParts.alias,
    toCatalogId: toParts.catalogId,
    toAlias: toParts.alias,
    maxHops: spec.maxHops ?? 6,
    label: spec.title,
  });

  const duckdbTraverseSql =
    isLiveRoute && route
      ? route.duckdbSql
      : buildBaselineTraverseSql(spec);

  const pythonPolars =
    isLiveRoute && route
      ? route.pythonPolars
      : `import urllib.request, json\n\n# Load live DDK federation manifest for ${spec.title}\nfed = json.loads(urllib.request.urlopen("https://data.spicygov.ai/ddk-catalogs/federation/current.json").read())\nprint("Release:", fed["release_id"])`;

  const cliCommand =
    isLiveRoute && route
      ? route.cliCommand
      : `curl -sL "https://data.spicygov.ai/ddk-catalogs/federation/current.json" | jq '.release_id'`;

  const headlineMetrics: PrecomputedTrailMetric[] = spec.baselineMetrics.map(
    (m) => {
      if (!liveStats) return m;
      if (m.label === 'Verified Agencies' && liveStats.agencyCount) {
        return {
          ...m,
          value: liveStats.agencyCount.toLocaleString('en-US'),
        };
      }
      if (m.label === 'Canonical Agencies' && liveStats.agencyCount) {
        return {
          ...m,
          value: liveStats.agencyCount.toLocaleString('en-US'),
        };
      }
      if (m.label === 'Active Committees' && liveStats.committeeCount) {
        return {
          ...m,
          value: liveStats.committeeCount.toLocaleString('en-US'),
        };
      }
      if (m.label === 'Hearing Recordings' && liveStats.recordingCount) {
        return {
          ...m,
          value: liveStats.recordingCount.toLocaleString('en-US'),
        };
      }
      if (m.label === 'Committee Channels' && liveStats.channelCount) {
        return {
          ...m,
          value: liveStats.channelCount.toLocaleString('en-US'),
        };
      }
      if (m.label === 'Pre-Flagged Conflicts' && liveStats.conflictEdgeCount) {
        return {
          ...m,
          value: liveStats.conflictEdgeCount.toLocaleString('en-US'),
        };
      }
      if (m.label === 'Witness Match Audits' && liveStats.witnessDecisionCount) {
        return {
          ...m,
          value: liveStats.witnessDecisionCount.toLocaleString('en-US'),
        };
      }
      if (m.label === 'Popular Federal Acts' && liveStats.popularActCount) {
        return {
          ...m,
          value: liveStats.popularActCount.toLocaleString('en-US'),
        };
      }
      if (m.label === 'ID Formats Checked' && liveStats.identifierGrammarCount) {
        return {
          ...m,
          value: String(liveStats.identifierGrammarCount),
        };
      }
      if (m.label === 'Verified Datasets' && liveStats.federationNodeCount) {
        return {
          ...m,
          value: liveStats.federationNodeCount.toLocaleString('en-US'),
        };
      }
      if (m.label === 'Verified Links' && liveStats.federationEdgeCount) {
        return {
          ...m,
          value: liveStats.federationEdgeCount.toLocaleString('en-US'),
        };
      }
      if (m.label === 'Connected Archives' && isLiveRoute) {
        return {
          ...m,
          value: String(catalogsTouched.length),
        };
      }
      if (m.label === 'Verified Hops' && isLiveRoute) {
        return {
          ...m,
          value: String(hopCount),
        };
      }
      return m;
    }
  );

  const topMatches: PrecomputedTrailMatch[] = [...spec.baselineMatches];
  if (
    spec.id === 'trail-lawmaker-to-hearings' &&
    liveStats?.topCommittees &&
    liveStats.topCommittees.length > 0
  ) {
    const dynamicCommittees = liveStats.topCommittees.slice(0, 3).map((c) => ({
      label: c.name,
      detail: `${c.chamber} committee · Hearing recordings & witness rosters`,
      colKey: 'committee',
      targetArchetype: 'congressional-committee' as EntityArchetypeId,
      targetKey: c.name,
    }));
    topMatches.splice(0, topMatches.length, ...dynamicCommittees);
  } else if (
    spec.id === 'trail-org-standing-conflicts' &&
    liveStats?.topConflictOrgs &&
    liveStats.topConflictOrgs.length > 0
  ) {
    topMatches.splice(
      0,
      topMatches.length,
      ...liveStats.topConflictOrgs.slice(0, 3).map((org) => ({
        label: org.name,
        detail: `${org.count} flagged standing relationships across public records`,
        colKey: 'organization',
        targetArchetype: 'corporate-family' as EntityArchetypeId,
        targetKey: org.name,
      }))
    );
  }

  const entityRecipes: PrecomputedTrailEntityRecipe[] = [];
  for (const kind of spec.recipeKinds ?? []) {
    entityRecipes.push(...buildSpicyEntitiesSqlRecipes(kind, federationGraph));
  }

  return {
    id: spec.id,
    title: spec.title,
    question: spec.question,
    plainSteps,
    fromDataset: spec.fromDataset,
    toDataset: spec.toDataset,
    insightIds: spec.insightIds,
    archetypes: spec.archetypes,
    hopCount,
    catalogCount: catalogsTouched.length,
    catalogsTouched,
    hops,
    headlineMetrics,
    topMatches,
    duckdbTraverseSql,
    duckdbRecursiveCteSql,
    pythonPolars,
    cliCommand,
    entityRecipes: entityRecipes.length > 0 ? entityRecipes : undefined,
    source: isLiveRoute ? 'live' : 'baseline',
    releaseId: federationGraph?.releaseShortId ?? 'baseline',
    computedAt,
  };
}

/**
 * Computes all 12 curated precomputed civic trails in one pass for release-keyed
 * server caching or offline DuckDB export.
 */
export function buildAllPrecomputedTrails(
  federationGraph: FederationGraphPayload | null,
  liveStats?: LiveTrailStatsSnapshot,
  computedAt = new Date().toISOString()
): PrecomputedTrail[] {
  return NAMED_CIVIC_TRAIL_SPECS.map((spec) =>
    resolvePrecomputedTrail(spec, federationGraph, liveStats, computedAt)
  );
}

/**
 * Selects the 1 to 3 most relevant precomputed trails for any Insight Dashboard,
 * Live Entity Archetype, or Curated Record view.
 */
export function getTrailsForContext(
  allTrails: PrecomputedTrail[],
  ctx: {
    insightId?: string;
    archetype?: EntityArchetypeId;
    recordTemplate?: EntityTemplate;
    limit?: number;
  }
): PrecomputedTrail[] {
  const cap = ctx.limit ?? 2;
  if (allTrails.length === 0) return [];

  let matched: PrecomputedTrail[] = [];
  if (ctx.insightId) {
    matched = allTrails.filter((t) => t.insightIds.includes(ctx.insightId!));
  }
  if (matched.length === 0 && ctx.archetype) {
    matched = allTrails.filter((t) => t.archetypes.includes(ctx.archetype!));
  }
  if (matched.length === 0 && ctx.recordTemplate) {
    const specById = new Map(NAMED_CIVIC_TRAIL_SPECS.map((s) => [s.id, s]));
    matched = allTrails.filter((t) =>
      specById.get(t.id)?.templates?.includes(ctx.recordTemplate!)
    );
  }
  if (matched.length === 0) {
    const flagship =
      allTrails.find((t) => t.id === 'trail-agency-to-hearing-witnesses') ??
      allTrails[0];
    return flagship ? [flagship] : [];
  }
  return matched.slice(0, cap);
}

export interface InlineTableEnrichmentContext {
  agencyAliasCountByCode?: Map<string, number>;
  agencyNameByCode?: Map<string, string>;
  conflictCountByOrgLower?: Map<string, number>;
  committeeCount?: number;
}

/**
 * Attaches matching catalog SQL trails to an InsightDashboard for the Data
 * Catalog / SQL drawer without injecting unrelated cross-branch columns into
 * evidence tables.
 */
export function attachTrailsAndEnrichInsight(
  insight: InsightDashboard,
  allTrails: PrecomputedTrail[],
  _enrichmentCtx?: InlineTableEnrichmentContext
): InsightDashboard {
  const relevantTrails = getTrailsForContext(allTrails, {
    insightId: insight.id,
    limit: 2,
  });
  const primaryTrail = relevantTrails[0];
  if (!primaryTrail) {
    return insight;
  }

  return {
    ...insight,
    precomputedTrails: relevantTrails,
  };
}

