import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink as ExternalLinkIcon, RotateCcw } from 'lucide-react';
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
import { normalizeAliasKey } from '../../utils/searchIntelligence';
import { Button } from '../ui/Button';
import { ExternalLink } from '../ui/ExternalLink';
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
  exactOnly?: boolean;
  onSelectTypeFilter: (filterKey: string) => void;
  onClearFilters?: () => void;
  onShowMore: () => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
}

interface GroupedDisplayItem {
  groupKey: string;
  primary: LiveSearchMatch;
  members: LiveSearchMatch[];
  isCorporateGroup: boolean;
}

export function groupDuplicateCorporateMatches(matches: LiveSearchMatch[]): GroupedDisplayItem[] {
  const result: GroupedDisplayItem[] = [];
  const corpGroupIndex = new Map<string, number>();

  for (const m of matches) {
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
        });
        continue;
      }
    }
    result.push({
      groupKey: `${m.archetype}:${m.key}`,
      primary: m,
      members: [m],
      isCorporateGroup: false,
    });
  }
  return result;
}

interface CorporateRegistrationGroupCardProps {
  groupKey: string;
  primary: LiveSearchMatch;
  members: LiveSearchMatch[];
  isExpanded: boolean;
  onToggle: (groupKey: string) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
}

function CorporateRegistrationGroupCard({
  groupKey,
  primary,
  members,
  isExpanded,
  onToggle,
  onOpenArchetype,
}: CorporateRegistrationGroupCardProps) {
  const vis = getArchetypeVisual(primary.archetype, {
    isIdentifier: Boolean(primary.identifierMatched),
  });
  const TypeIcon = vis.Icon;
  const displayTitle = formatDisplayRecordTitle(primary.title);

  return (
    <div className="flex flex-col justify-between rounded-lg border border-line bg-card p-4 text-left">
      <div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 min-w-0 text-ink-secondary">
            <TypeIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold truncate">{primary.archetypeLabel}</span>
          </span>
          <StatusBadge tone="info">{members.length} registrations</StatusBadge>
        </div>
        <div className="mt-2 font-editorial text-lg text-ink leading-snug">
          {displayTitle}
        </div>
        <div className="mt-1 text-xs text-ink-secondary">
          {members.length} separate registrations share this name (not confirmed as the same legal entity).
        </div>
      </div>

      {isExpanded && (
        <ul className="mt-3 space-y-2 border-t border-line-subtle pt-3">
          {members.map((reg) => {
            const regHref = buildDestinationHref({
              kind: 'archetype',
              archetype: reg.archetype,
              key: reg.key,
            });
            return (
              <li key={`${reg.archetype}:${reg.key}`}>
                <a
                  href={regHref}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onOpenArchetype(reg.archetype, reg.key, formatDisplayRecordTitle(reg.title));
                  }}
                  className="block rounded-md border border-line-subtle bg-subtle px-2.5 py-2 text-xs hover:border-accent-line"
                >
                  <div className="font-semibold text-link">Open registration →</div>
                  <div className="mt-0.5 text-ink-secondary">{reg.subtitle}</div>
                </a>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-3 pt-2 border-t border-line-subtle flex items-center justify-between text-xs">
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => onToggle(groupKey)}
          className="inline-flex min-h-11 sm:min-h-6 items-center gap-1 font-semibold text-link hover:underline cursor-pointer"
        >
          <span>
            {isExpanded ? 'Hide registrations' : `View all ${members.length} registrations`}
          </span>
          {isExpanded ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}

interface PrimaryWithGroupedSamCardProps {
  primary: LiveSearchMatch;
  groupedSams: LiveSearchMatch[];
  groupKey: string;
  isExpanded: boolean;
  onToggle: (groupKey: string) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
}

function PrimaryWithGroupedSamCard({
  primary,
  groupedSams,
  groupKey,
  isExpanded,
  onToggle,
  onOpenArchetype,
}: PrimaryWithGroupedSamCardProps) {
  const vis = getArchetypeVisual(primary.archetype, {
    isIdentifier: Boolean(primary.identifierMatched),
  });
  const TypeIcon = vis.Icon;
  const displayTitle = formatDisplayRecordTitle(primary.title);
  const profileHref = buildDestinationHref({
    kind: 'archetype',
    archetype: primary.archetype,
    key: primary.key,
  });
  const regNoun = groupedSams.length === 1 ? 'registration' : 'registrations';

  return (
    <div
      data-record-class={primary.archetype}
      className="flex flex-col justify-between rounded-lg border border-line bg-card p-4 text-left"
    >
      <a
        href={profileHref}
        onClick={(e) => {
          if (!isPlainLeftClick(e)) return;
          e.preventDefault();
          onOpenArchetype(primary.archetype, primary.key, displayTitle);
        }}
        className="group block"
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 min-w-0 text-ink-secondary">
            <TypeIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold truncate">{primary.archetypeLabel}</span>
          </span>
          <StatusBadge tone="info">+{groupedSams.length} SAM.gov {regNoun}</StatusBadge>
        </div>
        <div className="mt-2 font-editorial text-lg text-ink group-hover:text-link leading-snug">
          {displayTitle}
        </div>
        <div className="mt-1 text-xs text-ink-secondary">{primary.subtitle}</div>
      </a>

      {isExpanded && (
        <ul className="mt-3 space-y-2 border-t border-line-subtle pt-3">
          {groupedSams.map((reg) => {
            const regHref = buildDestinationHref({
              kind: 'archetype',
              archetype: reg.archetype,
              key: reg.key,
            });
            return (
              <li key={`${reg.archetype}:${reg.key}`}>
                <a
                  href={regHref}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onOpenArchetype(reg.archetype, reg.key, formatDisplayRecordTitle(reg.title));
                  }}
                  className="block rounded-md border border-line-subtle bg-subtle px-2.5 py-2 text-xs hover:border-accent-line"
                >
                  <div className="font-semibold text-link">Open SAM.gov registration →</div>
                  <div className="mt-0.5 text-ink-secondary">{reg.subtitle}</div>
                </a>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-3 pt-2 border-t border-line-subtle flex flex-wrap items-center justify-between gap-2 text-xs">
        <a
          href={profileHref}
          onClick={(e) => {
            if (!isPlainLeftClick(e)) return;
            e.preventDefault();
            onOpenArchetype(primary.archetype, primary.key, displayTitle);
          }}
          className="inline-flex min-h-11 sm:min-h-6 items-center gap-1 font-semibold text-link hover:underline"
        >
          <span>Open profile →</span>
        </a>
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => onToggle(groupKey)}
          className="inline-flex min-h-11 sm:min-h-6 items-center gap-1 font-medium text-ink-secondary hover:text-link cursor-pointer"
        >
          <span>
            {isExpanded ? 'Hide SAM.gov registrations' : `+${groupedSams.length} SAM.gov ${regNoun}`}
          </span>
          {isExpanded ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}

export function SearchDirectoryMatchesSection({
  liveMatches,
  filteredLiveMatches,
  paginatedLiveMatches,
  totalDirectoryMatches,
  matchTypeBuckets,
  activeTypeFilter,
  exactOnly = false,
  onSelectTypeFilter,
  onClearFilters,
  onShowMore,
  onOpenArchetype,
}: SearchDirectoryMatchesSectionProps) {
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());
  const displayItems = groupDuplicateCorporateMatches(paginatedLiveMatches);
  const activeFilterCount = (activeTypeFilter !== 'all' ? 1 : 0) + (exactOnly ? 1 : 0);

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
          {activeFilterCount > 0 && (
            <>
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
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 items-start">
        {displayItems.map((item, idx) => {
          const m = item.primary;
          const vis = getArchetypeVisual(m.archetype, {
            isIdentifier: Boolean(m.identifierMatched),
          });
          const TypeIcon = vis.Icon;

          if (item.isCorporateGroup) {
            return (
              <CorporateRegistrationGroupCard
                key={`${item.groupKey}-${idx}`}
                groupKey={item.groupKey}
                primary={m}
                members={item.members}
                isExpanded={expandedGroups.has(item.groupKey)}
                onToggle={toggleGroup}
                onOpenArchetype={onOpenArchetype}
              />
            );
          }

          const displayTitle = formatDisplayRecordTitle(m.title);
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
                    <StatusBadge tone="info">Source disagreement</StatusBadge>
                  )}
                </div>
                <div className="mt-2 font-editorial text-lg text-ink group-hover:text-link leading-snug">
                  {displayTitle}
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
                      <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
              <ExternalLink
                key={`${m.archetype}-${m.key}-${idx}`}
                href={m.externalUrl}
                variant="plain"
                hideIcon
                className="group flex flex-col justify-between rounded-lg border border-line bg-card p-4 text-left transition-colors hover:border-accent-line hover:bg-subtle"
              >
                {cardInner}
              </ExternalLink>
            );
          }

          const profileHref = buildDestinationHref({
            kind: 'archetype',
            archetype: m.archetype,
            key: m.key,
          });
          const groupedSams = m.groupedSamRegistrations ?? [];
          if (groupedSams.length > 0) {
            const samGroupKey = `sam-sub:${m.archetype}:${m.key}`;
            return (
              <PrimaryWithGroupedSamCard
                key={`${m.archetype}-${m.key}-${idx}`}
                primary={m}
                groupedSams={groupedSams}
                groupKey={samGroupKey}
                isExpanded={expandedGroups.has(samGroupKey)}
                onToggle={toggleGroup}
                onOpenArchetype={onOpenArchetype}
              />
            );
          }

          return (
            <a
              key={`${m.archetype}-${m.key}-${idx}`}
              href={profileHref}
              data-record-class={m.archetype}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onOpenArchetype(m.archetype, m.key, displayTitle);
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
