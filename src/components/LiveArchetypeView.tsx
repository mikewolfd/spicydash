import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  GitBranch,
  Layers,
  Search,
} from 'lucide-react';
import { ALL_22_ARCHETYPES, ENGINE_GROUP_META } from '../data/archetypeRegistry';
import {
  DataTableSection,
  EntityArchetypeId,
  EntityRelationshipsPageResponse,
  LiveArchetypeDossier,
} from '../types/civic';
import {
  formatDisplayRecordTitle,
  getArchetypeVisual,
} from '../utils/dataTypeVisuals';
import {
  isPlainLeftClick,
  jumpToSectionById,
} from '../utils/destinationModel';
import { formatUtcShortDate } from '../utils/civicPrimitives';
import {
  formatRelationshipDateContext,
  normalizeDisplayName,
} from '../utils/displayNormalization';
import { formatRelationshipLabel } from '../utils/formatters';
import {
  fetchArchetypeDossier,
  fetchEntityRelationshipsPage,
} from '../utils/multiCatalogClient';
import { composeOfficialSourceLink, isSourceSearch } from '../utils/officialUrlComposer';
import { groupProfileRelationships } from '../utils/relationshipGrouping';
import { ActionDestination, SourceLink } from './ActionDestination';
import { ConnectionTracerBlock } from './blocks/ConnectionTracerBlock';
import { ExecutiveOrderDocumentBlock } from './blocks/ExecutiveOrderDocumentBlock';
import { LiveErrorPanel } from './blocks/LiveErrorPanel';
import { CivicLink } from './CivicLink';

interface LiveArchetypeViewProps {
  archetype: EntityArchetypeId;
  entityKey: string;
  onBack: () => void;
  backLabel: string;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  onOpenCatalogDrawer?: (record: LiveArchetypeDossier) => void;
}

const INITIAL_TABLE_ROWS = 10;
const TABLE_PAGE_STEP = 25;

function DossierEvidenceTable({ tbl }: { tbl: DataTableSection }) {
  const [filterText, setFilterText] = useState('');
  const [visibleCount, setVisibleCount] = useState(INITIAL_TABLE_ROWS);

  useEffect(() => {
    setFilterText('');
    setVisibleCount(INITIAL_TABLE_ROWS);
  }, [tbl.id, tbl.rows.length]);

  const filteredRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return tbl.rows;
    return tbl.rows.filter(
      (row) =>
        Object.values(row.cells).some((v) => v.toLowerCase().includes(q)) ||
        Object.values(row.cellSubtext ?? {}).some((v) =>
          v.toLowerCase().includes(q)
        )
    );
  }, [tbl.rows, filterText]);

  const displayedRows = filteredRows.slice(0, visibleCount);
  const hasMoreRows = filteredRows.length > displayedRows.length;
  const isExpanded = visibleCount > INITIAL_TABLE_ROWS;

  const isEoTable =
    tbl.id === 'recent-executive-orders' ||
    tbl.id === 'agency-executive-orders';

  const countSummary = (() => {
    if (tbl.fetchFailed) {
      return 'Source query unavailable';
    }
    if (filterText.trim()) {
      return `Showing ${displayedRows.length} of ${filteredRows.length} filtered rows (${tbl.rows.length} loaded)`;
    }
    if (
      typeof tbl.totalMatches === 'number' &&
      tbl.totalMatches > tbl.rows.length
    ) {
      return `Showing ${displayedRows.length} of ${tbl.rows.length.toLocaleString('en-US')} loaded (${tbl.totalMatches.toLocaleString('en-US')} total matches)`;
    }
    return `Showing ${displayedRows.length} of ${tbl.rows.length.toLocaleString('en-US')} ${tbl.rows.length === 1 ? 'record' : 'records'}`;
  })();

  return (
    <section
      id={tbl.id}
      className="scroll-mt-24 rounded-xl border border-[#dfe5dc] bg-white overflow-hidden"
    >
      <div className="p-5 sm:p-6 border-b border-[#edf1eb]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
              {tbl.title}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">
              {tbl.subtitle}
            </p>
            {tbl.scopeNote && (
              <p className="mt-1.5 text-xs text-[#4f6055] bg-[#f8faf7] border border-[#e3eae1] rounded-md px-2.5 py-1.5 inline-block">
                {tbl.scopeNote}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
            <span className="font-mono text-xs text-muted tabular-nums">
              {countSummary}
            </span>
            {tbl.rows.length > 6 && (
              <div className="relative">
                <label htmlFor={`filter-${tbl.id}`} className="sr-only">
                  Filter {tbl.title}
                </label>
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  id={`filter-${tbl.id}`}
                  type="text"
                  value={filterText}
                  onChange={(e) => {
                    setFilterText(e.target.value);
                    setVisibleCount(INITIAL_TABLE_ROWS);
                  }}
                  placeholder="Filter loaded rows..."
                  className="max-w-full w-44 sm:w-52 rounded-md border border-input-border bg-[#fcfcf7] pl-8 pr-2.5 py-1.5 text-xs text-[#1a211d] placeholder:text-muted focus-visible:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]/30"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-[#dfe5dc] bg-[#f3f6f1]/70 text-xs font-semibold uppercase tracking-wide text-[#4f6055]">
              {tbl.columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-3 ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#edf1eb]">
            {displayedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={tbl.columns.length}
                  className="px-4 py-6 text-center text-xs text-muted"
                >
                  {tbl.fetchFailed
                    ? 'Could not retrieve rows from this source right now.'
                    : filterText.trim()
                      ? `No loaded rows match “${filterText.trim()}”.`
                      : 'No matching rows were returned for this record.'}
                </td>
              </tr>
            ) : (
              displayedRows.map((row, idx) => {
                const rowEoNum = isEoTable
                  ? (row.cells.eo ?? '').replace(/^EO\s+/i, '').trim()
                  : '';
                return (
                  <tr
                    key={`${row.id}-${idx}`}
                    className="hover:bg-[#fcfcf7] transition-colors"
                  >
                    {tbl.columns.map((col) => {
                      const val = row.cells[col.key] ?? '';
                      const cellDestination = row.cellDestinations?.[col.key];
                      const cellHref = row.cellHrefs?.[col.key];
                      const cellSubtext = row.cellSubtext?.[col.key];
                      const isConflictCell =
                        col.key === 'flag' &&
                        val.toLowerCase().includes('conflict');
                      const isEoTitleCell =
                        isEoTable && col.key === 'title' && Boolean(rowEoNum);
                      const isDirectExternalCol =
                        Boolean(col.officialIdType) ||
                        col.key === 'docNum' ||
                        col.key === 'rin' ||
                        col.key === 'gaoReport' ||
                        col.key === 'citation';
                      const directOfficial =
                        !cellDestination &&
                        !cellHref &&
                        isDirectExternalCol &&
                        val &&
                        val !== 'N/A'
                          ? composeOfficialSourceLink(val, col.label)
                          : null;

                      return (
                        <td
                          key={col.key}
                          className={`px-4 py-3 align-top ${
                            col.align === 'right' ? 'text-right' : ''
                          } ${
                            col.mono
                              ? 'font-mono text-xs tabular-nums whitespace-nowrap'
                              : ''
                          } ${
                            isConflictCell
                              ? 'font-semibold text-[#8c3b23]'
                              : 'text-[#1a211d]'
                          }`}
                        >
                          {cellDestination ? (
                            <ActionDestination
                              destination={cellDestination}
                              text={val}
                              accent={col.mono}
                              className="font-medium"
                            />
                          ) : cellHref?.url ? (
                            <SourceLink link={cellHref} text={val} />
                          ) : tbl.id.startsWith('topic-') || tbl.id === 'agency-subagencies' || tbl.id.endsWith('-names') ? (
                            <span>{val}</span>
                          ) : isEoTitleCell ? (
                            <CivicLink
                              text={val}
                              explicitArchetype="executive-order"
                              explicitKey={rowEoNum}
                              className="font-medium text-[#1a211d] hover:text-[#245c3a]"
                            />
                          ) : directOfficial ? (
                            <SourceLink link={directOfficial} text={val} />
                          ) : (
                            <CivicLink
                              text={val}
                              colKey={col.key}
                              colLabel={col.label}
                              accent={col.mono}
                            />
                          )}
                          {cellSubtext && (
                            <div className="mt-1 font-sans text-xs font-normal leading-relaxed text-[#4f6055] whitespace-normal">
                              {cellSubtext}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {(hasMoreRows || isExpanded) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1eb] bg-[#fcfcf7] px-5 py-3 text-xs">
          <span className="font-mono text-muted tabular-nums">
            Showing {displayedRows.length} of {filteredRows.length}{' '}
            {filterText.trim() ? 'filtered' : 'loaded'} rows
          </span>
          <div className="flex items-center gap-2">
            {hasMoreRows && (
              <button
                type="button"
                onClick={() =>
                  setVisibleCount((prev) =>
                    Math.min(filteredRows.length, prev + TABLE_PAGE_STEP)
                  )
                }
                className="rounded-md border border-input-border bg-white px-3 py-1.5 font-semibold text-[#245c3a] hover:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
              >
                Show{' '}
                {Math.min(
                  TABLE_PAGE_STEP,
                  filteredRows.length - displayedRows.length
                )}{' '}
                more
              </button>
            )}
            {isExpanded && (
              <button
                type="button"
                onClick={() => setVisibleCount(INITIAL_TABLE_ROWS)}
                className="rounded-md border border-[#dfe5dc] bg-white px-3 py-1.5 font-medium text-[#4f6055] hover:border-[#245c3a] hover:text-[#1a211d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
              >
                Show fewer
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export function LiveArchetypeView({
  archetype,
  entityKey,
  onBack,
  backLabel,
  onOpenArchetype,
  onOpenCatalogDrawer,
}: LiveArchetypeViewProps) {
  const [dossier, setDossier] = useState<LiveArchetypeDossier | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [activeRoleFilter, setActiveRoleFilter] = useState<string>('all');
  const [relSearchText, setRelSearchText] = useState('');
  const [relSubmittedQuery, setRelSubmittedQuery] = useState('');
  const [relPage, setRelPage] = useState(1);
  const [relPageData, setRelPageData] =
    useState<EntityRelationshipsPageResponse | null>(null);
  const [relLoading, setRelLoading] = useState(false);
  const [expandedRelGroups, setExpandedRelGroups] = useState<Record<string, boolean>>({});

  const spec = ALL_22_ARCHETYPES.find((a) => a.id === (dossier?.archetype ?? archetype));

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDossier(null);
    setError(null);
    setActiveRoleFilter('all');
    setRelSearchText('');
    setRelSubmittedQuery('');
    setRelPage(1);
    setRelPageData(null);
    setExpandedRelGroups({});
    fetchArchetypeDossier(archetype, entityKey)
      .then((res) => {
        if (active) {
          setDossier(res);
          document.title = res.title + ' · CivicLedger';
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Unable to load record profile'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [archetype, entityKey, retryNonce]);

  // Fetch uncapped, server-paginated relationships whenever the dossier has graph relationships
  useEffect(() => {
    if (!dossier) return;
    if (dossier.relationships.length === 0 && !dossier.inConnectionGraph) {
      setRelPageData(null);
      return;
    }
    let active = true;
    setRelLoading(true);
    fetchEntityRelationshipsPage(dossier.archetype, dossier.key, {
      q: relSubmittedQuery,
      role: activeRoleFilter,
      page: relPage,
      pageSize: 25,
    })
      .then((pageRes) => {
        if (active) {
          setRelPageData(pageRes);
          setExpandedRelGroups({});
        }
      })
      .catch((err) => {
        console.warn('[LiveArchetypeView] relationship page load failed:', err);
      })
      .finally(() => {
        if (active) setRelLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    dossier,
    activeRoleFilter,
    relSubmittedQuery,
    relPage,
  ]);

  const roleFilterOptions = useMemo(() => {
    if (relPageData && relPageData.totalRelationships > 0) {
      return [
        { id: 'all', label: 'All', count: relPageData.totalRelationships },
        ...relPageData.roleCounts.map((rc) => ({
          id: rc.role,
          label: rc.label,
          count: rc.count,
        })),
      ];
    }
    const rels = dossier?.relationships ?? [];
    if (rels.length === 0) return [];
    const counts = new Map<string, { id: string; label: string; count: number }>();
    const bump = (id: string, label: string) => {
      const prev = counts.get(id);
      if (prev) prev.count += 1;
      else counts.set(id, { id, label, count: 1 });
    };
    let conflictRows = 0;
    for (const edge of rels) {
      if (edge.conflict) conflictRows += 1;
      if (edge.relationshipType === 'committee_member') {
        if (edge.isCurrent) {
          bump('committee_member:current', 'Current membership');
        } else {
          bump('committee_member:former', 'Former membership');
        }
      } else {
        bump(edge.relationshipType, formatRelationshipLabel(edge.relationshipType));
      }
    }
    const items = Array.from(counts.values()).sort((a, b) => b.count - a.count);
    if (conflictRows > 0) {
      items.push({ id: 'conflict', label: 'Data conflict flag', count: conflictRows });
    }
    return [{ id: 'all', label: 'All', count: rels.length }, ...items];
  }, [relPageData, dossier?.relationships]);

  const activeRelationships = useMemo(() => {
    if (relPageData) return relPageData.relationships;
    return dossier?.relationships ?? [];
  }, [relPageData, dossier?.relationships]);

  const mergedDestinations = useMemo(
    () => ({
      ...(dossier?.destinations ?? {}),
      ...(relPageData?.destinations ?? {}),
    }),
    [dossier?.destinations, relPageData?.destinations]
  );

  const groupedRelationships = useMemo(() => {
    if (!dossier) return [];
    return groupProfileRelationships(activeRelationships, {
      dossierKey: dossier.key,
      graphNodeId: dossier.graphNodeId,
      canonicalId: relPageData?.key,
      selfTitle: dossier.title,
    });
  }, [dossier, activeRelationships, relPageData?.key]);

  const toggleRelGroup = (groupKey: string) => {
    setExpandedRelGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  const secondaryTables = useMemo(() => {
    if (!dossier) return [];
    if (dossier.relationships.length > 0) {
      return dossier.tables.filter((t) => t.id !== 'archetype-edges');
    }
    return dossier.tables;
  }, [dossier]);

  const engineMeta = spec ? ENGINE_GROUP_META[spec.engineGroup] : null;
  const typeVisual = getArchetypeVisual(dossier?.archetype ?? archetype);
  const TypeIcon = typeVisual.Icon;

  const statsGridClass =
    dossier && dossier.stats.length === 2
      ? 'grid grid-cols-1 sm:grid-cols-2 gap-4'
      : dossier &&
          (dossier.stats.length === 3 ||
            dossier.stats.length === 5 ||
            dossier.stats.length === 6)
        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
        : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';

  const hasSupportingEvidence = Boolean(
    dossier &&
      (dossier.tables.length > 0 ||
        dossier.relationships.length > 0 ||
        Boolean(dossier.documentContent) ||
        (dossier.lineageStages && dossier.lineageStages.length > 0) ||
        (dossier.notableTwoHopPaths && dossier.notableTwoHopPaths.length > 0))
  );

  return (
    <main className="mx-auto max-w-[1160px] px-4 sm:px-6 pt-6 pb-20">
      {/* Top Breadcrumb Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#dfe5dc]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4f6055] hover:text-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-xs cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
      </div>

      {loading && !dossier ? (
        <div className="mt-8 rounded-xl border border-[#dfe5dc] bg-white p-10 text-center">
          <p className="font-editorial text-xl text-[#1a211d]">
            Loading public record...
          </p>
          <p className="mt-1 text-xs text-[#4f6055]">
            Querying source federal tables for this record.
          </p>
        </div>
      ) : error && !dossier ? (
        <div className="mt-8">
          <LiveErrorPanel
            title="Could not load this public record"
            detail={error}
            onRetry={() => setRetryNonce((n) => n + 1)}
            retryLabel="Retry record fetch"
          />
        </div>
      ) : dossier ? (
        <div className="mt-7 space-y-8">
          {/* Header Hero Block */}
          <section
            style={{ borderTopColor: typeVisual.accentHex }}
            className="rounded-xl border border-[#dfe5dc] border-t-[3px] bg-white p-6 sm:p-7"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span
                style={{
                  backgroundColor: typeVisual.bgHex,
                  color: typeVisual.textHex,
                  borderColor: typeVisual.borderHex,
                }}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                aria-hidden="true"
              >
                <TypeIcon className="h-3.5 w-3.5" />
              </span>
              <span
                style={{ color: typeVisual.textHex }}
                className="font-semibold"
              >
                {dossier.archetypeLabel}
              </span>
              {engineMeta?.label &&
                engineMeta.label.toLowerCase() !==
                  dossier.archetypeLabel.toLowerCase() && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#4f6055]">
                      {engineMeta.label}
                    </span>
                  </>
                )}
            </div>

            <div
              className={`mt-3 ${
                dossier.externalLinks && dossier.externalLinks.length > 0
                  ? 'space-y-4'
                  : 'flex flex-col lg:flex-row lg:items-start justify-between gap-4'
              }`}
            >
              <div
                className={
                  dossier.externalLinks && dossier.externalLinks.length > 0
                    ? 'max-w-4xl'
                    : 'max-w-3xl'
                }
              >
                <h1 className="font-editorial font-normal text-3xl sm:text-4xl text-[#1a211d] leading-tight">
                  {formatDisplayRecordTitle(dossier.title)}
                </h1>
                <p className="mt-1.5 text-sm text-[#4f6055]">
                  {dossier.subtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {dossier.externalLinks?.map((ext, idx) => isSourceSearch(ext.url) ? (
                  <SourceLink key={ext.url} link={ext} text={ext.label} />
                ) : (
                  <a
                    key={`${ext.label}-${ext.url}`}
                    href={ext.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 ${
                      idx === 0
                        ? 'bg-[#245c3a] text-white hover:bg-[#1b472c]'
                        : 'border border-input-border bg-[#fcfcf7] text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a]'
                    }`}
                  >
                    <span>{ext.label}</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ))}
                {dossier.inConnectionGraph && (
                  <button
                    type="button"
                    onClick={() => {
                      document
                        .getElementById('dossier-connection-tracer')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3.5 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
                  >
                    <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Check a connection</span>
                  </button>
                )}
                {onOpenCatalogDrawer && dossier.ddkTables.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenCatalogDrawer(dossier)
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#dfe5dc] bg-white px-3 py-2 text-xs font-semibold text-[#4f6055] hover:border-[#245c3a] hover:text-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
                  >
                    <Database className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Source tables</span>
                  </button>
                )}
              </div>
            </div>

            {/* Stale Cache Disclosure Notice (Axiom I) */}
            {dossier.staleData?.stale && (
              <div
                role="status"
                className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-[#c9b484]/60 bg-[#fbf8ee] px-4 py-3 text-xs text-[#5d4a1f]"
              >
                <AlertTriangle
                  className="h-4 w-4 shrink-0 text-[#8a6a1f]"
                  aria-hidden="true"
                />
                <span className="font-semibold">
                  Showing cached catalog data as of{' '}
                  {formatUtcShortDate(dossier.staleData.asOf) || dossier.staleData.asOf}
                  {dossier.staleData.asOf.includes('T')
                    ? ` (${dossier.staleData.asOf.slice(11, 16)} UTC)`
                    : ''}
                  .
                </span>
                <span className="text-[#5d4a1f]/90">
                  Live refresh failed for {dossier.staleData.sources.join(' and ')}; displayed records reflect the last successful load.
                </span>
              </div>
            )}

            {/* Neutral Source Data Conflict Flag Notice */}
            {dossier.conflictCount > 0 && (
              <div className="mt-5 flex flex-wrap items-center gap-3 rounded-lg border border-[#8c3b23]/30 bg-[#fdf5f3] px-4 py-3 text-xs text-[#6e2c18]">
                <AlertTriangle
                  className="h-4 w-4 shrink-0 text-[#8c3b23]"
                  aria-hidden="true"
                />
                <span className="font-semibold">
                  {dossier.conflictCount} relationship{' '}
                  {dossier.conflictCount === 1 ? 'record carries' : 'records carry'}{' '}
                  a source data conflict flag in the entity graph (not a finding
                  of misconduct).
                </span>
                <span className="text-[#6e2c18]/85">
                  Review the flagged rows below to inspect overlapping dates or
                  source record discrepancies.
                </span>
              </div>
            )}

            {/* Parent & Subsidiaries Block (shown only when real hierarchy links exist) */}
            {dossier.parentOrg &&
              (dossier.parentOrg.subsidiaryCount > 0 ||
                dossier.parentOrg.name !== dossier.title) && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e7c8b7] bg-[#fbf0ea] px-4 py-2.5 text-xs">
                  <div className="flex items-center gap-2 text-[#1a211d]">
                    <Building2
                      className="h-4 w-4 shrink-0 text-[#964724]"
                      aria-hidden="true"
                    />
                    <span>
                      <strong>Parent &amp; Subsidiaries:</strong> Linked to
                      ultimate parent{' '}
                      <CivicLink
                        text={dossier.parentOrg.name}
                        explicitArchetype="corporate-family"
                        explicitKey={dossier.parentOrg.id}
                        className="font-semibold"
                      />
                      {dossier.parentOrg.subsidiaryCount > 0 ? (
                        <>
                          {' '}
                          with{' '}
                          <span className="font-mono font-semibold tabular-nums">
                            {dossier.parentOrg.subsidiaryCount}
                          </span>{' '}
                          linked{' '}
                          {dossier.parentOrg.subsidiaryCount === 1
                            ? 'subsidiary'
                            : 'subsidiaries'}
                          .
                        </>
                      ) : (
                        '.'
                      )}
                    </span>
                  </div>
                </div>
              )}

            {dossier.archetype === 'atlas-concept' ? (
              <div className="mt-4"><ActionDestination
                text={dossier.title} destination={{ kind: 'search', query: dossier.title, label: 'Search all records for “' + dossier.title + '”' }}
              /></div>
            ) : (
            <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 border-t border-[#edf1eb] pt-5">
              <div className="lg:col-span-8 space-y-2">
                {archetype === 'executive-order' && dossier.documentContent && (
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Source excerpt (Federal Register)
                  </div>
                )}
                <p className="text-sm sm:text-[15px] leading-relaxed text-[#1a211d]">
                  {dossier.plainSummary}
                </p>
                {dossier.whyItMatters?.trim() && (
                  <p className="text-xs sm:text-sm leading-relaxed text-[#4f6055]">
                    <strong className="font-semibold text-[#1a211d]">
                      Context:
                    </strong>{' '}
                    {dossier.whyItMatters}
                  </p>
                )}
              </div>
              <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[#edf1eb] pt-4 lg:pt-0 lg:pl-5">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                  {dossier.identifiersHeading ?? 'Official IDs'}
                </div>
                <dl className="mt-2 space-y-1.5 text-xs">
                  {dossier.identifiers.map((ident) => {
                    const official = ident.href
                      ? {
                          url: ident.href,
                          sourceName: ident.label,
                          label: `Open ${ident.label} (${ident.value})`,
                        }
                      : ident.system === 'plain'
                        ? null
                        : composeOfficialSourceLink(ident.value, ident.label);
                    return (
                      <div
                        key={`${ident.label}-${ident.value}`}
                        className="flex flex-col min-[460px]:flex-row min-[460px]:items-baseline justify-between gap-1 min-w-0"
                      >
                        <dt className="text-[#4f6055]">
                          {ident.label}
                        </dt>
                        <dd className="flex min-w-0 items-center min-[460px]:justify-end gap-1.5 font-mono text-ink min-[460px]:text-right">
                          {official ? (
                            <SourceLink link={official} text={ident.value} />
                          ) : ident.system === 'plain' ? (
                            <span className="min-w-0 [overflow-wrap:anywhere]">{ident.value}</span>
                          ) : (
                            <CivicLink
                              text={ident.value}
                              colKey="identifier"
                              accent
                            />
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            </div>
            )}
          </section>

          {/* KPI Strip — keyboard-accessible jump links when tied to an evidence section */}
          {dossier.stats.length > 0 && (
            <section aria-label="Key record metrics" className={statsGridClass}>
              {dossier.stats.map((st) => {
                const body = (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#4f6055]">
                        {st.label}
                      </span>
                      {st.targetSectionId && (
                        <ArrowDown
                          className="h-3.5 w-3.5 shrink-0 text-[#245c3a] opacity-70 group-hover:opacity-100 transition-opacity"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="mt-1 flex items-baseline gap-1.5 min-w-0">
                      <span className="font-mono text-xl font-semibold text-[#1a211d] tabular-nums truncate">
                        {st.value}
                      </span>
                      {st.unit && (
                        <span className="text-xs font-medium text-muted truncate">
                          {st.unit}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-snug text-[#4f6055]">
                      {st.plainNote}
                    </p>
                    {st.scopeNote && (
                      <p className="mt-1.5 text-xs leading-snug text-muted">
                        {st.scopeNote}
                      </p>
                    )}
                    {st.targetSectionId && (
                      <span className="mt-2 inline-block text-xs font-semibold text-[#245c3a] group-hover:underline">
                        Jump to records
                      </span>
                    )}
                  </>
                );

                if (st.targetSectionId) {
                  const resolvedTargetId =
                    (st.targetSectionId === 'archetype-edges' ||
                      st.targetSectionId === 'agency-connected-records') &&
                    dossier.relationships.length > 0
                      ? 'profile-relationships'
                      : st.targetSectionId;
                  return (
                    <a
                      key={st.label}
                      href={`#${resolvedTargetId}`}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        if (resolvedTargetId === 'profile-relationships') {
                          setActiveRoleFilter(st.filterRole ?? 'all');
                          setRelSearchText('');
                          setRelSubmittedQuery('');
                          setRelPage(1);
                        }
                        jumpToSectionById(resolvedTargetId);
                      }}
                      className="group block rounded-xl border border-[#dfe5dc] bg-white p-4 transition-colors hover:border-[#245c3a] hover:bg-[#fcfcf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2"
                    >
                      {body}
                    </a>
                  );
                }

                return (
                  <div
                    key={st.label}
                    className="rounded-xl border border-[#dfe5dc] bg-white p-4"
                  >
                    {body}
                  </div>
                );
              })}
            </section>
          )}

          {/* Full Executive Order Document Content & Extracted References */}
          {dossier.documentContent && (
            <ExecutiveOrderDocumentBlock
              content={dossier.documentContent}
              onOpenArchetype={onOpenArchetype}
            />
          )}

          {/* For Federal Agency profiles, surface evidence tables right below the linked metrics */}
          {dossier.archetype === 'federal-agency' &&
            dossier.tables.map((tbl) => (
              <DossierEvidenceTable key={`primary-${tbl.id}`} tbl={tbl} />
            ))}

          {/* Historical Lineage Stages (Agencies) */}
          {dossier.lineageStages && dossier.lineageStages.length > 0 && (
            <section
              id="agency-history"
              className="scroll-mt-24 rounded-xl border border-[#dfe5dc] bg-white p-6"
            >
              <div className="flex items-center gap-2">
                <Layers
                  className="h-4 w-4 text-[#245c3a]"
                  aria-hidden="true"
                />
                <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                  History &amp; Status
                </h2>
              </div>
              <ol className="mt-4 divide-y divide-[#edf1eb]">
                {dossier.lineageStages.map((stage, idx) => (
                  <li
                    key={`${stage.label}-${idx}`}
                    className="py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#1a211d]">
                        {stage.label}
                      </div>
                      {stage.detail && (
                        <div className="text-xs text-[#4f6055] mt-0.5">
                          {stage.detail}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-xs">
                      {stage.date && (
                        <span className="font-mono text-[#4f6055] tabular-nums">
                          {stage.date}
                        </span>
                      )}
                      <span
                        className={`font-semibold ${
                          stage.status === 'current'
                            ? 'text-[#245c3a]'
                            : 'text-muted'
                        }`}
                      >
                        {stage.status === 'current'
                          ? 'Current'
                          : stage.status === 'complete'
                            ? 'Recorded'
                            : 'Connected'}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Unified, server-paginated relationships section (reconciles 100% with hero KPI counts) */}
          {(dossier.relationships.length > 0 || (relPageData && relPageData.totalRelationships > 0)) && (
            <section
              id="profile-relationships"
              className="scroll-mt-24 rounded-xl border border-[#dfe5dc] bg-white overflow-hidden"
            >
              <div className="p-5 sm:p-6 border-b border-[#edf1eb]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                      {dossier.archetype === 'congressional-committee'
                        ? 'Committee members & connected records'
                        : 'Connected people & organizations'}
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">
                      Documented roles, former officials, memberships, and congressional testimony linked directly to this record—ranked with recent and active ties first.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
                    <span className="font-mono text-xs text-muted tabular-nums">
                      {relPageData ? (
                        relPageData.filteredTotal > 0 ? (
                          `Showing ${(relPageData.page - 1) * relPageData.pageSize + 1}–${Math.min(
                            relPageData.page * relPageData.pageSize,
                            relPageData.filteredTotal
                          )} of ${relPageData.filteredTotal.toLocaleString('en-US')}${
                            relPageData.filteredTotal < relPageData.totalRelationships
                              ? ` filtered (${relPageData.totalRelationships.toLocaleString('en-US')} total)`
                              : ' records'
                          }`
                        ) : (
                          `0 of ${relPageData.totalRelationships.toLocaleString('en-US')} records`
                        )
                      ) : (
                        `${dossier.relationships.length.toLocaleString('en-US')} records`
                      )}
                    </span>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setRelSubmittedQuery(relSearchText.trim());
                        setRelPage(1);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <div className="relative">
                        <label
                          htmlFor="filter-profile-relationships"
                          className="sr-only"
                        >
                          Search all connected people and organizations
                        </label>
                        <Search
                          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                          aria-hidden="true"
                        />
                        <input
                          id="filter-profile-relationships"
                          type="text"
                          value={relSearchText}
                          onChange={(e) => setRelSearchText(e.target.value)}
                          placeholder="Search all ties..."
                          className="max-w-full w-44 sm:w-52 rounded-md border border-input-border bg-[#fcfcf7] pl-8 pr-2.5 py-1.5 text-xs text-[#1a211d] placeholder:text-muted focus-visible:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]/30"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={relLoading}
                        className="rounded-md bg-[#245c3a] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1b472c] cursor-pointer"
                      >
                        Find
                      </button>
                      {(relSubmittedQuery || activeRoleFilter !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setRelSearchText('');
                            setRelSubmittedQuery('');
                            setActiveRoleFilter('all');
                            setRelPage(1);
                          }}
                          className="rounded-md border border-[#dfe5dc] bg-white px-2 py-1.5 text-xs font-medium text-[#4f6055] hover:border-[#245c3a] cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </form>
                  </div>
                </div>

                {roleFilterOptions.length > 2 && (
                  <div
                    role="group"
                    aria-label="Filter relationships by type"
                    className="mt-4 flex flex-wrap gap-1.5"
                  >
                    {roleFilterOptions.map((opt) => {
                      const isSelected = activeRoleFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setActiveRoleFilter(opt.id);
                            setRelPage(1);
                          }}
                          aria-pressed={isSelected}
                          className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer ${
                            isSelected
                              ? 'border-[#245c3a] bg-[#245c3a] text-white'
                              : 'border-[#dfe5dc] bg-[#fcfcf7] text-[#3a4a40] hover:border-[#245c3a] hover:text-[#1a211d]'
                          }`}
                        >
                          <span>{opt.label}</span>{' '}
                          <span
                            className={`font-mono text-xs tabular-nums ${
                              isSelected ? 'text-white/85' : 'text-muted'
                            }`}
                          >
                            ({opt.count.toLocaleString('en-US')})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#dfe5dc] bg-[#f3f6f1]/70 text-xs font-semibold uppercase tracking-wide text-[#4f6055]">
                      <th className="px-4 py-3">Connected person or organization</th>
                      <th className="px-4 py-3 sm:min-w-[168px]">Role</th>
                      <th className="px-4 py-3">Date &amp; context</th>
                      <th className="px-4 py-3">Role details</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y divide-[#edf1eb] ${relLoading ? 'opacity-60' : ''}`}>
                    {groupedRelationships.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-6 text-center text-xs text-muted"
                        >
                          {relLoading
                            ? 'Loading connected records...'
                            : 'No relationships match this search or role filter.'}
                        </td>
                      </tr>
                    ) : (
                      groupedRelationships.map((group, idx) => {
                        const isNomination = group.counterpartKind === 'nomination';
                        const nomLink = isNomination
                          ? composeOfficialSourceLink(group.counterpartId, 'nomination') ??
                            composeOfficialSourceLink(group.counterpartLabel, 'nomination')
                          : null;
                        const isMulti = group.totalRecords > 1;
                        const isExpanded = Boolean(expandedRelGroups[group.groupKey]);
                        const panelId = `rel-group-panel-${idx}`;
                        const cleanName = normalizeDisplayName(group.counterpartLabel);
                        const primaryEdge = activeRelationships.find(
                          (e) =>
                            e.subjectId === group.counterpartId ||
                            e.objectId === group.counterpartId
                        );
                        const contextualDate = isMulti
                          ? group.dateSummary
                          : primaryEdge
                            ? formatRelationshipDateContext({
                                relationshipType: primaryEdge.relationshipType,
                                validFrom: primaryEdge.validFrom,
                                validThrough: primaryEdge.validThrough,
                                isCurrent: primaryEdge.isCurrent,
                              })
                            : group.dateSummary;

                        return (
                          <Fragment key={group.groupKey}>
                            <tr
                              className={`transition-colors ${
                                isExpanded ? 'bg-[#f8faf7]' : 'hover:bg-[#fcfcf7]'
                              }`}
                            >
                              <td className="px-4 py-3 align-top font-medium text-[#1a211d]">
                                <div>
                                  {nomLink ? (
                                    <a
                                      href={nomLink.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={nomLink.label}
                                      className="inline-flex items-baseline gap-1 text-[#245c3a] underline decoration-[#245c3a]/40 underline-offset-2 hover:decoration-[#245c3a]"
                                    >
                                      <span>{cleanName}</span>
                                      <ExternalLink
                                        className="h-3 w-3 shrink-0 translate-y-[1px]"
                                        aria-hidden="true"
                                      />
                                    </a>
                                  ) : isNomination ? (
                                    <span>{cleanName}</span>
                                  ) : (
                                    <CivicLink
                                      text={cleanName}
                                      destination={
                                        mergedDestinations[group.counterpartId] ?? {
                                          kind: 'none',
                                        }
                                      }
                                      className="font-semibold text-[#1a211d] hover:text-[#245c3a]"
                                    />
                                  )}
                                </div>
                                {isMulti && (
                                  <button
                                    type="button"
                                    onClick={() => toggleRelGroup(group.groupKey)}
                                    aria-expanded={isExpanded}
                                    aria-controls={panelId}
                                    aria-label={`${
                                      isExpanded ? 'Hide' : 'Show'
                                    } ${group.totalRecords} underlying records for ${cleanName}`}
                                    className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#245c3a] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-xs cursor-pointer"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown
                                        className="h-3.5 w-3.5 shrink-0"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <ChevronRight
                                        className="h-3.5 w-3.5 shrink-0"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span className="font-mono tabular-nums">
                                      {group.totalRecords} records on this page
                                    </span>
                                  </button>
                                )}
                              </td>
                              <td className="px-4 py-3 align-top text-[#3a4a40]">
                                <div className="space-y-1.5">
                                  {group.roles.map((role) => (
                                    <div key={role.roleKey}>
                                      <div className="flex items-baseline gap-x-1.5 whitespace-nowrap">
                                        <span className="font-medium text-[#245c3a]">
                                          {role.roleLabel}
                                        </span>
                                        {role.count > 1 && (
                                          <span className="font-mono text-xs text-muted tabular-nums">
                                            ×{role.count}
                                          </span>
                                        )}
                                      </div>
                                      {role.sourceLabel && (
                                        <div
                                          title={role.reason}
                                          className="text-[11px] leading-snug text-[#64756a] whitespace-nowrap"
                                        >
                                          via {role.sourceLabel}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                  {group.conflictCount > 0 && (
                                    <div className="text-xs font-semibold text-[#8c3b23] whitespace-nowrap">
                                      {group.conflictCount === 1
                                        ? 'Data conflict flag'
                                        : `${group.conflictCount} data conflict flags`}
                                    </div>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3 align-top font-mono text-xs text-[#4f6055] tabular-nums whitespace-nowrap">
                                {contextualDate || group.dateSummary || 'Date not listed'}
                              </td>
                              <td className="px-4 py-3 align-top text-xs text-[#4f6055]">
                                <span>{group.detailSummary}</span>
                                {group.extraDetailCount > 0 && (
                                  <span className="ml-1.5 font-mono text-muted">
                                    +{group.extraDetailCount} more
                                  </span>
                                )}
                              </td>
                            </tr>
                            {isMulti && isExpanded && (
                              <tr id={panelId} className="bg-[#fcfcf7]">
                                <td colSpan={4} className="px-4 sm:px-6 py-3">
                                  <div className="border-l-2 border-[#245c3a]/35 pl-3.5 space-y-2">
                                    <div className="text-xs font-medium text-[#4f6055]">
                                      Recorded history for{' '}
                                      <span className="font-semibold text-[#1a211d]">
                                        {cleanName}
                                      </span>{' '}
                                      ({group.totalRecords} underlying{' '}
                                      {group.totalRecords === 1 ? 'record' : 'records'})
                                    </div>
                                    <ul className="divide-y divide-[#edf1eb]">
                                      {group.entries.map((entry) => (
                                        <li
                                          key={entry.key}
                                          className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 py-1.5 first:pt-0.5 last:pb-0 text-xs"
                                        >
                                          <span className="font-mono text-[#4f6055] tabular-nums sm:w-28 shrink-0">
                                            {entry.dateLabel}
                                          </span>
                                          <span className="font-medium text-[#245c3a] sm:w-48 shrink-0">
                                            {entry.roleLabel}
                                            {entry.count > 1 && (
                                              <span className="ml-1.5 font-mono text-muted tabular-nums">
                                                ×{entry.count}
                                              </span>
                                            )}
                                          </span>
                                          <span className="text-[#3a4a40] flex-1 min-w-0">
                                            {entry.detail}
                                            {entry.conflictCount > 0 && (
                                              <span className="ml-2 font-semibold text-[#8c3b23]">
                                                · Data conflict flag
                                              </span>
                                            )}
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {relPageData && relPageData.totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1eb] bg-[#fcfcf7] px-5 py-3 text-xs">
                  <span className="font-mono text-muted tabular-nums">
                    Page {relPageData.page} of{' '}
                    {relPageData.totalPages.toLocaleString('en-US')} (
                    {relPageData.filteredTotal.toLocaleString('en-US')} matching records)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={relPageData.page <= 1 || relLoading}
                      onClick={() => setRelPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-md border border-input-border bg-white px-3 py-1.5 font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Previous</span>
                    </button>
                    <button
                      type="button"
                      disabled={relPageData.page >= relPageData.totalPages || relLoading}
                      onClick={() =>
                        setRelPage((p) => Math.min(relPageData.totalPages, p + 1))
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-input-border bg-white px-3 py-1.5 font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Pre-Compiled Hub-Filtered 2-Hop Notable Connections (shown ONLY when ConnectionTracerBlock is not rendered to eliminate redundancy) */}
          {!dossier.inConnectionGraph &&
            dossier.notableTwoHopPaths &&
            dossier.notableTwoHopPaths.length > 0 && (
            <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#edf1eb]">
                <div>
                  <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                    Notable Two-Step Connections
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">
                    Pre-ranked indirect ties through shared people, PACs, or
                    organizations (filtering out broad super-hubs).
                  </p>
                </div>
                <span className="font-mono text-xs text-muted tabular-nums">
                  Top {dossier.notableTwoHopPaths.length} indirect links
                </span>
              </div>

              <div className="mt-4 divide-y divide-[#edf1eb]">
                {dossier.notableTwoHopPaths.map((path) => {
                  return (
                    <div
                      key={path.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded bg-[#e9f1ea] px-1.5 py-0.5 text-xs font-medium text-[#245c3a]">
                            {formatRelationshipLabel(
                              path.firstEdge.relationshipType
                            )}
                          </span>
                          <span className="text-muted">via</span>
                          <CivicLink
                            text={path.via.label}
                            destination={dossier.destinations?.[path.via.id] ?? { kind: 'none' }}
                            className="font-semibold text-[#1a211d]"
                          />
                          <span className="text-muted" aria-hidden="true">
                            →
                          </span>
                          <span className="rounded bg-[#eaf2f8] px-1.5 py-0.5 text-xs font-medium text-[#235070]">
                            {formatRelationshipLabel(
                              path.secondEdge.relationshipType
                            )}
                          </span>
                          {path.hasConflict && (
                            <span className="font-semibold text-[#8c3b23]">
                              · Data conflict flag
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-sm font-semibold text-[#1a211d]">
                          <CivicLink
                            text={path.target.label}
                            destination={dossier.destinations?.[path.target.id] ?? { kind: 'none' }}
                            className="font-semibold"
                          />
                          <span className="ml-2 font-mono text-xs font-normal text-muted tabular-nums">
                            ({path.target.degree}{' '}
                            {path.target.degree === 1 ? 'link' : 'links'})
                          </span>
                        </div>
                        {(path.firstEdge.roleDetail || path.secondEdge.roleDetail) && (
                          <p className="mt-0.5 text-xs text-[#4f6055] line-clamp-1">
                            {[path.firstEdge.roleDetail, path.secondEdge.roleDetail]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Inline Connection Tracer shown ONLY for records indexed in the entity relationship graph */}
          {dossier.inConnectionGraph && (
            <ConnectionTracerBlock
              sectionId="dossier-connection-tracer"
              anchorKey={dossier.graphNodeId ?? dossier.key}
              anchorLabel={dossier.title}
              suggestedTargets={dossier.notableTwoHopPaths?.map(
                (p) => p.target
              )}
              onOpenArchetype={onOpenArchetype}
            />
          )}

          {/* Structured Data Tables (rendered below graph blocks for non-agency archetypes, skipping duplicate archetype-edges) */}
          {dossier.archetype !== 'federal-agency' &&
            secondaryTables.map((tbl) => (
              <DossierEvidenceTable key={tbl.id} tbl={tbl} />
            ))}

          {/* Honest not-found or absence of supporting linked records when no exact matches exist */}
          {(dossier.notFound || !hasSupportingEvidence) && (
            <section
              aria-label={
                dossier.notFound
                  ? 'Record not found'
                  : 'Supporting records availability'
              }
              className="rounded-xl border border-[#dfe5dc] bg-[#fcfcf7] p-6"
            >
              <h2 className="font-editorial font-normal text-xl text-[#1a211d]">
                {dossier.notFound
                  ? `No matching ${dossier.archetypeLabel.toLowerCase()} record found`
                  : 'No linked records in this release'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#4f6055] max-w-2xl">
                {dossier.notFound
                  ? `The directory has no exact match for “${dossier.title}”. Search by name or another identifier.`
                  : 'The directory lists this record. Search its name to find related entries in other sources.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <ActionDestination
                  destination={{
                    kind: 'search',
                    query: dossier.suggestedSearchQuery ?? dossier.title,
                  }}
                  text={dossier.suggestedSearchQuery ?? dossier.title}
                />
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3.5 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{backLabel}</span>
                </button>
                {onOpenCatalogDrawer && dossier.ddkTables.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenCatalogDrawer(dossier)
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#245c3a] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1b472c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
                  >
                    <Database className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Inspect source tables</span>
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      ) : null}
    </main>
  );
}
