import { safeRecordTree } from '../../utils/entities/publicRecords';
import { RecordCredits } from '../ui/RecordEvidence';
import { lazy, type ReactNode, Suspense, useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink as ExternalLinkIcon, RotateCcw } from 'lucide-react';
import type { EntityArchetypeId } from '../../types/navigation';
import type { LiveSearchMatch } from '../../types/entities';
import type { DdkSearchMatch } from '../../utils/ddkSearchMerge';
import {
  formatDisplayRecordTitle,
  getArchetypeVisual,
} from '../../utils/dataTypeVisuals';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../../utils/destinationModel';
import { normalizeAliasKey } from '../../utils/searchIntelligence';
import { normalizeSearchText, TEXT_ONLY_MATCH } from '../../utils/searchMatching';
import { isStructuredSearchCode } from '../../utils/searchQuery';
import { classifySearchResultKind, trackResultClick } from '../../utils/telemetry';
import { pinnedResultKey } from '../../hooks/useProgressivePinnedResults';
import { Button } from '../ui/Button';
import { ChipRow } from '../ui/ChipRow';
import { ExternalLink } from '../ui/ExternalLink';
import { FilterChip } from '../ui/FilterChip';
import { StatusBadge } from '../ui/StatusBadge';
import { TitleText } from '../ui/TitleText';

const RelatedRecordsPanel = lazy(() =>
  import('./RelatedRecordsPanel').then((module) => ({ default: module.RelatedRecordsPanel }))
);

function relatedPanel(match: LiveSearchMatch, query: string, first: boolean) {
  if (!match.dataset || match.catalog === 'curated') return null;
  const code = normalizeSearchText(query);
  const autoExpand = first && isStructuredSearchCode(query) && Boolean(
    match.liveIdMatch || match.identifierMatched || [match.key, match.title].some((value) => normalizeSearchText(value) === code)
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
}

export function groupDuplicateCorporateMatches(matches: LiveSearchMatch[]): GroupedDisplayItem[] {
  const result: GroupedDisplayItem[] = [];
  const corpGroupIndex = new Map<string, number>();

  for (const m of matches) {
    if (!safeRecordTree(m)) continue;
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

function recordDirectoryResultClick(match: LiveSearchMatch, rank: number): void {
  trackResultClick({
    surface: 'search',
    route_template: '/#/search',
    result_kind: classifySearchResultKind(match.archetype),
    item_id: `${match.archetype}/${match.key}`,
    rank,
  });
}

interface CorporateRegistrationGroupCardProps {
  related?: ReactNode;
  groupKey: string;
  primary: LiveSearchMatch;
  members: LiveSearchMatch[];
  rank: number;
  isExpanded: boolean;
  onToggle: (groupKey: string) => void;
  onExpandCollapsedGroups?: () => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
}

function CorporateRegistrationGroupCard({
  related,
  groupKey,
  primary,
  members,
  rank,
  isExpanded,
  onToggle,
  onExpandCollapsedGroups,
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
          <TitleText text={displayTitle} />
        </div>
        <div className="mt-1 text-xs text-ink-secondary">
          {members.length} separate registrations share this name (not confirmed as the same legal entity).
        </div>
        <MatchReason match={primary} />
      </div>
      <RelatedEditions match={primary} onExpand={onExpandCollapsedGroups} />
      {related}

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
                    recordDirectoryResultClick(reg, rank);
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

/** Why a record is in the results, so an unexpected name is not a mystery. */
function MatchReason({ match }: { match: LiveSearchMatch }) {
  const reason = match.matchReason ?? match.aliasNote;
  if (!reason) return null;
  return (
    <div data-match-reason="true" className="mt-1 text-xs text-ink-muted">
      Why it matched: {reason}
    </div>
  );
}

/** Link to a match's counterpart, such as the bill that enacted a law. */
function RelatedRecordLink({ match }: { match: LiveSearchMatch }) {
  if (!match.relatedLabel || !match.relatedHref) return null;
  return (
    <a
      href={match.relatedHref}
      className="inline-flex min-h-11 sm:min-h-6 items-center text-xs font-semibold text-link hover:underline underline-offset-2"
    >
      {match.relatedLabel}
    </a>
  );
}

function RelatedEditions({ match, onExpand }: { match: LiveSearchMatch; onExpand?: () => void }) {
  const count = match.duplicateCount ?? 0;
  if (!onExpand || count <= 0) return null;
  const noun = count === 1 ? 'edition' : 'editions';
  const label = `+${count}${match.collapsedCountIsLowerBound ? '+' : ''} related ${noun}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <StatusBadge>
        <span aria-hidden="true">{label}</span>
        <span className="sr-only">{match.collapsedCountIsLowerBound ? 'At least ' : ''}{count} related {noun}</span>
      </StatusBadge>
      <button
        type="button"
        onClick={onExpand}
        className="min-h-11 sm:min-h-6 font-semibold text-link hover:underline cursor-pointer"
      >
        Show all editions
      </button>
    </div>
  );
}

const MATCH_CARD_CLASS =
  'group flex flex-col justify-between rounded-lg border border-line bg-card p-4 text-left transition-colors hover:border-accent-line hover:bg-subtle';
const TOP_MATCH_FRAME_CLASS = 'md:col-span-2 lg:col-span-3 border-accent-line bg-tint';
const TOP_MATCH_CARD_CLASS = `group flex flex-col justify-between rounded-lg border p-5 text-left ${TOP_MATCH_FRAME_CLASS}`;
const MATCH_CARD_BODY_CLASS =
  'group flex flex-col justify-between rounded-t-lg p-4 text-left transition-colors hover:bg-subtle';

/**
 * Whether the first record is plainly what was asked for: found by its ID or another name,
 * or named with every word typed. A name found only in the text of the records is no proof, so
 * "Schumer" doesn't put a campaign group from 1998 above the senator. A looser first match gets no special place.
 */
export function isClearTopMatch(match: LiveSearchMatch, query: string): boolean {
  if (match.liveIdMatch || match.identifierMatched || match.aliasNote) return true;
  const normQuery = normalizeSearchText(query);
  if (normQuery && [match.title, match.key].some((name) => normalizeSearchText(name) === normQuery)) return true;
  if (match.matchReason === TEXT_ONLY_MATCH) return false;
  const titleWords = new Set(normalizeSearchText(match.title).split(' '));
  const queryWords = normQuery.split(' ').filter(Boolean);
  return queryWords.length > 0 && queryWords.every((word) => titleWords.has(word));
}

const STAGE_LABELS = new Map([
  ['final', 'Final Rule'], ['finalrule', 'Final Rule'],
  ['proposed', 'Proposed Rule'], ['proposedrule', 'Proposed Rule'],
  ['withdrawn', 'Withdrawn'], ['correction', 'Correction'], ['notice', 'Notice'],
  ['statute', 'Statute'], ['cfr', 'CFR'],
]);

function RecordDetails({ match }: { match: DdkSearchMatch }) {
  const stage = STAGE_LABELS.get(match.stage?.toLowerCase().replace(/[-_\s]/g, '') ?? '');
  const detail = match.subtitle !== match.excerpt && match.subtitle !== match.archetypeLabel && match.subtitle;
  const line = [detail, match.updatedAt && `Updated ${match.updatedAt}`, match.asOfDate && `As of ${match.asOfDate}`]
    .filter(Boolean).join(' · ');
  return (
    <>
      {(stage || match.agency) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
          {stage && <StatusBadge tone="info" inControl>{stage}</StatusBadge>}
          {match.agency && <span className="wrap-anywhere">{match.agency}</span>}
        </div>
      )}
      {line && <div className="mt-1 text-xs text-ink-secondary">{line}</div>}
      {match.excerpt && <p className="mt-2 line-clamp-3 wrap-anywhere text-sm text-ink">{match.excerpt}</p>}
    </>
  );
}

function PrimarySourceLink({ url, title }: { url: string; title: string }) {
  const host = new URL(url).hostname;
  const label = /\.(gov|mil)$/.test(host) ? 'Official source' : `Source at ${host}`;
  return <ExternalLink href={url} compact label={label} ariaLabel={`${label} for ${title}`} />;
}

interface DirectoryMatchCardProps {
  related?: ReactNode;
  match: DdkSearchMatch;
  rank: number;
  onExpandCollapsedGroups?: () => void;
  /** The clear best match takes the whole row and larger type. */
  isTop?: boolean;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
}

function DirectoryMatchCard({ match, rank, related, isTop = false, onOpenArchetype, onExpandCollapsedGroups }: DirectoryMatchCardProps) {
  const TypeIcon = getArchetypeVisual(match.archetype, {
    isIdentifier: Boolean(match.identifierMatched),
  }).Icon;
  const displayTitle = formatDisplayRecordTitle(match.title);
  // Some matches open a page of this site that is not a profile, such as a filtered dashboard
  const isInternalUrl = Boolean(match.externalUrl?.startsWith('#/'));
  const hasRelated = Boolean(related || match.sourceUrl) || Boolean(match.relatedLabel && match.relatedHref) ||
    Boolean(onExpandCollapsedGroups && (match.duplicateCount ?? 0) > 0);
  const linkClass = hasRelated ? MATCH_CARD_BODY_CLASS : isTop ? TOP_MATCH_CARD_CLASS : MATCH_CARD_CLASS;

  const body = (
    <>
      <div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 min-w-0 text-ink-secondary">
            <TypeIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold truncate">{match.archetypeLabel}</span>
          </span>
          {isTop && <span className="font-semibold text-link">Best match</span>}
          {match.conflictFlag && <StatusBadge tone="info" inControl>Source disagreement</StatusBadge>}
        </div>
        <div
          className={`mt-2 font-editorial text-ink group-hover:text-link leading-snug ${isTop ? 'text-2xl' : 'text-lg'}`}
        >
          <TitleText text={displayTitle} />
        </div>
        <RecordCredits credits={match.credits} />
        <RecordDetails match={match} />
        <MatchReason match={match} />
      </div>
      <div className="mt-3 pt-2 border-t border-line-subtle flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1 font-semibold text-link">
          {isInternalUrl ? (
            <span>{match.externalLabel || 'Open page'} →</span>
          ) : match.externalUrl ? (
            <>
              <span>{match.externalLabel || 'Open official record'}</span>
              <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </>
          ) : (
            <span>
              {match.archetype === 'atlas-concept' ? 'Open topic' : 'Open profile'} →
            </span>
          )}
        </span>
      </div>
    </>
  );

  const cardLink = isInternalUrl ? (
    <a
      href={match.externalUrl}
      data-record-class={match.archetype}
      onClick={() => recordDirectoryResultClick(match, rank)}
      className={linkClass}
    >
      {body}
    </a>
  ) : match.externalUrl ? (
    <ExternalLink
      href={match.externalUrl}
      variant="plain"
      hideIcon
      onClick={() => recordDirectoryResultClick(match, rank)}
      className={linkClass}
    >
      {body}
    </ExternalLink>
  ) : (
    <a
      href={buildDestinationHref({
        kind: 'archetype',
        archetype: match.archetype,
        key: match.key,
      })}
      data-record-class={match.archetype}
      onClick={(e) => {
        recordDirectoryResultClick(match, rank);
        if (!isPlainLeftClick(e)) return;
        e.preventDefault();
        onOpenArchetype(match.archetype, match.key, displayTitle);
      }}
      className={linkClass}
    >
      {body}
    </a>
  );

  if (!hasRelated) return cardLink;
  return (
    <div
      className={`flex flex-col rounded-lg border ${isTop ? TOP_MATCH_FRAME_CLASS : 'border-line bg-card'}`}
    >
      {cardLink}
      <div className="border-t border-line-subtle px-4 py-2">
        {match.sourceUrl && <PrimarySourceLink url={match.sourceUrl} title={displayTitle} />}
        <RelatedRecordLink match={match} />
        <RelatedEditions match={match} onExpand={onExpandCollapsedGroups} />
        {related}
      </div>
    </div>
  );
}

interface PrimaryWithGroupedSamCardProps {
  related?: ReactNode;
  primary: LiveSearchMatch;
  rank: number;
  onExpandCollapsedGroups?: () => void;
  groupedSams: LiveSearchMatch[];
  groupKey: string;
  isExpanded: boolean;
  onToggle: (groupKey: string) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
}

function PrimaryWithGroupedSamCard({
  related,
  primary,
  rank,
  groupedSams,
  groupKey,
  isExpanded,
  onToggle,
  onExpandCollapsedGroups,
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
          recordDirectoryResultClick(primary, rank);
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
          <TitleText text={displayTitle} />
        </div>
        <div className="mt-1 text-xs text-ink-secondary">{primary.subtitle}</div>
        <MatchReason match={primary} />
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
                    recordDirectoryResultClick(reg, rank);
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

      <RelatedRecordLink match={primary} />
      <RelatedEditions match={primary} onExpand={onExpandCollapsedGroups} />
      {related}

      <div className="mt-3 pt-2 border-t border-line-subtle flex flex-wrap items-center justify-between gap-2 text-xs">
        <a
          href={profileHref}
          onClick={(e) => {
            recordDirectoryResultClick(primary, rank);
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
      <div className="mb-3 flex min-h-11 items-center justify-between gap-2">
        <h2 className="font-editorial font-normal text-lg leading-5 sm:text-xl text-ink">
          Matching records
        </h2>
        <div role="status" className="flex items-center gap-3 text-xs text-ink-muted tabular-nums">
          {newMatchCount > 0 && onUpdate && (
            <button
              type="button"
              className="min-h-11 cursor-pointer whitespace-nowrap rounded-lg border border-accent-line bg-tint px-2 sm:px-3 sm:text-sm font-semibold text-link hover:underline"
              onClick={onUpdate}
            >
              {newMatchCount} new {newMatchCount === 1 ? 'match' : 'matches'} — Update
            </button>
          )}
          <span className={newMatchCount ? 'sr-only sm:not-sr-only' : undefined}>
            {activeTypeFilter === 'all' && totalDirectoryMatches > paginatedLiveMatches.length
              ? `Showing ${paginatedLiveMatches.length} of ${totalDirectoryMatches.toLocaleString('en-US')} matches`
              : filteredLiveMatches.length > paginatedLiveMatches.length
                ? `Showing ${paginatedLiveMatches.length} of ${filteredLiveMatches.length} matches`
                : `${filteredLiveMatches.length} ${filteredLiveMatches.length === 1 ? 'record' : 'records'}`}
          </span>
        </div>
      </div>

      {/* Keep room for later record types without moving the cards already on screen. */}
      {matchTypeBuckets.length > (progressive ? 0 : 1) && (
        <div className="mb-4 space-y-2">
          <ChipRow label="Filter matching records by type" singleLine={progressive}>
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
          </ChipRow>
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
            <Button variant="secondary" size="compact" onClick={onClearFacetFilters ?? onClearFilters} className="mt-3">
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Clear filters</span>
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {displayItems.map((item, idx) => {
            const m = item.primary;
            const rank = idx + 1;
            const first = !disableTopHighlight && idx === 0 && activeTypeFilter === 'all';
            const related = relatedPanel(m, query, first);
            if (item.isCorporateGroup) {
              return (
                <CorporateRegistrationGroupCard
                  key={`${item.groupKey}-${idx}`}
                  groupKey={item.groupKey}
                  primary={m}
                  rank={rank}
                  related={related}
                  members={item.members}
                  onExpandCollapsedGroups={onExpandCollapsedGroups}
                  isExpanded={expandedGroups.has(item.groupKey)}
                  onToggle={toggleGroup}
                  onOpenArchetype={onOpenArchetype}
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
                  onExpandCollapsedGroups={onExpandCollapsedGroups}
                  groupKey={samGroupKey}
                  isExpanded={expandedGroups.has(samGroupKey)}
                  onToggle={toggleGroup}
                  onOpenArchetype={onOpenArchetype}
                />
              );
            }

            return (
              <DirectoryMatchCard
                key={`${pinnedResultKey(m)}-${idx}`}
                match={m}
                rank={rank}
                related={related}
                onExpandCollapsedGroups={onExpandCollapsedGroups}
                isTop={first && isClearTopMatch(m, query)}
                onOpenArchetype={onOpenArchetype}
              />
            );
          })}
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
