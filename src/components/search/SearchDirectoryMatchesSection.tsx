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
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[#245c3a]">
          Directory matches
        </h2>
        <span role="status" className="font-mono text-xs text-muted tabular-nums">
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
          <button
            type="button"
            aria-pressed={activeTypeFilter === 'all'}
            onClick={() => onSelectTypeFilter('all')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTypeFilter === 'all'
                ? 'border-[#1a211d] bg-[#1a211d] text-white'
                : 'border-[#dfe5dc] bg-white text-[#4f6055] hover:border-input-border hover:text-[#1a211d]'
            }`}
          >
            <span>All types</span>
            <span
              className={`font-mono text-xs tabular-nums ${
                activeTypeFilter === 'all' ? 'text-white/80' : 'text-muted'
              }`}
            >
              {liveMatches.length}
            </span>
          </button>
          {matchTypeBuckets.map((bucket) => {
            const vis = getArchetypeVisual(bucket.archetype, {
              isIdentifier: bucket.isIdentifier,
            });
            const BucketIcon = vis.Icon;
            const active = activeTypeFilter === bucket.key;
            return (
              <button
                key={bucket.key}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectTypeFilter(bucket.key)}
                style={
                  active
                    ? {
                        borderColor: vis.accentHex,
                        backgroundColor: vis.accentHex,
                        color: '#ffffff',
                      }
                    : {
                        borderColor: vis.borderHex,
                        backgroundColor: '#ffffff',
                        color: vis.textHex,
                      }
                }
                className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer hover:opacity-95"
              >
                <BucketIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{bucket.label}</span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    active ? 'text-white/80' : 'opacity-70'
                  }`}
                >
                  {bucket.matches.length}
                </span>
              </button>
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
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span
                      style={{
                        backgroundColor: vis.bgHex,
                        color: vis.textHex,
                        borderColor: vis.borderHex,
                      }}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                      aria-hidden="true"
                    >
                      <TypeIcon className="h-3.5 w-3.5" />
                    </span>
                    <span
                      style={{ color: vis.textHex }}
                      className="font-semibold truncate"
                    >
                      {m.archetypeLabel}
                    </span>
                  </span>
                  {m.conflictFlag && (
                    <span className="font-semibold text-[#8c3b23] shrink-0">
                      Data conflict flag
                    </span>
                  )}
                </div>
                <div className="mt-2 font-editorial text-lg text-[#1a211d] group-hover:text-[#245c3a] leading-snug">
                  {formatDisplayRecordTitle(m.title)}
                </div>
                <div className="mt-1 text-xs text-[#4f6055]">{m.subtitle}</div>
              </div>
              <div className="mt-3 pt-2 border-t border-[#edf1eb] flex items-center justify-between text-xs">
                <span
                  style={{ color: vis.textHex }}
                  className="inline-flex items-center gap-1 font-semibold"
                >
                  {m.externalUrl ? (
                    <>
                      <span>{m.externalLabel || 'Open official record'}</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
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
                style={{ borderTopColor: vis.accentHex }}
                className="group flex flex-col justify-between rounded-xl border border-[#dfe5dc] border-t-[3px] bg-white p-4 text-left transition-colors hover:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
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
              style={{ borderTopColor: vis.accentHex }}
              className="group flex flex-col justify-between rounded-xl border border-[#dfe5dc] border-t-[3px] bg-white p-4 text-left transition-colors hover:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
            >
              {cardInner}
            </a>
          );
        })}
      </div>

      {filteredLiveMatches.length > paginatedLiveMatches.length && (
        <div className="mt-4 flex justify-start">
          <button
            type="button"
            onClick={onShowMore}
            className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-4 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] cursor-pointer"
          >
            <span>
              Show more matches ({filteredLiveMatches.length - paginatedLiveMatches.length} remaining)
            </span>
          </button>
        </div>
      )}
    </section>
  );
}
