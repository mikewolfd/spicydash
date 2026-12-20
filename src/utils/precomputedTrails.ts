import type {
  EntityArchetypeId,
  EntityTemplate,
} from '../types/navigation.ts';
import type {
  FederationGraphPayload,
  FederationRouteHop,
  PrecomputedTrail,
  PrecomputedTrailEntityRecipe,
  PrecomputedTrailMetric,
} from '../types/catalog.ts';
import type { InsightDashboard } from '../types/entities.ts';
import {
  DDK_FEDERATION_POINTER_URL,
  SPICYENTITIES_POINTER_URL,
} from '../config/catalogUrls.ts';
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
}

const DATASET_DISPLAY_LABELS: Record<string, string> = {
  'spicyentities.organization-crosswalk': 'Organization directory',
  'spicyentities.organizations': 'Organizations directory',
  'spicyentities.projected-relationships': 'Public-record relationships',
  'spicyentities.person-crosswalk': 'Public officials and people directory',
  'spicyentities.people': 'Public figure directory',
  'spicyentities.entity-identifiers': 'Official federal identifiers',
  'spicyentities.entity-redirects': 'Merged organization and person IDs',
  'spicyentities.witness-appearance-decisions': 'Witness and lobbyist matches',
  'spicygov.agency-stats': 'Agency rulemaking activity',
  'spicyregs.agency-stats': 'Regulations.gov agency stats',
  'spicygov.sam-entities': 'Federal contractor registry',
  'spicyregs.sam-entities': 'Regulatory contractor records',
  'spicygov.fec-committees': 'FEC political committees',
  'spicyregs.fec-committees': 'Regulatory committee records',
  'spicyregs.congress-bills': 'Regulatory bill references',
  'spicygov.fcc-filings': 'Federal telecom filings',
  'spicyregs.fcc-filings': 'FCC filing archive',
  'refspec.agency-registry-organizations': 'Federal agency directory',
  'refspec.agency-registry-anchors': 'Agency lineage and successors',
  'congressional-tech.organizations': 'Congressional witness organizations',
  'congressional-tech.members': 'Congressional member archive',
  'congressional-tech.bills': 'Congressional bill archive',
  'congressional-tech.committees': 'Congressional committee roster',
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
FROM read_json('${SPICYENTITIES_POINTER_URL}');`;

  if (kind === 'org') {
    return [
      {
        id: 'se-org-crosswalk',
        title: 'Organization cross-registry IDs',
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
        title: 'Standing organization relationships and source flags',
        description:
          'Lists active and historical ownership, leadership, and source-disagreement records touching an organization.',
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
        title: 'Person cross-registry identifiers',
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
        title: 'Merged and superseded person IDs (1-hop)',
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
      title: '2-hop witness-to-lobbyist traversal',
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

// Recipes describe potential joins. The selected federation determines which ones exist.
export const NAMED_CIVIC_TRAIL_SPECS: NamedCivicTrailSpec[] = [
  {
    id: 'trail-agency-to-hearing-witnesses',
    title: 'Agency identifiers and congressional witness organizations',
    question:
      'Which organizations in the federal agency registry can be matched to a witness organization by identifier?',
    plainSteps: [
      'Unified organization crosswalk',
      'Agency rulemaking activity',
      'Federal agency registry',
      'Congressional witness organizations',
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
  },
  {
    id: 'trail-agency-lineage-oversight',
    title: 'Federal agency records in the witness directory',
    question:
      'Use agency identifiers to look up organizations in the congressional witness directory. This query does not follow transfers between agencies.',
    plainSteps: [
      'Federal agency registry',
      'Agency anchors and successors',
      'Congressional witness organizations',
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
  },
  {
    id: 'trail-lawmaker-to-hearings',
    title: 'Lawmaker profiles to committee hearing archives',
    question:
      'Links recorded congressional members and committee video archives to unified cross-registry person profiles.',
    plainSteps: [
      'Congressional member archive',
      'Cross-registry person IDs',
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
  },
  {
    id: 'trail-bill-sponsors-identity',
    title: 'Bill sponsors to verified public identity records',
    question:
      'Connects archived congressional legislation and bill sponsors directly to unified federal identifier records.',
    plainSteps: [
      'Congressional bill archive',
      'Unified federal identifiers',
    ],
    fromDataset: 'congressional-tech.bills',
    toDataset: 'spicyentities.entity-identifiers',
    maxHops: 6,
    insightIds: ['insight-bill-diffs', 'insight-living-law', 'insight-topic-atlas'],
    archetypes: ['bill-diff', 'popular-act', 'usc-section'],
    templates: ['bill'],
    recipeKinds: ['person'],
  },
  {
    id: 'trail-contractors-to-parent-family',
    title: 'Federal contractors to parent corporate families',
    question:
      'Resolves SAM.gov federal contractor registrations to canonical corporate parent identities across spending and influence datasets.',
    plainSteps: [
      'Federal contractor registry',
      'Unified federal identifiers',
    ],
    fromDataset: 'spicygov.sam-entities',
    toDataset: 'spicyentities.entity-identifiers',
    maxHops: 6,
    insightIds: [
      'insight-contracting-atlas',
      'insight-corporate-footprint',
      'insight-healthcare',
      'insight-pharma-integrity',
    ],
    archetypes: ['corporate-family', 'hospital-research', 'healthcare-provider'],
    templates: ['organization'],
    recipeKinds: ['org'],
  },
  {
    id: 'trail-pacs-to-parent-orgs',
    title: 'Political committees to linked parent organizations',
    question:
      'Bridges FEC political committees and Super PACs to their connected corporate, union, or nonprofit identities.',
    plainSteps: [
      'FEC political committees',
      'Regulatory committee mirror',
      'Unified federal identifiers',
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
  },
  {
    id: 'trail-lobbyists-to-witnesses',
    title: 'Registered lobbyists to congressional hearing witnesses',
    question:
      'Traces registered federal lobbyists and former officials across identity records into audited congressional hearing witness appearances.',
    plainSteps: [
      'Public figure directory',
      'Unified federal identifiers',
      'Witness-lobbyist match audit',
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
  },
  {
    id: 'trail-agencies-to-comment-volume',
    title: 'Federal agencies to public comment and docket activity',
    question:
      'Connects agency-level rulemaking and public comment volumes to canonical cross-registry organization profiles.',
    plainSteps: [
      'Agency rulemaking activity',
      'Unified organization crosswalk',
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
  },
  {
    id: 'trail-bills-across-archives',
    title: 'Regulatory bill citations to archived congressional hearings',
    question:
      'Matches federal bills referenced in rulemaking and spending records directly to the Congressional bill and hearing archive.',
    plainSteps: [
      'Regulatory bill reference',
      'Congressional bill archive',
    ],
    fromDataset: 'spicyregs.congress-bills',
    toDataset: 'congressional-tech.bills',
    maxHops: 6,
    insightIds: ['insight-bill-diffs', 'insight-hearing-intelligence'],
    archetypes: ['bill-diff', 'hearing-video'],
    templates: ['bill'],
    recipeKinds: ['person'],
  },
  {
    id: 'trail-org-standing-conflicts',
    title: 'Organizations to governance, ownership, and source-disagreement records',
    question:
      'Connects canonical organization profiles to active board interlocks, 10% ownership ties, and relationships with source disagreements.',
    plainSteps: [
      'Canonical organizations',
      'Standing relationships and source flags',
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
  },
  {
    id: 'trail-agency-id-integrity',
    title: 'Agency identifiers audited across independent registries',
    question:
      'Verifies how Regulations.gov agency codes resolve through federated bridges into unified organization identifier records.',
    plainSteps: [
      'Regulations.gov agency stats',
      'Unified federal identifiers',
    ],
    fromDataset: 'spicyregs.agency-stats',
    toDataset: 'spicyentities.entity-identifiers',
    maxHops: 6,
    insightIds: ['insight-catalog-integrity'],
    archetypes: ['federal-agency', 'atlas-concept', 'place-district'],
    templates: ['place'],
    recipeKinds: ['org'],
  },
  {
    id: 'trail-fcc-filings-bridge',
    title: 'FCC telecom filings across regulatory archives',
    question:
      'Which FCC submission IDs occur in both archives?',
    plainSteps: [
      'Federal telecom filings',
      'FCC filing URL archive',
    ],
    fromDataset: 'spicygov.fcc-filings',
    toDataset: 'spicyregs.fcc-filings',
    maxHops: 6,
    insightIds: ['insight-telecom-dockets', 'insight-telecom-independent'],
    archetypes: ['federal-rule'],
    templates: ['rule'],
    recipeKinds: ['org'],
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
FROM read_json('${DDK_FEDERATION_POINTER_URL}');`;
}

/**
 * Resolves a single NamedCivicTrailSpec against the live FederationGraphPayload
 * and emits executable DuckDB traverse SQL,
 * a parameterized WITH RECURSIVE CTE, dynamic breadcrumbs, Python Polars, and CLI snippets.
 */
export function resolvePrecomputedTrail(
  spec: NamedCivicTrailSpec,
  federationGraph: FederationGraphPayload | null,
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
    isLiveRoute && route ? route.catalogsTouched : [];
  const hopCount = hops.length;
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
      : `import urllib.request, json\n\n# Load live DDK federation manifest for ${spec.title}\nfed = json.loads(urllib.request.urlopen("${DDK_FEDERATION_POINTER_URL}").read())\nprint("Release:", fed["release_id"])`;

  const cliCommand =
    isLiveRoute && route
      ? route.cliCommand
      : `curl -sL "${DDK_FEDERATION_POINTER_URL}" | jq '.release_id'`;

  // A route proves that join keys are available. Only executing the query can establish matches.
  const headlineMetrics: PrecomputedTrailMetric[] = isLiveRoute ? [
    { label: 'Datasets', value: String(new Set(hops.flatMap(h => [h.fromKey, h.toKey])).size) },
    { label: 'Joins', value: String(hopCount) },
    { label: 'Cross-catalog joins', value: String(hops.filter(h => h.isCrossCatalog).length) },
  ] : [];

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
    topMatches: [],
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
  computedAt = new Date().toISOString()
): PrecomputedTrail[] {
  return NAMED_CIVIC_TRAIL_SPECS.map((spec) =>
    resolvePrecomputedTrail(spec, federationGraph, computedAt)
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
    tables?: InsightDashboard['ddkTables'];
    archetype?: EntityArchetypeId;
    recordTemplate?: EntityTemplate;
    limit?: number;
  }
): PrecomputedTrail[] {
  const cap = ctx.limit ?? 2;
  const available = allTrails.filter(t => t.source !== 'baseline' && t.hops.length > 0);
  if (!available.length) return [];

  let matched: PrecomputedTrail[] = [];
  if (ctx.insightId) {
    // A dashboard can only recommend a published path that touches one of its actual sources.
    const normalize = (key: string) => (key.includes('.') ? key : 'spicygov.' + key).replaceAll('_', '-');
    const inputs = new Set(ctx.tables?.map(t => normalize(t.tableName)));
    return available.filter(t => t.insightIds.includes(ctx.insightId!) &&
      t.hops.some(h => !ctx.tables || inputs.has(normalize(h.fromKey)) || inputs.has(normalize(h.toKey)))
    ).slice(0, cap);
  }
  if (matched.length === 0 && ctx.archetype) {
    matched = available.filter((t) => t.archetypes.includes(ctx.archetype!));
  }
  if (matched.length === 0 && ctx.recordTemplate) {
    const specById = new Map(NAMED_CIVIC_TRAIL_SPECS.map((s) => [s.id, s]));
    matched = available.filter((t) =>
      specById.get(t.id)?.templates?.includes(ctx.recordTemplate!)
    );
  }
  return matched.slice(0, cap);
}

export function attachTrailsAndEnrichInsight(
  insight: InsightDashboard,
  allTrails: PrecomputedTrail[]
): InsightDashboard {
  const relevantTrails = getTrailsForContext(allTrails, {
    insightId: insight.id,
    tables: insight.ddkTables,
    limit: 2,
  });
  return relevantTrails.length ? { ...insight, precomputedTrails: relevantTrails } : insight;
}

