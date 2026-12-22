import type { EntityArchetypeId } from './navigation.ts';

export interface LiveDdkTableInfo {
  tableName: string;
  rowCount: number;
  sizeBytes: number;
  fileCount: number;
  parquetUrl: string;
  /** Every file of a table that is split into several. */
  parquetUrls?: string[];
  icebergMetadataUrl?: string;
  snapshotId?: string;
}

export interface LiveDdkIndex {
  releaseId: string;
  releaseShortId: string;
  tableCount: number;
  totalRows: number;
  totalFiles: number;
  catalogDdkUrl?: string;
  byTableName: Record<string, LiveDdkTableInfo>;
}

export interface CatalogRelationship {
  id: string;
  sourceTable: string;
  sourceFields: string[];
  targetTable: string;
  targetFields: string[];
  resolution: string;
  meaning: string;
}

export interface CatalogConceptRef {
  concept: string;
  shortName: string;
  kind: 'identifier' | 'attribute';
  description: string;
  tables: string[];
}

export interface LiveCatalogGraph {
  relationshipCount: number;
  conceptCount: number;
  relationships: CatalogRelationship[];
  concepts: CatalogConceptRef[];
}

export interface CatalogStatusSummary {
  id: 'spicygov' | 'spicyentities' | 'refspec' | 'congressional-tech' | 'spicyregs';
  title: string;
  releaseShortId: string;
  tableCount: number;
  totalRows?: number;
  status: 'live' | 'fallback';
}

export interface FederationCondition {
  field: string;
  equals: string;
}

export interface FederationCatalogSummary {
  id: string;
  title: string;
  url: string;
  nodeCount: number;
  crossCatalogBridgeCount: number;
}

export interface FederationNodeSummary {
  index: number;
  key: string;
  catalogId: string;
  catalogTitle: string;
  alias: string;
  datasetTitle: string;
  location: string;
  byteSize?: number;
}

export interface FederationEdgeSummary {
  id: string;
  origin: 'catalog' | 'federation';
  nulls: 'skip' | 'reject' | 'match';
  sourceNode: number;
  targetNode: number;
  sourceKey: string;
  targetKey: string;
  sourceCatalogId: string;
  targetCatalogId: string;
  sourceAlias: string;
  targetAlias: string;
  sourceFields: string[];
  targetFields: string[];
  sourceWhen: FederationCondition[];
  targetWhen: FederationCondition[];
  isCrossCatalog: boolean;
}

export interface FederationGraphPayload {
  releaseId: string;
  releaseShortId: string;
  schemaVersion: string;
  graphUrl: string;
  routesSqlUrl?: string;
  traverseSqlUrl?: string;
  exampleDescription?: string;
  catalogs: FederationCatalogSummary[];
  nodeCount: number;
  edgeCount: number;
  crossCatalogBridgeCount: number;
  nodes: FederationNodeSummary[];
  edges: FederationEdgeSummary[];
}

export interface FederationRouteHop {
  edgeId: string;
  direction: 'forward' | 'reverse';
  origin: 'catalog' | 'federation';
  isCrossCatalog: boolean;
  nulls: 'skip' | 'reject' | 'match';
  fromKey: string;
  fromCatalogId: string;
  fromCatalogTitle: string;
  fromAlias: string;
  fromTitle: string;
  fromLocation: string;
  fromFields: string[];
  toKey: string;
  toCatalogId: string;
  toCatalogTitle: string;
  toAlias: string;
  toTitle: string;
  toLocation: string;
  toFields: string[];
  fromWhen: FederationCondition[];
  toWhen: FederationCondition[];
}

export interface FederationRoutePayload {
  found: boolean;
  fromKey: string;
  toKey: string;
  hopCount: number;
  catalogsTouched: string[];
  hops: FederationRouteHop[];
  duckdbSql: string;
  pythonPolars: string;
  cliCommand: string;
  note: string;
}

export interface PrecomputedTrailMetric {
  label: string;
  value: string;
}

export interface PrecomputedTrailMatch {
  label: string;
  detail: string;
  colKey?: string;
  targetRecordId?: string;
  targetArchetype?: EntityArchetypeId;
  targetKey?: string;
}

export interface PrecomputedTrailEntityRecipe {
  id: string;
  title: string;
  description: string;
  sql: string;
}

export interface PrecomputedTrail {
  id: string;
  title: string;
  question: string;
  plainSteps: string[];
  fromDataset: string;
  toDataset: string;
  insightIds: string[];
  archetypes: EntityArchetypeId[];
  hopCount: number;
  catalogCount: number;
  catalogsTouched: string[];
  hops: FederationRouteHop[];
  headlineMetrics: PrecomputedTrailMetric[];
  topMatches: PrecomputedTrailMatch[];
  duckdbTraverseSql: string;
  duckdbRecursiveCteSql: string;
  pythonPolars: string;
  cliCommand: string;
  entityRecipes?: PrecomputedTrailEntityRecipe[];
  source: 'live' | 'bundle' | 'baseline';
  releaseId: string;
  computedAt: string;
}

export interface PrecomputedTrailsBundle {
  releaseId: string;
  releaseShortId: string;
  computedAt: string;
  source: 'live' | 'bundle' | 'baseline';
  graphUrl?: string;
  routesSqlUrl?: string;
  trails: PrecomputedTrail[];
}

export interface CatalogTablePreviewResponse {
  tableName: string;
  rowCount: number;
  columns: string[];
  /** Columns of the table that this preview leaves out. */
  omittedColumns?: string[];
  rows: Record<string, string>[];
  parquetUrl?: string;
}
