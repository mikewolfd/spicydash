import type { DdkTableRef } from '../types/navigation';
import type {
  CatalogRelationship,
  FederationGraphPayload,
  LiveCatalogGraph,
  LiveDdkIndex,
  PrecomputedTrail,
} from '../types/catalog';
import {
  buildCatalogJoinSnippets,
  buildTableSnippets,
  duckDbTableFilter,
} from './ddkBridge';
import {
  buildFederationRouteSnippets,
  resolveFederationNode,
  type DirectFederationLink,
} from './federationGraph';

const DRAWER_CATALOG_LABELS: Record<string, string> = {
  spicygov: 'Federal records',
  spicyentities: 'Entity directory',
  refspec: 'Agency and legal reference',
  'congressional-tech': 'Congressional hearings',
  spicyregs: 'Federal rulemaking',
};

export function formatDrawerCatalogLabel(id: string): string {
  return DRAWER_CATALOG_LABELS[id] ?? id;
}

export interface UnifiedDrawerJoin {
  id: string;
  kind: 'federation' | 'catalog';
  isCrossCatalog: boolean;
  peerLabel: string;
  peerCatalog?: string;
  joinKeysLabel: string;
  meaning?: string;
  fedLinkIndex?: number;
  catalogRelIndex?: number;
}

export interface DrawerSnippets {
  duckdb: string;
  cte: string;
  python: string;
  cli: string;
  parquetUrl?: string;
  icebergMetadataUrl?: string;
}

export function buildUnifiedDrawerJoins(
  federationLinks: DirectFederationLink[],
  catalogRelationships: CatalogRelationship[],
  selectedTable: string
): UnifiedDrawerJoin[] {
  const items: UnifiedDrawerJoin[] = [];
  const seenPairs = new Set<string>();

  federationLinks.forEach((link, idx) => {
    const pairKey = `${link.peerNode.key}:${link.localFields.join(',')}=${link.peerFields.join(',')}`;
    if (seenPairs.has(pairKey)) return;
    seenPairs.add(pairKey);
    items.push({
      id: `fed:${link.edge.id}:${link.direction}`,
      kind: 'federation',
      isCrossCatalog: link.edge.isCrossCatalog,
      peerLabel: link.edge.isCrossCatalog
        ? `${link.peerNode.catalogId}.${link.peerNode.alias}`
        : link.peerNode.alias,
      peerCatalog: link.peerNode.catalogId,
      joinKeysLabel: `${link.localFields.join(', ')} = ${link.peerFields.join(', ')}`,
      meaning: link.edge.isCrossCatalog
        ? `Cross-catalog bridge to ${formatDrawerCatalogLabel(link.peerNode.catalogId)} (${link.peerNode.datasetTitle})`
        : link.peerNode.datasetTitle,
      fedLinkIndex: idx,
    });
  });

  catalogRelationships.forEach((rel, idx) => {
    const peer =
      rel.sourceTable === selectedTable ? rel.targetTable : rel.sourceTable;
    const normPeer = `spicygov.${peer.replace(/_/g, '-')}`;
    const pairKey = `${normPeer}:${rel.sourceFields.join(',')}=${rel.targetFields.join(',')}`;
    if (seenPairs.has(pairKey)) return;
    seenPairs.add(pairKey);
    items.push({
      id: `cat:${rel.id}`,
      kind: 'catalog',
      isCrossCatalog: false,
      peerLabel: peer,
      peerCatalog: 'spicygov',
      joinKeysLabel: `${rel.sourceFields.join(', ')} = ${rel.targetFields.join(', ')}`,
      meaning: rel.meaning,
      catalogRelIndex: idx,
    });
  });

  return items.slice(0, 12);
}

export interface BuildDrawerSnippetsArgs {
  queryMode: 'trails' | 'single' | 'join';
  activeTrail: PrecomputedTrail | null;
  activeRecipe: NonNullable<PrecomputedTrail['entityRecipes']>[number] | null;
  activeJoin: UnifiedDrawerJoin | null;
  federationLinks: DirectFederationLink[];
  catalogRelationships: CatalogRelationship[];
  effectiveTables: DdkTableRef[];
  selectedTable: string;
  liveDdkIndex: LiveDdkIndex | null;
  federationGraph: FederationGraphPayload | null;
  liveCatalogGraph?: LiveCatalogGraph | null;
}

export function buildDrawerSnippets({
  queryMode,
  activeTrail,
  activeRecipe,
  activeJoin,
  federationLinks,
  catalogRelationships,
  effectiveTables,
  selectedTable,
  liveDdkIndex,
  federationGraph,
}: BuildDrawerSnippetsArgs): DrawerSnippets {
  if (queryMode === 'trails' && activeTrail) {
    if (activeRecipe) {
      const compactRecipe = activeRecipe.sql
        .split('\n')
        .filter((l) => !l.trim().startsWith('--'))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      return {
        duckdb: activeRecipe.sql,
        cte: activeTrail.duckdbRecursiveCteSql,
        python: `import duckdb\n\ncon = duckdb.connect()\ndf = con.execute("""\n${activeRecipe.sql}\n""").pl()\nprint(df.head())`,
        cli: `duckdb -c "${compactRecipe.replace(/"/g, '\\"')}"`,
        parquetUrl: activeTrail.hops[0]?.fromLocation || undefined,
        icebergMetadataUrl: undefined,
      };
    }
    return {
      duckdb: activeTrail.duckdbTraverseSql,
      cte: activeTrail.duckdbRecursiveCteSql,
      python: activeTrail.pythonPolars,
      cli: activeTrail.cliCommand,
      parquetUrl: activeTrail.hops[0]?.fromLocation || undefined,
      icebergMetadataUrl: undefined,
    };
  }

  if (queryMode === 'join' && activeJoin) {
    if (
      activeJoin.kind === 'federation' &&
      activeJoin.fedLinkIndex !== undefined
    ) {
      const link = federationLinks[activeJoin.fedLinkIndex];
      if (link) {
        const hop = {
          edgeId: link.edge.id,
          direction: link.direction,
          origin: link.edge.origin,
          isCrossCatalog: link.edge.isCrossCatalog,
          nulls: link.edge.nulls,
          fromKey: link.localNode.key,
          fromCatalogId: link.localNode.catalogId,
          fromCatalogTitle: link.localNode.catalogTitle,
          fromAlias: link.localNode.alias,
          fromTitle: link.localNode.datasetTitle,
          fromLocation: link.localNode.location,
          fromFields: link.localFields,
          toKey: link.peerNode.key,
          toCatalogId: link.peerNode.catalogId,
          toCatalogTitle: link.peerNode.catalogTitle,
          toAlias: link.peerNode.alias,
          toTitle: link.peerNode.datasetTitle,
          toLocation: link.peerNode.location,
          toFields: link.peerFields,
          fromWhen:
            link.direction === 'forward'
              ? link.edge.sourceWhen
              : link.edge.targetWhen,
          toWhen:
            link.direction === 'forward'
              ? link.edge.targetWhen
              : link.edge.sourceWhen,
        };
        const built = buildFederationRouteSnippets(link.localNode, [hop]);
        return {
          duckdb: built.duckdbSql,
          cte: activeTrail?.duckdbRecursiveCteSql ?? '',
          python: built.pythonPolars,
          cli: built.cliCommand,
          parquetUrl: link.localNode.location || undefined,
          icebergMetadataUrl: undefined,
        };
      }
    }
    if (
      activeJoin.kind === 'catalog' &&
      activeJoin.catalogRelIndex !== undefined
    ) {
      const rel = catalogRelationships[activeJoin.catalogRelIndex];
      if (rel) {
        const built = buildCatalogJoinSnippets(rel, liveDdkIndex);
        return {
          ...built,
          cte: activeTrail?.duckdbRecursiveCteSql ?? '',
        };
      }
    }
  }

  const resolvedFedNode = federationGraph
    ? resolveFederationNode(federationGraph, selectedTable)
    : null;
  const single = buildTableSnippets(effectiveTables, selectedTable, liveDdkIndex);
  if (!single.isLiveUrl && resolvedFedNode?.location) {
    const loc = resolvedFedNode.location;
    const tblRef =
      effectiveTables.find((t) => t.tableName === selectedTable) ??
      effectiveTables[0];
    return {
      duckdb: `-- Pull "${resolvedFedNode.key}" (${resolvedFedNode.catalogTitle}) over HTTPS\nINSTALL httpfs; LOAD httpfs;\n\nSELECT *\nFROM read_parquet(\n  '${loc}'\n)\n${tblRef ? duckDbTableFilter(tblRef) + '\n' : ''}LIMIT 100;`,
      python: `import polars as pl\n\n# Stream public Parquet from ${resolvedFedNode.catalogTitle}\ndf = pl.scan_parquet("${loc}").limit(500).collect()\nprint(df.head())`,
      cli: `# Download the immutable Parquet file directly via curl\ncurl -L -o ${resolvedFedNode.alias}.parquet \\\n  "${loc}"`,
      parquetUrl: loc,
      icebergMetadataUrl: undefined,
      cte: activeTrail?.duckdbRecursiveCteSql ?? '',
    };
  }
  return {
    ...single,
    cte: activeTrail?.duckdbRecursiveCteSql ?? '',
  };
}

export type DrawerToolTabId = 'preview' | 'duckdb' | 'cte' | 'python' | 'cli';

export function resolveDrawerCatalogMeta(params: {
  queryMode: 'trails' | 'single' | 'join';
  activeTrail: PrecomputedTrail | null;
  selectedTable: string;
  liveDdkIndex: LiveDdkIndex | null;
  federationGraph: FederationGraphPayload | null;
}): {
  activeCatalogId: string;
  activeCatalogJsonUrl?: string;
} {
  const { queryMode, activeTrail, selectedTable, liveDdkIndex, federationGraph } = params;
  const liveInfo = liveDdkIndex?.byTableName[selectedTable];
  const activeFedNode = federationGraph
    ? resolveFederationNode(federationGraph, selectedTable)
    : null;

  let activeCatalogId = 'spicygov';
  if (queryMode === 'trails' && activeTrail?.hops[0]?.fromCatalogId) {
    activeCatalogId = activeTrail.hops[0].fromCatalogId;
  } else if (selectedTable.includes('.')) {
    activeCatalogId = selectedTable.split('.')[0].toLowerCase();
  } else if (liveInfo) {
    activeCatalogId = 'spicygov';
  } else if (activeFedNode?.catalogId) {
    activeCatalogId = activeFedNode.catalogId;
  }

  let activeCatalogJsonUrl: string | undefined;
  if (activeCatalogId === 'spicygov' && liveDdkIndex?.catalogDdkUrl) {
    activeCatalogJsonUrl = liveDdkIndex.catalogDdkUrl;
  } else {
    const fedCat = federationGraph?.catalogs.find((c) => c.id === activeCatalogId);
    activeCatalogJsonUrl =
      fedCat?.url ?? (activeCatalogId === 'spicygov' ? liveDdkIndex?.catalogDdkUrl : undefined);
  }

  return { activeCatalogId, activeCatalogJsonUrl };
}

export function resolveDrawerTabState(
  queryMode: 'trails' | 'single' | 'join',
  toolTab: DrawerToolTabId,
  snippets: DrawerSnippets
): {
  effectiveToolTab: DrawerToolTabId;
  activeCode: string;
  availableTabs: { id: DrawerToolTabId; label: string }[];
} {
  const showCteTab = queryMode === 'trails' && Boolean(snippets.cte);
  const showPreviewTab = queryMode === 'single';
  const effectiveToolTab: DrawerToolTabId =
    toolTab === 'cte' && !showCteTab
      ? 'duckdb'
      : toolTab === 'preview' && !showPreviewTab
        ? 'duckdb'
        : toolTab;

  const activeCode =
    effectiveToolTab === 'duckdb'
      ? snippets.duckdb
      : effectiveToolTab === 'cte'
        ? snippets.cte
        : effectiveToolTab === 'python'
          ? snippets.python
          : snippets.cli;

  const availableTabs: { id: DrawerToolTabId; label: string }[] = showCteTab
    ? [
        { id: 'duckdb', label: 'DuckDB SQL' },
        { id: 'cte', label: 'Recursive CTE' },
        { id: 'python', label: 'Python (Polars)' },
        { id: 'cli', label: 'curl or CLI' },
      ]
    : showPreviewTab
      ? [
          { id: 'preview', label: 'Preview and CSV' },
          { id: 'duckdb', label: 'DuckDB SQL' },
          { id: 'python', label: 'Python (Polars)' },
          { id: 'cli', label: 'curl or CLI' },
        ]
      : [
          { id: 'duckdb', label: 'DuckDB SQL' },
          { id: 'python', label: 'Python (Polars)' },
          { id: 'cli', label: 'curl or CLI' },
        ];

  return { effectiveToolTab, activeCode, availableTabs };
}
