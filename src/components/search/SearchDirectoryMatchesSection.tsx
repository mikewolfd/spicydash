import { lazy, type ReactNode, Suspense, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { EntityArchetypeId } from '../../types/navigation';
import type { LiveSearchMatch } from '../../types/entities';
import { formatDisplayRecordTitle, getArchetypeVisual } from '../../utils/dataTypeVisuals';
import { normalizeAliasKey } from '../../utils/searchIntelligence';
import { safeRecordTree } from '../../utils/entities/publicRecords';
import { pinnedResultKey } from '../../hooks/useProgressivePinnedResults';
import { Button } from '../ui/Button';
import { FilterChip } from '../ui/FilterChip';
import {
  CorporateRegistrationGroupCard,
  DirectoryMatchCard,
  isClearTopMatch,
  LobbyingOrgGroupCard,
  PrimaryWithGroupedSamCard,
} from './SearchResultCard';

export { isClearTopMatch };

const INITIAL_DESKTOP_TYPE_PILLS = 10;

const RelatedRecordsPanel = lazy(() =>
  import('./RelatedRecordsPanel').then((module) => ({ default: module.RelatedRecordsPanel }))
);

function relatedPanel(match: LiveSearchMatch, query: string, first: boolean) {
  if (!match.dataset || match.catalog === 'curated') return null;
  const code = query.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const autoExpand =
    first &&
    /\d/.test(query) &&
    Boolean(
      match.liveIdMatch ||
        match.identifierMatched ||
        [match.key, match.title].some(
          (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === code
        )
    );
  return (
    <Suspense fallback={<div className="min-h-11" />}>
      <RelatedRecordsPanel
        key={JSON.stringify([query, match.catalog, match.dataset, match.graphKey ?? match.key, autoExpand])}
        match={match}
        autoExpand={autoExpand}
      />
    </Suspense>
  );
}

export interface DirectoryMatchBucket {
  key: string;
  label: string;
  archetype: EntityArchetypeId;
  isIdentifier: boolean;
  matches: LiveSearchMatch[];
}

export type SearchSortOrder = 'relevance' | 'newest';

export interface SearchDirectoryMatchesSectionProps {
  query: string;
  liveMatches: LiveSearchMatch[];
  filteredLiveMatches: LiveSearchMatch[];
  paginatedLiveMatches: LiveSearchMatch[];
  totalDirectoryMatches: number;
  progressive?: boolean;
  newMatchCount?: number;
  onUpdate?: () => void;
  matchTypeBuckets: DirectoryMatchBucket[];
  activeTypeFilter: string;
  sortOrder?: SearchSortOrder;
  onChangeSortOrder?: (order: SearchSortOrder) => void;
  exactOnly?: boolean;
  onSelectTypeFilter: (filterKey: string) => void;
  onClearFilters?: () => void;
  onShowMore: () => void;
  onExpandCollapsedGroups?: () => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  facetFilters?: ReactNode;
  disableTopHighlight?: boolean;
  emptyFilteredMessage?: string;
  onClearFacetFilters?: () => void;
}

interface GroupedDisplayItem {
  groupKey: string;
  primary: LiveSearchMatch;
  members: LiveSearchMatch[];
  isCorporateGroup: boolean;
  isLobbyingGroup: boolean;
}

function isLobbyingFilingMatch(m: LiveSearchMatch): boolean {
  const ds = (m.dataset ?? '').toLowerCase();
  return (
    ds === 'lobbying-filings' ||
    ds === 'lobbying-activities' ||
    /^lobbying\s+(?:filing|activity)/i.test(m.archetypeLabel)
  );
}

export function groupDuplicateCorporateMatches(matches: LiveSearchMatch[]): GroupedDisplayItem[] {
  const result: GroupedDisplayItem[] = [];
  const corpGroupIndex = new Map<string, number>();
  const lobbyingGroupIndex = new Map<string, number>();

  for (const m of matches) {
    if (!safeRecordTree(m)) continue;
    if (isLobbyingFilingMatch(m)) {
      const normTitle = normalizeAliasKey(formatDisplayRecordTitle(m.title));
      if (normTitle) {
        const existingIdx = lobbyingGroupIndex.get(normTitle);
        if (existingIdx !== undefined) {
          result[existingIdx].members.push(m);
          result[existingIdx].isLobbyingGroup = true;
          continue;
        }
        lobbyingGroupIndex.set(normTitle, result.length);
        result.push({
          groupKey: `lda-group:${normTitle}`,
          primary: m,
          members: [m],
          isCorporateGroup: false,
          isLobbyingGroup: false,
        });
        continue;
      }
    }
    if (m.archetype === 'corporate-family' && !m.externalUrl) {
      const normTitle = normalizeAliasKey(formatDisplayRecordTitle(m.title));
      if (normTitle) {
        const existingIdx = corpGroupIndex.get(normTitle);
        if (existingIdx !== undefined) {
          result[existingIdx].members.push(m);
          result[existingIdx].isCorporateGroup = true;
          continue;
        }
        corpGroupIndex.set(normTitle, result.length);
        result.push({
          groupKey: `corp-group:${normTitle}`,
          primary: m,
          members: [m],
          isCorporateGroup: false,
          isLobbyingGroup: false,
        });
        continue;
      }
    }
    result.push({
      groupKey: `${m.archetype}:${m.key}`,
      primary: m,
      members: [m],
      isCorporateGroup: false,
      isLobbyingGroup: false,
    });
  }
  return result.map((item) =>
    item.isCorporateGroup ? { ...item, members: withRolledUpRegistrations(item.members) } : item
  );
}

/** Each member followed by the SAM.gov registrations that search rolled up under it. */
function withRolledUpRegistrations(members: LiveSearchMatch[]): LiveSearchMatch[] {
  const byRecord = new Map<string, LiveSearchMatch>();
  for (const member of members) {
    for (const record of [member, ...(member.groupedSamRegistrations ?? [])]) {
      const recordId = `${record.archetype}:${record.key}`;
      if (!byRecord.has(recordId)) byRecord.set(recordId, record);
    }
  }
  return [...byRecord.values()];
}

function renderDirectoryItem(
  item: GroupedDisplayItem,
  idx: number,
  props: {
    query: string;
    activeTypeFilter: string;
    disableTopHighlight: boolean;
    expandedGroups: Set<string>;
    toggleGroup: (key: string) => void;
    onExpandCollapsedGroups?: () => void;
    onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  }
) {
  const m = item.primary;
  const rank = idx + 1;
  const first = !props.disableTopHighlight && idx === 0 && props.activeTypeFilter === 'all';
  const related = relatedPanel(m, props.query, first);
  if (item.isLobbyingGroup) {
    return (
      <LobbyingOrgGroupCard
        key={`${item.groupKey}-${idx}`}
        groupKey={item.groupKey}
        primary={m}
        rank={rank}
        members={item.members}
        isExpanded={props.expandedGroups.has(item.groupKey)}
        onToggle={props.toggleGroup}
        onOpenArchetype={props.onOpenArchetype}
      />
    );
  }
  if (item.isCorporateGroup) {
    return (
      <CorporateRegistrationGroupCard
        key={`${item.groupKey}-${idx}`}
        groupKey={item.groupKey}
        primary={m}
        rank={rank}
        related={related}
        members={item.members}
        onExpandCollapsedGroups={props.onExpandCollapsedGroups}
        isExpanded={props.expandedGroups.has(item.groupKey)}
        onToggle={props.toggleGroup}
        onOpenArchetype={props.onOpenArchetype}
      />
    );
  }
  const groupedSams = m.groupedSamRegistrations ?? [];
  if (groupedSams.length > 0 && !m.externalUrl) {
    const samGroupKey = `sam-sub:${m.archetype}:${m.key}`;
    return (
      <PrimaryWithGroupedSamCard
        key={`${m.archetype}-${m.key}-${idx}`}
        primary={m}
        rank={rank}
        related={related}
        groupedSams={groupedSams}
        onExpandCollapsedGroups={props.onExpandCollapsedGroups}
        groupKey={samGroupKey}
        isExpanded={props.expandedGroups.has(samGroupKey)}
        onToggle={props.toggleGroup}
        onOpenArchetype={props.onOpenArchetype}
      />
    );
  }
  return (
    <DirectoryMatchCard
      key={`${pinnedResultKey(m)}-${idx}`}
      match={m}
      rank={rank}
      related={related}
      onExpandCollapsedGroups={props.onExpandCollapsedGroups}
      isTop={first && isClearTopMatch(m, props.query)}
      onOpenArchetype={props.onOpenArchetype}
    />
  );
}

export function SearchDirectoryMatchesSection({
  query,
  liveMatches,
  filteredLiveMatches,
  paginatedLiveMatches,
  totalDirectoryMatches,
  progressive = false,
  newMatchCount = 0,
  onUpdate,
  matchTypeBuckets,
  activeTypeFilter,
  sortOrder = 'relevance',
  onChangeSortOrder,
  exactOnly = false,
  onSelectTypeFilter,
  onClearFilters,
  onShowMore,
  onExpandCollapsedGroups,
  onOpenArchetype,
  facetFilters,
  disableTopHighlight = false,
  emptyFilteredMessage,
  onClearFacetFilters,
}: SearchDirectoryMatchesSectionProps) {
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());
  const [showAllTypes, setShowAllTypes] = useState(false);
  const displayItems = groupDuplicateCorporateMatches(paginatedLiveMatches);
  const activeFilterCount = (activeTypeFilter !== 'all' ? 1 : 0) + (exactOnly ? 1 : 0);
  const visibleBuckets = showAllTypes
    ? matchTypeBuckets
    : matchTypeBuckets.filter(
        (bucket, idx) => idx < INITIAL_DESKTOP_TYPE_PILLS || bucket.key === activeTypeFilter
      );
  const hiddenBucketCount = matchTypeBuckets.length - visibleBuckets.length;

  const toggleGroup = (groupKey: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-editorial font-normal text-lg leading-5 sm:text-xl text-ink">
          Matching records
        </h2>
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted tabular-nums">
          {onChangeSortOrder && (
            <div role="group" aria-label="Sort matching records" className="inline-flex items-center gap-1">
              <Button
                variant={sortOrder === 'relevance' ? 'secondary' : 'ghost'}
                size="compact"
                aria-pressed={sortOrder === 'relevance'}
                onClick={() => onChangeSortOrder('relevance')}
              >
                Best match
              </Button>
              <Button
                variant={sortOrder === 'newest' ? 'secondary' : 'ghost'}
                size="compact"
                aria-pressed={sortOrder === 'newest'}
                onClick={() => onChangeSortOrder('newest')}
              >
                Newest
              </Button>
            </div>
          )}
          <span role="status">
            {activeTypeFilter === 'all' && totalDirectoryMatches > paginatedLiveMatches.length
              ? `Showing ${paginatedLiveMatches.length} of ${totalDirectoryMatches.toLocaleString('en-US')} matches`
              : filteredLiveMatches.length > paginatedLiveMatches.length
                ? `Showing ${paginatedLiveMatches.length} of ${filteredLiveMatches.length} matches`
                : `${filteredLiveMatches.length} ${filteredLiveMatches.length === 1 ? 'record' : 'records'}`}
          </span>
        </div>
      </div>

      {newMatchCount > 0 && onUpdate && (
        <div className="sticky top-2 z-20 mb-3 flex justify-center">
          <button
            type="button"
            className="min-h-11 cursor-pointer whitespace-nowrap rounded-lg border border-accent-line bg-tint px-4 text-xs sm:text-sm font-semibold text-link shadow-xs hover:underline"
            onClick={onUpdate}
          >
            {newMatchCount} new {newMatchCount === 1 ? 'match' : 'matches'} — Update
          </button>
        </div>
      )}

      {matchTypeBuckets.length > (progressive ? 0 : 1) && (
        <div className="mb-4 space-y-2">
          {/* Wrap cleanly on all desktop widths so the rightmost filter pill never hard-clips. */}
          <div
            role="group"
            aria-label="Filter matching records by type"
            data-chip-row="true"
            className="flex flex-wrap items-center gap-2 py-1"
          >
            <FilterChip
              label="All types"
              count={liveMatches.length}
              selected={activeTypeFilter === 'all'}
              onClick={() => onSelectTypeFilter('all')}
            />
            {visibleBuckets.map((bucket) => {
              const BucketIcon = getArchetypeVisual(bucket.archetype, {
                isIdentifier: bucket.isIdentifier,
              }).Icon;
              return (
                <FilterChip
                  key={bucket.key}
                  label={bucket.label}
                  count={bucket.matches.length}
                  selected={activeTypeFilter === bucket.key}
                  onClick={() => onSelectTypeFilter(bucket.key)}
                  icon={<BucketIcon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                />
              );
            })}
            {hiddenBucketCount > 0 && (
              <Button variant="ghost" size="compact" onClick={() => setShowAllTypes(true)}>
                +{hiddenBucketCount} more
              </Button>
            )}
            {showAllTypes && matchTypeBuckets.length > INITIAL_DESKTOP_TYPE_PILLS && (
              <Button variant="ghost" size="compact" onClick={() => setShowAllTypes(false)}>
                Show fewer
              </Button>
            )}
          </div>
          {activeFilterCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-link tabular-nums whitespace-nowrap">
                {activeFilterCount} {activeFilterCount === 1 ? 'filter' : 'filters'} active
              </span>
              <Button
                variant="secondary"
                size="compact"
                onClick={() => {
                  onSelectTypeFilter('all');
                  onClearFilters?.();
                }}
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Clear filters</span>
              </Button>
            </div>
          )}
        </div>
      )}

      {facetFilters}

      {displayItems.length === 0 && emptyFilteredMessage ? (
        <div className="rounded-lg border border-line bg-card p-6 text-center text-sm text-ink-secondary">
          <p>{emptyFilteredMessage}</p>
          {(onClearFacetFilters ?? onClearFilters) && (
            <Button
              variant="secondary"
              size="compact"
              onClick={onClearFacetFilters ?? onClearFilters}
              className="mt-3"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Clear filters</span>
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {displayItems.map((item, idx) =>
            renderDirectoryItem(item, idx, {
              query,
              activeTypeFilter,
              disableTopHighlight,
              expandedGroups,
              toggleGroup,
              onExpandCollapsedGroups,
              onOpenArchetype,
            })
          )}
        </div>
      )}

      {filteredLiveMatches.length > paginatedLiveMatches.length && (
        <div className="mt-4 flex justify-start">
          <Button variant="secondary" onClick={onShowMore}>
            Show more matches (
            {filteredLiveMatches.length - paginatedLiveMatches.length} remaining)
          </Button>
        </div>
      )}
    </section>
  );
}
