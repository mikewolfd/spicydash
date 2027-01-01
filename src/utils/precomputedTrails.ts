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
  /** Dashboards on this subject, by slug. One is offered the trail only if it reads a table on the path. */
  insightIds: string[];
  /** Record types a reader could start this trail from. A type listed nowhere is offered no trail. */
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
  'spicyentities.entity-identifiers': 'ID numbers in public records',
  'spicyentities.entity-redirects': 'Merged organization and person IDs',
  'spicyentities.witness-appearance-decisions': 'Witness and lobbyist matches',
  'spicygov.agency-stats': 'Agency rulemaking activity',
  'spicyregs.agency-stats': 'Regulations.gov agency stats',
  'spicygov.sam-entities': 'Federal contractor list',
  'spicyregs.sam-entities': 'Regulatory contractor records',
  'spicygov.fec-committees': 'FEC political committees',
  'spicyregs.fec-committees': 'Regulatory committee records',
  'spicyregs.congress-bills': 'Bills in Congress',
  'spicygov.fcc-filings': 'FCC filings',
  'spicyregs.fcc-filings': 'FCC filing archive',
  'refspec.agency-registry-organizations': 'Federal agency directory',
  'refspec.agency-anchors': 'Matching agency IDs',
  'congressional-tech.organizations': 'Hearing witness organizations',
  'congressional-tech.members': 'Members of Congress',
  'congressional-tech.bills': 'Bills in hearing records',
  'congressional-tech.committees': 'Congressional committee roster',
  'spicygov.usda-rma-county-year-summary': 'County crop insurance premiums covered by USDA',
  'spicygov.usda-coa-cd118-profiles': 'Modeled farm estimates for the 118th Congress map',
  'spicygov.usda-rd-mfh-active-projects': 'USDA rural affordable housing properties',
  'spicygov.usda-fns-snap-state-monthly': 'Monthly SNAP food assistance by state',
  'spicygov.census-acs-county-observations': 'Census Bureau county population and income',
  'spicygov.census-acs-congressional-district-observations': 'Census Bureau congressional district estimates',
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

/** Real record IDs from the loaded data, used as the example in a query readers can edit. */
export interface TrailExampleIds {
  orgId?: string;
  personId?: string;
}

/** An example ID to filter on. Without a known one, the query picks one from the data itself. */
function exampleIdSql(id: string | undefined, fallbackQuery: string): string {
  return id ? `'${id.replaceAll("'", "''")}'` : `(${fallbackQuery})`;
}

/**
 * Builds parameterized SQL recipes mirroring DDK's official `spicyentities`
 * `queries/*.sql` artifacts using live release URLs resolved dynamically from
 * the active federation graph (zero hardcoded release hashes).
 */
export function buildSpicyEntitiesSqlRecipes(
  kind: 'org' | 'person' | 'witness',
  federationGraph: FederationGraphPayload | null,
  exampleIds: TrailExampleIds = {}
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
        title: 'ID numbers of an organization',
        description:
          'Lists the contractor, tax, SEC, FEC and agency ID numbers recorded for one organization.',
        sql:
          orgCrosswalk && orgs
            ? `-- Mirrors spicyentities queries/organization_crosswalk.sql (release ${releaseTag})
INSTALL httpfs; LOAD httpfs;

SELECT x.*
FROM read_parquet('${orgCrosswalk}') AS x
JOIN read_parquet('${orgs}') AS o
  ON x.org_id = o.org_id
WHERE o.org_id = ${exampleIdSql(exampleIds.orgId, `SELECT min(org_id) FROM read_parquet('${orgs}')`)} -- an example; replace with the org_id you want
ORDER BY x.org_id
LIMIT 50;`
            : manifestFallbackNote,
      },
      {
        id: 'se-org-relationships',
        title: 'Relationships of an organization',
        description:
          'Lists current and past ownership, leadership and other relationships of one organization, and marks those where sources disagree.',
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
WHERE o.org_id = ${exampleIdSql(exampleIds.orgId, `SELECT min(subject_entity_id) FROM read_parquet('${rels}') WHERE subject_kind = 'organization'`)} -- an example; replace with the org_id you want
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
        title: 'ID numbers of a person',
        description:
          'Lists the congressional, FEC and court ID numbers recorded for one person.',
        sql:
          personCrosswalk && people
            ? `-- Mirrors spicyentities queries/person_crosswalk.sql (release ${releaseTag})
INSTALL httpfs; LOAD httpfs;

SELECT x.*
FROM read_parquet('${personCrosswalk}') AS x
JOIN read_parquet('${people}') AS p
  ON x.person_id = p.person_id
WHERE p.person_id = ${exampleIdSql(exampleIds.personId, `SELECT min(person_id) FROM read_parquet('${people}')`)} -- an example; replace with the person_id you want
ORDER BY x.person_id
LIMIT 50;`
            : manifestFallbackNote,
      },
      {
        id: 'se-person-redirects',
        title: 'Merged person records',
        description:
          'Lists person records that were merged, with the old and the current ID.',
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
      title: 'Lobbyists who testified',
      description:
        'Lists hearing appearances by people who were matched to a registered lobbyist.',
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
    title: 'Agencies and organizations in hearing records',
    question:
      'Which federal agencies are listed as witness organizations in congressional hearings?',
    plainSteps: [
      'Organization directory',
      'Federal agency directory',
      'Hearing witness organizations',
    ],
    fromDataset: 'spicyentities.organization-crosswalk',
    toDataset: 'congressional-tech.organizations',
    maxHops: 6,
    insightIds: ['federal-rulemaking', 'agency-history', 'hearings-and-witnesses'],
    archetypes: ['federal-agency', 'federal-rule', 'congressional-committee'],
    templates: ['agency', 'rule'],
    recipeKinds: ['org'],
  },
  {
    id: 'trail-agency-lineage-oversight',
    title: 'The federal agency directory and hearing records',
    question:
      'Which agencies in the official federal directory are listed as witness organizations in congressional hearings?',
    plainSteps: [
      'Federal agency directory',
      'Matching agency IDs',
      'Hearing witness organizations',
    ],
    fromDataset: 'refspec.agency-registry-organizations',
    toDataset: 'congressional-tech.organizations',
    maxHops: 6,
    insightIds: ['agency-history'],
    archetypes: ['federal-agency'],
    templates: ['agency'],
    recipeKinds: ['org'],
  },
  {
    id: 'trail-lawmaker-to-hearings',
    title: 'Members of Congress and their other public records',
    question:
      'Which other public record IDs belong to each member of Congress?',
    plainSteps: [
      'Members of Congress',
      'Public officials and people directory',
    ],
    fromDataset: 'congressional-tech.members',
    toDataset: 'spicyentities.person-crosswalk',
    maxHops: 6,
    insightIds: ['former-officials-and-data-flags', 'scorecards-and-votes'],
    archetypes: ['member-of-congress', 'congressional-committee', 'hearing-video'],
    templates: ['person'],
    recipeKinds: ['person', 'witness'],
  },
  {
    id: 'trail-bill-sponsors-identity',
    title: 'Sponsors of bills in hearing records',
    question:
      'Who sponsored each bill in the congressional hearing records?',
    plainSteps: [
      'Bills in hearing records',
      'ID numbers in public records',
    ],
    fromDataset: 'congressional-tech.bills',
    toDataset: 'spicyentities.entity-identifiers',
    maxHops: 6,
    insightIds: ['bill-version-changes'],
    archetypes: ['bill-diff', 'popular-act', 'usc-section'],
    templates: ['bill'],
    recipeKinds: ['person'],
  },
  {
    id: 'trail-contractors-to-parent-family',
    title: 'Federal contractors in the organization directory',
    question:
      'Which organization in the directory matches each registered federal contractor?',
    plainSteps: [
      'Federal contractor list',
      'ID numbers in public records',
    ],
    fromDataset: 'spicygov.sam-entities',
    toDataset: 'spicyentities.entity-identifiers',
    maxHops: 6,
    insightIds: [
      'awards-and-leases',
      'medicare-medicaid-drugs',
      'clinician-industry-payments',
    ],
    archetypes: ['corporate-family', 'hospital-research', 'healthcare-provider'],
    templates: ['organization'],
    recipeKinds: ['org'],
  },
  {
    id: 'trail-pacs-to-parent-orgs',
    title: 'Political committees in the organization directory',
    question:
      'Which organization in the directory matches each political committee?',
    plainSteps: [
      'FEC political committees',
      'ID numbers in public records',
    ],
    fromDataset: 'spicygov.fec-committees',
    toDataset: 'spicyentities.entity-identifiers',
    maxHops: 6,
    insightIds: [
      'lobbying-and-outside-spending',
      'campaign-committees-and-groups',
      'foreign-agent-registrations',
    ],
    archetypes: ['pac-committee', 'nonprofit-527', 'foreign-principal'],
    templates: ['organization'],
    recipeKinds: ['org'],
  },
  {
    id: 'trail-lobbyists-to-witnesses',
    title: 'Lobbyists who testified before Congress',
    question:
      'Which registered lobbyists have also appeared as witnesses at congressional hearings?',
    plainSteps: [
      'People directory',
      'ID numbers in public records',
      'Witness and lobbyist matches',
    ],
    fromDataset: 'spicyentities.people',
    toDataset: 'spicyentities.witness-appearance-decisions',
    maxHops: 6,
    insightIds: [
      'former-officials-and-data-flags',
      'official-financial-disclosures',
      'hearings-and-witnesses',
    ],
    archetypes: ['lobbyist-witness', 'executive-official', 'federal-judge'],
    templates: ['person'],
    recipeKinds: ['witness', 'person'],
  },
  {
    id: 'trail-agencies-to-comment-volume',
    title: 'Agencies and public comments',
    question:
      'How many rulemaking dockets and public comments does each federal agency have?',
    plainSteps: [
      'Agency rulemaking activity',
      'Organization directory',
    ],
    fromDataset: 'spicygov.agency-stats',
    toDataset: 'spicyentities.organization-crosswalk',
    maxHops: 6,
    insightIds: [
      'federal-rulemaking',
      'fcc-filings',
    ],
    archetypes: ['federal-agency', 'federal-rule'],
    templates: ['agency', 'rule'],
    recipeKinds: ['org'],
  },
  {
    id: 'trail-bills-across-archives',
    title: 'Bills in congressional hearing records',
    question:
      'Which bills in Congress also appear in congressional hearing records?',
    plainSteps: [
      'Bills in Congress',
      'Bills in hearing records',
    ],
    fromDataset: 'spicyregs.congress-bills',
    toDataset: 'congressional-tech.bills',
    maxHops: 6,
    insightIds: ['bill-version-changes', 'hearings-and-witnesses'],
    archetypes: ['bill-diff', 'hearing-video'],
    templates: ['bill'],
    recipeKinds: ['person'],
  },
  {
    id: 'trail-org-standing-conflicts',
    title: 'Company ownership, boards and source disagreements',
    question:
      'Which organizations share owners or board members, and where do public sources disagree about it?',
    plainSteps: [
      'Organization directory',
      'Ownership and board records',
    ],
    fromDataset: 'spicyentities.organizations',
    toDataset: 'spicyentities.projected-relationships',
    maxHops: 6,
    insightIds: [
      'company-ownership-and-boards',
      'former-officials-and-data-flags',
      'supreme-court-cases',
    ],
    archetypes: ['corporate-family', 'corporate-insider', 'federal-judge'],
    templates: ['organization'],
    recipeKinds: ['org'],
  },
  {
    id: 'trail-agency-id-integrity',
    title: 'Agency codes on Regulations.gov',
    question:
      'Which agency does each Regulations.gov agency code stand for?',
    plainSteps: [
      'Regulations.gov agency stats',
      'ID numbers in public records',
    ],
    fromDataset: 'spicyregs.agency-stats',
    toDataset: 'spicyentities.entity-identifiers',
    maxHops: 6,
    insightIds: ['identifier-verification'],
    archetypes: ['federal-agency', 'atlas-concept', 'place-district'],
    templates: ['place'],
    recipeKinds: ['org'],
  },
  {
    id: 'trail-fcc-filings-bridge',
    title: 'FCC filings in both archives',
    question:
      'Which FCC filings appear in both archives?',
    plainSteps: [
      'FCC filings',
      'FCC filing archive',
    ],
    fromDataset: 'spicygov.fcc-filings',
    toDataset: 'spicyregs.fcc-filings',
    maxHops: 6,
    insightIds: ['fcc-filings'],
    archetypes: ['federal-rule'],
    templates: ['rule'],
    recipeKinds: ['org'],
  },
  {
    id: 'trail-usda-crop-insurance-counties',
    title: 'Crop insurance subsidies and county income',
    question:
      'How much did USDA pay toward crop insurance premiums in each county, and what was local household income?',
    plainSteps: [
      'County crop insurance premiums covered by USDA',
      'Census Bureau county population and income',
    ],
    fromDataset: 'spicygov.usda-rma-county-year-summary',
    toDataset: 'spicygov.census-acs-county-observations',
    maxHops: 6,
    insightIds: ['farm-subsidies-and-food-access', 'awards-and-leases'],
    archetypes: ['place-district'],
    templates: ['place'],
  },
  {
    id: 'trail-usda-farm-districts-census',
    title: 'Farming and population by congressional district',
    question:
      'What did the 2022 farm census estimate for each district on the 118th Congress map?',
    plainSteps: [
      'Modeled farm estimates for the 118th Congress map',
      'Census Bureau congressional district estimates',
    ],
    fromDataset: 'spicygov.usda-coa-cd118-profiles',
    toDataset: 'spicygov.census-acs-congressional-district-observations',
    maxHops: 6,
    insightIds: ['farm-subsidies-and-food-access', 'awards-and-leases'],
    archetypes: ['place-district'],
    templates: ['place'],
  },
  {
    id: 'trail-usda-rural-housing-counties',
    title: 'Rural affordable housing and county demographics',
    question:
      'Which counties have Section 515 rural rentals or Section 514 farmworker housing?',
    plainSteps: [
      'USDA rural affordable housing properties',
      'Census Bureau county population and income',
    ],
    fromDataset: 'spicygov.usda-rd-mfh-active-projects',
    toDataset: 'spicygov.census-acs-county-observations',
    maxHops: 6,
    insightIds: ['food-chain-and-rural-housing', 'awards-and-leases'],
    archetypes: ['place-district', 'corporate-family'],
    templates: ['place', 'organization'],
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
  return `-- Example route: ${spec.title}
-- Connects ${from.catalogId}.${from.alias} -> ${to.catalogId}.${to.alias}
-- Loads the current catalog manifest to inspect pinned release URLs.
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
  computedAt = new Date().toISOString(),
  exampleIds: TrailExampleIds = {}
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
      : `import urllib.request, json\n\n# Load the live catalog manifest for ${spec.title}\nfed = json.loads(urllib.request.urlopen("${DDK_FEDERATION_POINTER_URL}").read())\nprint("Release:", fed["release_id"])`;

  const cliCommand =
    isLiveRoute && route
      ? route.cliCommand
      : `curl -sL "${DDK_FEDERATION_POINTER_URL}" | jq '.release_id'`;

  // A route proves that join keys are available. Only executing the query can establish matches.
  const headlineMetrics: PrecomputedTrailMetric[] = isLiveRoute ? [
    { label: 'Sources linked', value: String(new Set(hops.flatMap(h => [h.fromKey, h.toKey])).size) },
    { label: 'Steps', value: String(hopCount) },
    { label: 'Steps between archives', value: String(hops.filter(h => h.isCrossCatalog).length) },
  ] : [];

  const entityRecipes: PrecomputedTrailEntityRecipe[] = [];
  for (const kind of spec.recipeKinds ?? []) {
    entityRecipes.push(...buildSpicyEntitiesSqlRecipes(kind, federationGraph, exampleIds));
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
 * Computes all curated precomputed civic trails in one pass for release-keyed
 * server caching or offline DuckDB export.
 */
export function buildAllPrecomputedTrails(
  federationGraph: FederationGraphPayload | null,
  computedAt = new Date().toISOString(),
  exampleIds: TrailExampleIds = {}
): PrecomputedTrail[] {
  return NAMED_CIVIC_TRAIL_SPECS.map((spec) =>
    resolvePrecomputedTrail(spec, federationGraph, computedAt, exampleIds)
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

  if (ctx.insightId) {
    // A dashboard can only recommend a published path that touches one of its actual sources.
    const normalize = (key: string) => (key.includes('.') ? key : 'spicygov.' + key).replaceAll('_', '-');
    const inputs = new Set(ctx.tables?.map(t => normalize(t.tableName)));
    return available.filter(t => t.insightIds.includes(ctx.insightId!) &&
      t.hops.some(h => !ctx.tables || inputs.has(normalize(h.fromKey)) || inputs.has(normalize(h.toKey)))
    ).slice(0, cap);
  }
  let matched: PrecomputedTrail[] = [];
  if (ctx.archetype) {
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

