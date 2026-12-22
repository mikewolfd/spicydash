import { useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw, Search } from 'lucide-react';
import type { RoleFilterOption } from '../../hooks/useArchetypeDossier';
import { useIsPhone } from '../../hooks/useMediaQuery';
import type { CivicDestination } from '../../types/navigation';
import type {
  EntityRelationshipsPageResponse,
  GraphEdgeRecord,
} from '../../types/graph';
import type { LiveArchetypeDossier } from '../../types/entities';
import type { GroupedRelationship } from '../../utils/relationshipGrouping';
import { AsyncState } from '../ui/AsyncState';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ChipRow } from '../ui/ChipRow';
import { ControlRow, TextInput } from '../ui/ControlRow';
import { FilterChip } from '../ui/FilterChip';
import {
  DossierRelationshipGroupCard,
  DossierRelationshipGroupRow,
} from './DossierRelationshipGroupRow';

const PHONE_INITIAL_GROUPS = 4;
const DESKTOP_INITIAL_GROUPS = 6;

interface DossierRelationshipsSectionProps {
  dossier: LiveArchetypeDossier;
  relPageData: EntityRelationshipsPageResponse | null;
  relLoading: boolean;
  relSlow?: boolean;
  relError?: string | null;
  relRetryable?: boolean;
  onRetryRelationships?: () => void;
  activeRoleFilter: string;
  relSearchText: string;
  relSubmittedQuery: string;
  roleFilterOptions: RoleFilterOption[];
  activeRelationships: GraphEdgeRecord[];
  mergedDestinations: Record<string, CivicDestination>;
  groupedRelationships: GroupedRelationship[];
  expandedRelGroups: Record<string, boolean>;
  onSearchTextChange: (value: string) => void;
  onSubmitSearch: () => void;
  onResetFilters: () => void;
  onSelectRole: (roleId: string) => void;
  onToggleGroup: (groupKey: string) => void;
  onPageChange: (nextPage: number) => void;
  dataDateLabel?: string;
}

/** Label for the list's expand button. Entries are grouped, so it counts people, not records. */
function toggleGroupsLabel(
  showAll: boolean,
  initialLimit: number,
  totalGroups: number
): string {
  if (showAll) return `Show first ${initialLimit} people and organizations`;
  const hidden = totalGroups - initialLimit;
  return `Show ${hidden.toLocaleString('en-US')} more ${
    hidden === 1 ? 'person or organization' : 'people and organizations'
  }`;
}

/** Counts connection records (one per filing, role or term), not people. */
function describeRecordCount(
  page: EntityRelationshipsPageResponse | null,
  previewCount: number,
  loadFailed: boolean
): string {
  if (!page) {
    const preview = `Showing the first ${previewCount.toLocaleString('en-US')} connection ${
      previewCount === 1 ? 'record' : 'records'
    }`;
    return loadFailed ? `${preview} (full count unavailable)` : `${preview} while the rest load`;
  }
  const total = page.totalRelationships.toLocaleString('en-US');
  if (page.filteredTotal === 0) return `0 of ${total} connection records`;
  const matching = page.filteredTotal.toLocaleString('en-US');
  const shown = page.relationships.length;
  // Pages hold whole people and organizations, so only the server knows where a page starts.
  const range =
    page.firstRecord && page.lastRecord
      ? `${page.firstRecord.toLocaleString('en-US')}–${page.lastRecord.toLocaleString('en-US')}`
      : shown.toLocaleString('en-US');
  return page.filteredTotal < page.totalRelationships
    ? `Showing ${range} of ${matching} matching connection records (${total} total)`
    : `Showing ${range} of ${matching} connection records`;
}

/** "48 people and organizations, 132 connection records", or only the records without a group count. */
function describePageTotals(page: EntityRelationshipsPageResponse): string {
  const records = `${page.filteredTotal.toLocaleString('en-US')} connection ${
    page.filteredTotal === 1 ? 'record' : 'records'
  }`;
  if (!page.connectionTotal) return records;
  const parties = page.connectionTotal === 1 ? 'person or organization' : 'people and organizations';
  return `${page.connectionTotal.toLocaleString('en-US')} ${parties}, ${records}`;
}

interface RelationshipsListBodyProps {
  isPhone: boolean;
  relLoading: boolean;
  groupedRelationships: GroupedRelationship[];
  visibleGroups: GroupedRelationship[];
  initialLimit: number;
  showAllGroups: boolean;
  expandedRelGroups: Record<string, boolean>;
  activeRelationships: GraphEdgeRecord[];
  mergedDestinations: Record<string, CivicDestination>;
  onToggleGroup: (groupKey: string) => void;
  onToggleShowAllGroups: () => void;
}

function RelationshipsListBody({
  isPhone,
  relLoading,
  groupedRelationships,
  visibleGroups,
  initialLimit,
  showAllGroups,
  expandedRelGroups,
  activeRelationships,
  mergedDestinations,
  onToggleGroup,
  onToggleShowAllGroups,
}: RelationshipsListBodyProps) {
  if (isPhone) {
    return (
      <div className={relLoading ? 'opacity-70' : ''}>
        {groupedRelationships.length === 0 ? (
          <div className="px-4 py-6 text-center text-sm text-ink-muted">
            {relLoading
              ? 'Loading connected records...'
              : 'No relationships match this search or role filter.'}
          </div>
        ) : (
          <>
            <ul
              aria-label="Connected people and organizations"
              className="divide-y divide-line-subtle"
            >
              {visibleGroups.map((group, idx) => (
                <DossierRelationshipGroupCard
                  key={group.groupKey}
                  group={group}
                  idx={idx}
                  isExpanded={Boolean(expandedRelGroups[group.groupKey])}
                  onToggle={onToggleGroup}
                  activeRelationships={activeRelationships}
                  mergedDestinations={mergedDestinations}
                />
              ))}
            </ul>
            {groupedRelationships.length > initialLimit && (
              <div className="border-t border-line-subtle px-4 py-3 flex justify-center">
                <Button variant="secondary" onClick={onToggleShowAllGroups}>
                  {toggleGroupsLabel(showAllGroups, initialLimit, groupedRelationships.length)}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-sm">
        <thead>
          <tr className="border-b border-line bg-subtle text-xs font-semibold text-ink-secondary">
            <th scope="col" className="px-4 py-3">
              Connected person or organization
            </th>
            <th scope="col" className="px-4 py-3 min-w-44">
              Role
            </th>
            <th scope="col" className="px-4 py-3 whitespace-nowrap">
              Date and context
            </th>
            <th scope="col" className="px-4 py-3">
              Role details
            </th>
          </tr>
        </thead>
        <tbody
          className={`divide-y divide-line-subtle ${relLoading ? 'opacity-70' : ''}`}
        >
          {groupedRelationships.length === 0 ? (
            <tr>
              <td
                colSpan={4}
                className="px-4 py-6 text-center text-sm text-ink-muted"
              >
                {relLoading
                  ? 'Loading connected records...'
                  : 'No relationships match this search or role filter.'}
              </td>
            </tr>
          ) : (
            visibleGroups.map((group, idx) => (
              <DossierRelationshipGroupRow
                key={group.groupKey}
                group={group}
                idx={idx}
                isExpanded={Boolean(expandedRelGroups[group.groupKey])}
                onToggle={onToggleGroup}
                activeRelationships={activeRelationships}
                mergedDestinations={mergedDestinations}
              />
            ))
          )}
        </tbody>
      </table>
      {groupedRelationships.length > initialLimit && (
        <div className="border-t border-line-subtle px-4 py-3 flex justify-start">
          <Button variant="secondary" onClick={onToggleShowAllGroups}>
            {toggleGroupsLabel(showAllGroups, initialLimit, groupedRelationships.length)}
          </Button>
        </div>
      )}
    </div>
  );
}

export function DossierRelationshipsSection({
  dossier,
  relPageData,
  relLoading,
  relSlow = false,
  relError = null,
  relRetryable = true,
  onRetryRelationships,
  activeRoleFilter,
  relSearchText,
  relSubmittedQuery,
  roleFilterOptions,
  activeRelationships,
  mergedDestinations,
  groupedRelationships,
  expandedRelGroups,
  onSearchTextChange,
  onSubmitSearch,
  onResetFilters,
  onSelectRole,
  onToggleGroup,
  onPageChange,
  dataDateLabel,
}: DossierRelationshipsSectionProps) {
  const isPhone = useIsPhone();
  const [showAllGroups, setShowAllGroups] = useState(false);

  if (
    dossier.relationships.length === 0 &&
    (!relPageData || relPageData.totalRelationships === 0)
  ) {
    return null;
  }

  const initialLimit = isPhone ? PHONE_INITIAL_GROUPS : DESKTOP_INITIAL_GROUPS;
  const visibleGroups =
    showAllGroups || groupedRelationships.length <= initialLimit
      ? groupedRelationships
      : groupedRelationships.slice(0, initialLimit);

  const activeFilterCount =
    (relSubmittedQuery.trim() ? 1 : 0) + (activeRoleFilter !== 'all' ? 1 : 0);

  return (
    <Card
      as="section"
      id="profile-relationships"
      padding="none"
      className="scroll-mt-24 overflow-hidden"
    >
      <div className="p-4 sm:p-6 border-b border-line-subtle space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
          <div className="min-w-0 sm:flex-1">
            <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
              {dossier.archetype === 'congressional-committee'
                ? 'Committee members and connected records'
                : 'Connected people and organizations'}
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Documented roles, former officials, memberships, and congressional testimony linked directly to this record, ranked with recent and active ties first.
            </p>
          </div>
          <span className="text-xs text-ink-muted shrink-0">
            {describeRecordCount(relPageData, dossier.relationships.length, Boolean(relError))}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitSearch();
          }}
        >
          <ControlRow>
            <div className="relative flex-1 min-w-48 max-w-sm">
              <label
                htmlFor="filter-profile-relationships"
                className="sr-only"
              >
                Search all connected people and organizations
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <TextInput
                id="filter-profile-relationships"
                type="text"
                value={relSearchText}
                onChange={(e) => onSearchTextChange(e.target.value)}
                placeholder="Search all ties..."
                className="w-full pl-9 pr-3"
              />
            </div>
            <Button type="submit" variant="secondary" disabled={relLoading}>
              Find
            </Button>
            {activeFilterCount > 0 && (
              <>
                <span className="text-xs font-semibold text-link tabular-nums whitespace-nowrap">
                  {activeFilterCount} {activeFilterCount === 1 ? 'filter' : 'filters'} active
                </span>
                <Button variant="secondary" size="compact" onClick={onResetFilters}>
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Clear filters</span>
                </Button>
              </>
            )}
          </ControlRow>
        </form>

        {roleFilterOptions.length > 2 && (
          <ChipRow label="Filter relationships by type">
            {roleFilterOptions.map((opt) => (
              <FilterChip
                key={opt.id}
                label={opt.label}
                count={opt.count.toLocaleString('en-US')}
                selected={activeRoleFilter === opt.id}
                onClick={() => onSelectRole(opt.id)}
              />
            ))}
          </ChipRow>
        )}
      </div>

      {relSlow && !relError && (
        <div className="p-4 border-b border-line-subtle">
          <AsyncState kind="slow" subject="connected records" variant="rows" rows={2} />
        </div>
      )}

      {relError && (
        <div className="p-4 border-b border-line-subtle">
          <AsyncState
            kind="failed"
            subject="connected records"
            title="Could not update connected records"
            detail={relError}
            retryable={relRetryable}
            onRetry={onRetryRelationships}
            retryLabel="Retry"
            compact
          />
        </div>
      )}

      <RelationshipsListBody
        isPhone={isPhone}
        relLoading={relLoading}
        groupedRelationships={groupedRelationships}
        visibleGroups={visibleGroups}
        initialLimit={initialLimit}
        showAllGroups={showAllGroups}
        expandedRelGroups={expandedRelGroups}
        activeRelationships={activeRelationships}
        mergedDestinations={mergedDestinations}
        onToggleGroup={onToggleGroup}
        onToggleShowAllGroups={() => setShowAllGroups((v) => !v)}
      />

      {relPageData && relPageData.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle bg-paper px-4 sm:px-5 py-3 text-xs">
          <span className="text-ink-secondary">
            Page <span className="font-mono tabular-nums">{relPageData.page}</span>{' '}
            of{' '}
            <span className="font-mono tabular-nums">
              {relPageData.totalPages.toLocaleString('en-US')}
            </span>{' '}
            ({describePageTotals(relPageData)})
          </span>
          <ControlRow>
            <Button
              variant="secondary"
              disabled={relPageData.page <= 1 || relLoading}
              onClick={() => onPageChange(Math.max(1, relPageData.page - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Previous</span>
            </Button>
            <Button
              variant="secondary"
              disabled={relPageData.page >= relPageData.totalPages || relLoading}
              onClick={() =>
                onPageChange(
                  Math.min(relPageData.totalPages, relPageData.page + 1)
                )
              }
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Button>
          </ControlRow>
        </div>
      )}
      <p className="border-t border-line-subtle px-4 sm:px-5 py-2.5 font-sans text-xs text-ink-muted">
        Source: Public-record relationships{dataDateLabel ? ` · ${dataDateLabel}` : ''}
      </p>
    </Card>
  );
}
