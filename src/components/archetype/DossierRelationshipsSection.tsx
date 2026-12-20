import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { RoleFilterOption } from '../../hooks/useArchetypeDossier';
import type { CivicDestination } from '../../types/navigation';
import type {
  EntityRelationshipsPageResponse,
  GraphEdgeRecord,
} from '../../types/graph';
import type { LiveArchetypeDossier } from '../../types/entities';
import type { GroupedRelationship } from '../../utils/relationshipGrouping';
import { FilterChip } from '../ui/FilterChip';
import { DossierRelationshipGroupRow } from './DossierRelationshipGroupRow';

interface DossierRelationshipsSectionProps {
  dossier: LiveArchetypeDossier;
  relPageData: EntityRelationshipsPageResponse | null;
  relLoading: boolean;
  relError?: string | null;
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
}

export function DossierRelationshipsSection({
  dossier,
  relPageData,
  relLoading,
  relError = null,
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
}: DossierRelationshipsSectionProps) {
  if (
    dossier.relationships.length === 0 &&
    (!relPageData || relPageData.totalRelationships === 0)
  ) {
    return null;
  }

  return (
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
              Documented roles, former officials, memberships, and congressional
              testimony linked directly to this record—ranked with recent and
              active ties first.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
            <span className="font-mono text-xs text-muted tabular-nums">
              {relPageData
                ? relPageData.filteredTotal > 0
                  ? `Showing ${(relPageData.page - 1) * relPageData.pageSize + 1}–${Math.min(
                      relPageData.page * relPageData.pageSize,
                      relPageData.filteredTotal
                    )} of ${relPageData.filteredTotal.toLocaleString('en-US')}${
                      relPageData.filteredTotal < relPageData.totalRelationships
                        ? ` filtered (${relPageData.totalRelationships.toLocaleString('en-US')} total)`
                        : ' records'
                    }`
                  : `0 of ${relPageData.totalRelationships.toLocaleString('en-US')} records`
                : `${dossier.relationships.length.toLocaleString('en-US')} records`}
            </span>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSubmitSearch();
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
                  onChange={(e) => onSearchTextChange(e.target.value)}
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
                  onClick={onResetFilters}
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
            {roleFilterOptions.map((opt) => (
              <FilterChip
                key={opt.id}
                label={opt.label}
                count={opt.count.toLocaleString('en-US')}
                selected={activeRoleFilter === opt.id}
                onClick={() => onSelectRole(opt.id)}
                className="py-1 font-medium"
              />
            ))}
          </div>
        )}
      </div>

      {relError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6cbc6] bg-[#fdf5f3] px-5 py-3 text-xs text-[#6e2c18]"
        >
          <span>Could not update connected records: {relError}</span>
          {onRetryRelationships && (
            <button
              type="button"
              onClick={onRetryRelationships}
              className="rounded-md border border-[#8c3b23]/40 bg-white px-2.5 py-1 font-semibold text-[#6e2c18] hover:border-[#8c3b23] cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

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
          <tbody
            className={`divide-y divide-[#edf1eb] ${relLoading ? 'opacity-60' : ''}`}
          >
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
              groupedRelationships.map((group, idx) => (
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
      </div>

      {relPageData && relPageData.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1eb] bg-[#fcfcf7] px-5 py-3 text-xs">
          <span className="font-mono text-muted tabular-nums">
            Page {relPageData.page} of{' '}
            {relPageData.totalPages.toLocaleString('en-US')} (
            {relPageData.filteredTotal.toLocaleString('en-US')} matching
            records)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={relPageData.page <= 1 || relLoading}
              onClick={() => onPageChange(Math.max(1, relPageData.page - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-input-border bg-white px-3 py-1.5 font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={relPageData.page >= relPageData.totalPages || relLoading}
              onClick={() =>
                onPageChange(
                  Math.min(relPageData.totalPages, relPageData.page + 1)
                )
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
  );
}
