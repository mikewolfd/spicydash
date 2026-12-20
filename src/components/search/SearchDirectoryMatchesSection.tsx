import { ExternalLink } from 'lucide-react';
import type { EntityArchetypeId } from '../../types/navigation';
import type { LiveSearchMatch } from '../../types/entities';
import {
  formatDisplayRecordTitle,
  getArchetypeVisual,
} from '../../utils/dataTypeVisuals';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../../utils/destinationModel';
import { Button } from '../ui/Button';
import { FilterChip } from '../ui/FilterChip';
import { StatusBadge } from '../ui/StatusBadge';

export interface DirectoryMatchBucket {
  key: string;
  label: string;
  archetype: EntityArchetypeId;
  isIdentifier: boolean;
  matches: LiveSearchMatch[];
}

export interface SearchDirectoryMatchesSectionProps {
  liveMatches: LiveSearchMatch[];
  filteredLiveMatches: LiveSearchMatch[];
  paginatedLiveMatches: LiveSearchMatch[];
  totalDirectoryMatches: number;
  matchTypeBuckets: DirectoryMatchBucket[];
  activeTypeFilter: string;
  onSelectTypeFilter: (filterKey: string) => void;
  onShowMore: () => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
}

export function SearchDirectoryMatchesSection({
  liveMatches,
  filteredLiveMatches,
  paginatedLiveMatches,
  totalDirectoryMatches,
  matchTypeBuckets,
  activeTypeFilter,
  onSelectTypeFilter,
  onShowMore,
  onOpenArchetype,
}: SearchDirectoryMatchesSectionProps) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-editorial font-normal text-xl text-ink">
          Directory matches
        </h2>
        <span role="status" className="text-xs text-ink-muted tabular-nums">
          {activeTypeFilter === 'all' &&
          totalDirectoryMatches > paginatedLiveMatches.length
            ? `Showing ${paginatedLiveMatches.length} of ${totalDirectoryMatches.toLocaleString('en-US')} matches`
            : filteredLiveMatches.length > paginatedLiveMatches.length
              ? `Showing ${paginatedLiveMatches.length} of ${filteredLiveMatches.length} matches`
              : `${filteredLiveMatches.length} directory ${filteredLiveMatches.length === 1 ? 'match' : 'matches'}`}
        </span>
      </div>

      {matchTypeBuckets.length > 1 && (
        <div
          role="group"
          aria-label="Filter directory results by record type"
          className="mb-4 flex flex-wrap items-center gap-2"
        >
          <FilterChip
            label="All types"
            count={liveMatches.length}
            selected={activeTypeFilter === 'all'}
            onClick={() => onSelectTypeFilter('all')}
          />
          {matchTypeBuckets.map((bucket) => {
            const vis = getArchetypeVisual(bucket.archetype, {
              isIdentifier: bucket.isIdentifier,
            });
            const BucketIcon = vis.Icon;
            return (
              <FilterChip
                key={bucket.key}
                label={bucket.label}
                count={bucket.matches.length}
                selected={activeTypeFilter === bucket.key}
                onClick={() => onSelectTypeFilter(bucket.key)}
                icon={
                  <BucketIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                }
              />
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {paginatedLiveMatches.map((m, idx) => {
          const vis = getArchetypeVisual(m.archetype, {
            isIdentifier: Boolean(m.identifierMatched),
          });
          const TypeIcon = vis.Icon;
          const cardInner = (
            <>
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 min-w-0 text-ink-secondary">
                    <TypeIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="font-semibold truncate">
                      {m.archetypeLabel}
                    </span>
                  </span>
                  {m.conflictFlag && (
                    <StatusBadge tone="info">Source data flag</StatusBadge>
                  )}
                </div>
                <div className="mt-2 font-editorial text-lg text-ink group-hover:text-link leading-snug">
                  {formatDisplayRecordTitle(m.title)}
                </div>
                <div className="mt-1 text-xs text-ink-secondary">{m.subtitle}</div>
                {m.relatedLabel && m.relatedHref && (
                  <div className="mt-1.5 text-xs text-ink-muted">
                    {m.relatedLabel}
                  </div>
                )}
              </div>
              <div className="mt-3 pt-2 border-t border-line-subtle flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-link">
                  {m.externalUrl ? (
                    <>
                      <span>{m.externalLabel || 'Open official record'}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="sr-only"> (opens in new tab)</span>
                    </>
                  ) : (
                    <span>
                      {m.archetype === 'atlas-concept' ? 'Open topic' : 'Open profile'} →
                    </span>
                  )}
                </span>
              </div>
            </>
          );

          if (m.externalUrl) {
            return (
              <a
                key={`${m.archetype}-${m.key}-${idx}`}
                href={m.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex flex-col justify-between rounded-lg border border-line bg-card p-4 text-left transition-colors hover:border-accent-line hover:bg-subtle"
              >
                {cardInner}
              </a>
            );
          }

          const profileHref = buildDestinationHref({
            kind: 'archetype',
            archetype: m.archetype,
            key: m.key,
          });

          return (
            <a
              key={`${m.archetype}-${m.key}-${idx}`}
              href={profileHref}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onOpenArchetype(m.archetype, m.key);
              }}
              className="group flex flex-col justify-between rounded-lg border border-line bg-card p-4 text-left transition-colors hover:border-accent-line hover:bg-subtle"
            >
              {cardInner}
            </a>
          );
        })}
      </div>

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
