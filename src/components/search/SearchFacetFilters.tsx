import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { FacetTarget } from '../../hooks/useSearchFacets';
import type {
  DdkFacetField,
  DdkFacetFilters,
} from '../../utils/ddkFacetsClient';
import { Button } from '../ui/Button';
import { ChipRow } from '../ui/ChipRow';
import { FilterChip } from '../ui/FilterChip';
import { Notice } from '../ui/Notice';

const MAX_FACET_FIELDS = 4;
const INITIAL_VALUES_PER_FIELD = 8;

export interface SearchFacetFiltersProps {
  target: FacetTarget | null;
  facets: readonly DdkFacetField[];
  countsTruncated?: boolean;
  unavailableShards?: number;
  facetsStale?: boolean;
  selectedFilters: DdkFacetFilters;
  loadingFiltered: boolean;
  filteredDegraded?: boolean;
  filterError: string | null;
  onToggleFilter: (field: string, value: string) => void;
  onClearFilters: () => void;
}

function visibleFacetFields(
  facets: readonly DdkFacetField[],
  selectedFilters: DdkFacetFilters
): DdkFacetField[] {
  const fields: DdkFacetField[] = [];
  for (const field of facets) {
    const selected = new Set(selectedFilters[field.field] ?? []);
    const relevant = field.values.filter((entry) => entry.count > 0 || selected.has(entry.value));
    if (relevant.length === 0) continue;
    fields.push({ ...field, values: relevant });
    if (fields.length >= MAX_FACET_FIELDS) break;
  }
  return fields;
}

export function SearchFacetFilters({
  target,
  facets,
  countsTruncated = false,
  unavailableShards,
  facetsStale = false,
  selectedFilters,
  loadingFiltered,
  filteredDegraded = false,
  filterError,
  onToggleFilter,
  onClearFilters,
}: SearchFacetFiltersProps) {
  const targetKey = target ? `${target.catalogId}:${target.dataset}` : '';
  const [expandedState, setExpandedState] = useState<{ key: string; fields: ReadonlySet<string> }>(() => ({
    key: targetKey,
    fields: new Set(),
  }));
  const expandedFields = expandedState.key === targetKey ? expandedState.fields : new Set<string>();
  const fields = visibleFacetFields(facets, selectedFilters);
  const selectedCount = Object.values(selectedFilters).reduce((sum, list) => sum + list.length, 0);

  if (!target || (fields.length === 0 && selectedCount === 0)) return null;

  const toggleExpand = (fieldName: string) => {
    setExpandedState((prev) => {
      const next = new Set(prev.key === targetKey ? prev.fields : []);
      if (next.has(fieldName)) next.delete(fieldName);
      else next.add(fieldName);
      return { key: targetKey, fields: next };
    });
  };

  const countNotice =
    unavailableShards !== undefined && unavailableShards > 0
      ? 'Some parts of this source could not be counted, so these filter counts are incomplete.'
      : countsTruncated
        ? 'Counts reflect the top matching records, not every record in this source.'
        : null;

  return (
    <div className="mb-4 rounded-lg border border-line bg-subtle p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-ink-secondary">
          Narrow {target.sourceLabel} results
        </div>
        {selectedCount > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-link tabular-nums whitespace-nowrap">
              {selectedCount} {selectedCount === 1 ? 'filter' : 'filters'} active
            </span>
            <Button variant="secondary" size="compact" onClick={onClearFilters}>
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Clear filters</span>
            </Button>
          </div>
        )}
      </div>

      {countNotice && <p className="text-xs text-ink-muted">{countNotice}</p>}
      {facetsStale && (
        <p role="status" className="text-xs text-ink-muted">
          Could not update filter counts right now.
        </p>
      )}

      {fields.map((field) => {
        const selected = new Set(selectedFilters[field.field] ?? []);
        const isExpanded = expandedFields.has(field.field);
        const visibleValues = isExpanded
          ? field.values
          : field.values.filter((entry, idx) => idx < INITIAL_VALUES_PER_FIELD || selected.has(entry.value));
        const hiddenCount = field.values.length - visibleValues.length;

        return (
          <div key={field.field} className="space-y-1">
            <div className="text-xs text-ink-muted">{field.label}</div>
            <ChipRow label={`Filter ${target.sourceLabel} by ${field.label}`}>
              {visibleValues.map((entry) => {
                const isSelected = selected.has(entry.value);
                return (
                  <FilterChip
                    key={`${field.field}:${entry.value}`}
                    label={entry.label}
                    count={facetsStale ? undefined : entry.count}
                    selected={isSelected}
                    variant="tint"
                    onClick={() => onToggleFilter(field.field, entry.value)}
                  />
                );
              })}
              {hiddenCount > 0 && (
                <Button variant="ghost" size="compact" onClick={() => toggleExpand(field.field)}>
                  +{hiddenCount} more
                </Button>
              )}
              {isExpanded && field.values.length > INITIAL_VALUES_PER_FIELD && (
                <Button variant="ghost" size="compact" onClick={() => toggleExpand(field.field)}>
                  Show fewer
                </Button>
              )}
            </ChipRow>
          </div>
        );
      })}

      {loadingFiltered && (
        <p role="status" className="text-xs text-ink-secondary">
          Updating filtered records…
        </p>
      )}
      {filterError && <Notice tone="info">{filterError}</Notice>}
      {filteredDegraded && !filterError && (
        <Notice tone="info">Some matching records from this source could not be loaded completely.</Notice>
      )}
    </div>
  );
}
