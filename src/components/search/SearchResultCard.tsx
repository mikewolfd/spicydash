/**
 * Scannable search result cards with pinned footers, human dates, rule status
 * badges, sanitized snippets, type-specific CTAs, and collapsible grouping for
 * duplicate corporate registrations and repeated quarterly LDA lobbying filings.
 */
import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp, ExternalLink as ExternalLinkIcon } from 'lucide-react';
import type { EntityArchetypeId } from '../../types/navigation';
import type { LiveSearchMatch } from '../../types/entities';
import type { DdkSearchMatch } from '../../utils/ddkSearchMerge';
import { billWithCongress } from '../../utils/civicPrimitives';
import {
  formatDisplayRecordTitle,
  getArchetypeVisual,
} from '../../utils/dataTypeVisuals';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../../utils/destinationModel';
import {
  cleanCardSnippet,
  cleanRelatedRecordLabel,
  formatHumanDate,
  humanizeSourceSlug,
  stripInternalIndexArtifacts,
} from '../../utils/searchDisplayHygiene';
import { normalizeSearchText, TEXT_ONLY_MATCH } from '../../utils/searchMatching';
import { classifySearchResultKind, trackResultClick } from '../../utils/telemetry';
import { ExternalLink } from '../ui/ExternalLink';
import { RecordCredits } from '../ui/RecordEvidence';
import { StatusBadge } from '../ui/StatusBadge';
import { TitleText } from '../ui/TitleText';

const STAGE_LABELS = new Map<string, string>([
  ['final', 'Final Rule'],
  ['finalrule', 'Final Rule'],
  ['interimfinal', 'Interim Final Rule'],
  ['interimfinalrule', 'Interim Final Rule'],
  ['proposed', 'Proposed Rule'],
  ['proposedrule', 'Proposed Rule'],
  ['commentextension', 'Comment Extension'],
  ['extension', 'Comment Extension'],
  ['withdrawn', 'Withdrawn'],
  ['correction', 'Correction'],
  ['notice', 'Notice'],
  ['statute', 'Statute'],
  ['cfr', 'CFR'],
]);

const BILL_KEY_RE = /^(\d{2,3})-(?:hr|s|hjres|sjres|hconres|sconres|hres|sres)-(\d+)$/i;

function resolveRuleStageLabel(match: DdkSearchMatch): string | null {
  const rawStage = (match.stage ?? '').toLowerCase().replace(/[-_\s]/g, '');
  if (rawStage && STAGE_LABELS.has(rawStage)) return STAGE_LABELS.get(rawStage)!;
  if (match.stage) {
    const clean = humanizeSourceSlug(stripInternalIndexArtifacts(match.stage));
    if (clean) return clean;
  }
  if (match.archetype !== 'federal-rule') return null;
  const hay = `${match.title} ${match.subtitle}`.toLowerCase();
  if (hay.includes('interim final')) return 'Interim Final Rule';
  if (hay.includes('comment extension') || hay.includes('extension of comment')) return 'Comment Extension';
  if (hay.includes('proposed rule')) return 'Proposed Rule';
  if (hay.includes('final rule')) return 'Final Rule';
  if (hay.includes('withdrawn')) return 'Withdrawn';
  if (hay.includes('correction')) return 'Correction';
  return 'Rule / Notice';
}

function resolveCardCtaLabel(match: LiveSearchMatch): string {
  if (match.externalUrl?.startsWith('#/')) return match.externalLabel || 'Open page';
  if (match.externalUrl) return match.externalLabel || 'Open official record';
  switch (match.archetype) {
    case 'federal-rule':
      return 'View rule';
    case 'bill-diff':
      return 'View bill';
    case 'court-case':
      return 'View case';
    case 'atlas-concept':
      return 'Open topic';
    default:
      return 'Open profile';
  }
}

function resolveEyebrowDate(match: DdkSearchMatch): string {
  const rawDate = match.date || match.updatedAt || match.asOfDate;
  if (!rawDate) return '';
  const human = formatHumanDate(rawDate);
  if (!human) return '';
  if (match.archetype === 'lobbyist-witness' || match.archetype === 'hearing-video') {
    return `Most recent hearing ${human}`;
  }
  if (match.date) return human;
  if (match.updatedAt) return `Updated ${human}`;
  return `As of ${human}`;
}

function resolveIdentifierPill(match: DdkSearchMatch): string | null {
  if (match.identifierMatched) return stripInternalIndexArtifacts(match.identifierMatched) || null;
  if (match.archetype === 'bill-diff' && BILL_KEY_RE.test(match.key)) {
    return billWithCongress(match.key);
  }
  if (match.archetype === 'federal-rule' && /^(?:\d{4}-[A-Z]{2}\d{2}|(?:[A-Z]\d-)?\d{4}-\d{1,5})$/i.test(match.key)) {
    return match.key.toUpperCase();
  }
  return null;
}

export function recordDirectoryResultClick(match: LiveSearchMatch, rank: number): void {
  trackResultClick({
    surface: 'search',
    route_template: '/#/search',
    result_kind: classifySearchResultKind(match.archetype),
    item_id: `${match.archetype}/${match.key}`,
    rank,
  });
}

/**
 * Whether the first record is plainly what was asked for: found by its ID or another name,
 * or named with every word typed. A text-only hit never gets promoted as Best match.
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

function MatchReason({ match }: { match: LiveSearchMatch }) {
  const reason = cleanCardSnippet(match.matchReason ?? match.aliasNote);
  if (!reason) return null;
  return (
    <div data-match-reason="true" className="mt-1 text-xs text-ink-muted">
      Why it matched: {reason}
    </div>
  );
}

function RelatedRecordLink({ match }: { match: LiveSearchMatch }) {
  if (!match.relatedLabel || !match.relatedHref) return null;
  return (
    <a
      href={match.relatedHref}
      className="inline-flex min-h-11 sm:min-h-6 items-center text-xs font-semibold text-link hover:underline underline-offset-2"
    >
      {stripInternalIndexArtifacts(match.relatedLabel)}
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

function PrimarySourceLink({ url, title }: { url: string; title: string }) {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    // Expected: malformed source URLs omit the external source button safely.
    return null;
  }
  const label = /\.(gov|mil)$/.test(host) ? 'Official source' : `Source at ${host}`;
  return <ExternalLink href={url} compact label={label} ariaLabel={`${label} for ${title}`} />;
}

function sanitizeCardSubtitle(match: DdkSearchMatch, hasEyebrowDate: boolean): string {
  let cleanSub = cleanRelatedRecordLabel(match.subtitle);
  const cleanExcerpt = cleanCardSnippet(match.excerpt);
  if (!cleanSub || cleanSub === cleanExcerpt || cleanSub === match.archetypeLabel) return '';
  if (match.archetype === 'lobbyist-witness' || match.archetype === 'hearing-video') {
    cleanSub = cleanSub.replace(/\bPublished\b/g, 'Most recent hearing');
  }
  const parts = cleanSub
    .split(' · ')
    .map((part) => part.trim())
    .filter((part) => {
      if (!part || (cleanExcerpt && part === cleanExcerpt)) return false;
      if (hasEyebrowDate && /^(?:Published|Most recent hearing|Updated|As of)\s+\d{4}-\d{2}-\d{2}$/i.test(part)) {
        return false;
      }
      return true;
    })
    .map((part) =>
      part.replace(/^(Published|Most recent hearing|Updated|As of)\s+(\d{4}-\d{2}-\d{2})$/i, (_, label: string, iso: string) =>
        `${label} ${formatHumanDate(iso)}`
      )
    );
  return parts.join(' · ');
}

function RecordDetails({ match, hasEyebrowDate }: { match: DdkSearchMatch; hasEyebrowDate: boolean }) {
  const cleanAgency = stripInternalIndexArtifacts(match.agency);
  const cleanExcerpt = cleanCardSnippet(match.excerpt);
  const detail = sanitizeCardSubtitle(match, hasEyebrowDate);
  const extraDates = [
    match.updatedAt && match.date ? `Updated ${formatHumanDate(match.updatedAt)}` : '',
    match.asOfDate && match.date ? `As of ${formatHumanDate(match.asOfDate)}` : '',
  ].filter(Boolean);
  const line = [detail, ...extraDates].filter(Boolean).join(' · ');

  return (
    <>
      {cleanAgency && (
        <div className="mt-1.5 text-xs font-medium text-ink-secondary wrap-anywhere">{cleanAgency}</div>
      )}
      {line && <div className="mt-1 text-xs text-ink-secondary wrap-anywhere">{line}</div>}
      {cleanExcerpt && (
        <p className="mt-2 line-clamp-3 wrap-anywhere text-sm text-ink">{cleanExcerpt}</p>
      )}
    </>
  );
}

const MATCH_CARD_CLASS =
  'group flex h-full flex-col rounded-lg border border-line bg-card p-4 text-left transition-colors hover:border-accent-line hover:bg-subtle';
const TOP_MATCH_FRAME_CLASS = 'md:col-span-2 border-accent-line bg-tint';
const TOP_MATCH_CARD_CLASS = `group flex h-full flex-col rounded-lg border p-5 text-left ${TOP_MATCH_FRAME_CLASS}`;
const MATCH_CARD_BODY_CLASS =
  'group flex flex-1 flex-col rounded-t-lg p-4 text-left transition-colors hover:bg-subtle';

export interface DirectoryMatchCardProps {
  related?: ReactNode;
  match: DdkSearchMatch;
  rank: number;
  onExpandCollapsedGroups?: () => void;
  isTop?: boolean;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
}

export function DirectoryMatchCard({
  match,
  rank,
  related,
  isTop = false,
  onOpenArchetype,
  onExpandCollapsedGroups,
}: DirectoryMatchCardProps) {
  const TypeIcon = getArchetypeVisual(match.archetype, {
    isIdentifier: Boolean(match.identifierMatched),
  }).Icon;
  const displayTitle = stripInternalIndexArtifacts(formatDisplayRecordTitle(match.title)) || match.archetypeLabel;
  const isInternalUrl = Boolean(match.externalUrl?.startsWith('#/'));
  const hasRelated =
    Boolean(related || match.sourceUrl) ||
    Boolean(match.relatedLabel && match.relatedHref) ||
    Boolean(onExpandCollapsedGroups && (match.duplicateCount ?? 0) > 0);
  const linkClass = hasRelated ? MATCH_CARD_BODY_CLASS : isTop ? TOP_MATCH_CARD_CLASS : MATCH_CARD_CLASS;
  const stageLabel = resolveRuleStageLabel(match);
  const identifierPill = resolveIdentifierPill(match);
  const eyebrowDate = resolveEyebrowDate(match);
  const ctaLabel = resolveCardCtaLabel(match);

  const body = (
    <>
      <div className="flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex flex-wrap items-center gap-1.5 min-w-0 text-ink-secondary">
            <TypeIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold">{humanizeSourceSlug(match.archetypeLabel)}</span>
            {identifierPill && <span className="font-mono text-ink-muted">{identifierPill}</span>}
            {eyebrowDate && <span className="text-ink-muted">· {eyebrowDate}</span>}
          </span>
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {stageLabel && <StatusBadge tone="info" inControl>{stageLabel}</StatusBadge>}
            {isTop && <span className="font-semibold text-link">Best match</span>}
            {match.conflictFlag && <StatusBadge tone="warn" inControl>Source disagreement</StatusBadge>}
          </span>
        </div>
        <div
          className={`mt-2 font-editorial text-ink group-hover:text-link leading-snug ${isTop ? 'text-2xl' : 'text-lg'}`}
        >
          <TitleText text={displayTitle} />
        </div>
        <RecordCredits credits={match.credits} />
        <RecordDetails match={match} hasEyebrowDate={Boolean(eyebrowDate)} />
        <MatchReason match={match} />
      </div>
      <div className="mt-auto pt-3">
        <div className="pt-2 border-t border-line-subtle flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1 font-semibold text-link">
            {isInternalUrl || !match.externalUrl ? (
              <span>{ctaLabel} →</span>
            ) : (
              <>
                <span>{ctaLabel}</span>
                <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </>
            )}
          </span>
        </div>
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
      className={`flex h-full flex-col rounded-lg border ${isTop ? TOP_MATCH_FRAME_CLASS : 'border-line bg-card'}`}
    >
      {cardLink}
      <div className="mt-auto border-t border-line-subtle px-4 py-2">
        {match.sourceUrl && <PrimarySourceLink url={match.sourceUrl} title={displayTitle} />}
        <RelatedRecordLink match={match} />
        <RelatedEditions match={match} onExpand={onExpandCollapsedGroups} />
        {related}
      </div>
    </div>
  );
}

export interface CorporateRegistrationGroupCardProps {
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

export function CorporateRegistrationGroupCard({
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
  const TypeIcon = getArchetypeVisual(primary.archetype, {
    isIdentifier: Boolean(primary.identifierMatched),
  }).Icon;
  const displayTitle = stripInternalIndexArtifacts(formatDisplayRecordTitle(primary.title));

  return (
    <div className="flex h-full flex-col rounded-lg border border-line bg-card p-4 text-left">
      <div className="flex-1">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 min-w-0 text-ink-secondary">
            <TypeIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold truncate">{humanizeSourceSlug(primary.archetypeLabel)}</span>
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
                  <div className="mt-0.5 text-ink-secondary">{cleanRelatedRecordLabel(reg.subtitle)}</div>
                </a>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-auto pt-3">
        <div className="pt-2 border-t border-line-subtle flex items-center justify-between text-xs">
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
    </div>
  );
}

export interface PrimaryWithGroupedSamCardProps {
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

export function PrimaryWithGroupedSamCard({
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
  const TypeIcon = getArchetypeVisual(primary.archetype, {
    isIdentifier: Boolean(primary.identifierMatched),
  }).Icon;
  const displayTitle = stripInternalIndexArtifacts(formatDisplayRecordTitle(primary.title));
  const profileHref = buildDestinationHref({
    kind: 'archetype',
    archetype: primary.archetype,
    key: primary.key,
  });
  const regNoun = groupedSams.length === 1 ? 'registration' : 'registrations';

  return (
    <div
      data-record-class={primary.archetype}
      className="flex h-full flex-col rounded-lg border border-line bg-card p-4 text-left"
    >
      <a
        href={profileHref}
        onClick={(e) => {
          recordDirectoryResultClick(primary, rank);
          if (!isPlainLeftClick(e)) return;
          e.preventDefault();
          onOpenArchetype(primary.archetype, primary.key, displayTitle);
        }}
        className="group block flex-1"
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 min-w-0 text-ink-secondary">
            <TypeIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold truncate">{humanizeSourceSlug(primary.archetypeLabel)}</span>
          </span>
          <StatusBadge tone="info">+{groupedSams.length} SAM.gov {regNoun}</StatusBadge>
        </div>
        <div className="mt-2 font-editorial text-lg text-ink group-hover:text-link leading-snug">
          <TitleText text={displayTitle} />
        </div>
        <div className="mt-1 text-xs text-ink-secondary">{cleanRelatedRecordLabel(primary.subtitle)}</div>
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
                  <div className="mt-0.5 text-ink-secondary">{cleanRelatedRecordLabel(reg.subtitle)}</div>
                </a>
              </li>
            );
          })}
        </ul>
      )}

      <RelatedRecordLink match={primary} />
      <RelatedEditions match={primary} onExpand={onExpandCollapsedGroups} />
      {related}

      <div className="mt-auto pt-3">
        <div className="pt-2 border-t border-line-subtle flex flex-wrap items-center justify-between gap-2 text-xs">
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
    </div>
  );
}

function summarizeLobbyingGroup(members: readonly LiveSearchMatch[]): {
  totalUsd: number;
  hasUsd: boolean;
  dateRange: string;
} {
  let totalUsd = 0;
  let hasUsd = false;
  const dates: string[] = [];
  for (const member of members) {
    if (member.date) dates.push(member.date.slice(0, 10));
    const dollarMatch = /\$([0-9,]+(?:\.\d{1,2})?)/.exec(`${member.subtitle}`);
    if (dollarMatch) {
      const amount = Number(dollarMatch[1].replaceAll(',', ''));
      if (Number.isFinite(amount) && amount > 0) {
        totalUsd += amount;
        hasUsd = true;
      }
    }
  }
  dates.sort();
  const dateRange =
    dates.length === 0
      ? ''
      : dates[0] === dates[dates.length - 1]
        ? formatHumanDate(dates[0])
        : `${formatHumanDate(dates[0])} – ${formatHumanDate(dates[dates.length - 1])}`;
  return { totalUsd, hasUsd, dateRange };
}

export interface LobbyingOrgGroupCardProps {
  groupKey: string;
  primary: LiveSearchMatch;
  members: LiveSearchMatch[];
  rank: number;
  isExpanded: boolean;
  onToggle: (groupKey: string) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
}

export function LobbyingOrgGroupCard({
  groupKey,
  primary,
  members,
  rank,
  isExpanded,
  onToggle,
  onOpenArchetype,
}: LobbyingOrgGroupCardProps) {
  const TypeIcon = getArchetypeVisual(primary.archetype, { isIdentifier: false }).Icon;
  const displayTitle = stripInternalIndexArtifacts(formatDisplayRecordTitle(primary.title));
  const { totalUsd, hasUsd, dateRange } = summarizeLobbyingGroup(members);

  return (
    <div
      data-record-class={primary.archetype}
      className="flex h-full flex-col rounded-lg border border-line bg-card p-4 text-left"
    >
      <div className="flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 min-w-0 text-ink-secondary">
            <TypeIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold">Lobbying filings</span>
            {dateRange && <span className="text-ink-muted">· {dateRange}</span>}
          </span>
          <StatusBadge tone="info">{members.length} filings</StatusBadge>
        </div>
        <div className="mt-2 font-editorial text-lg text-ink leading-snug">
          <TitleText text={displayTitle} />
        </div>
        <div className="mt-1 text-xs text-ink-secondary">
          {members.length} quarterly lobbying filings grouped by organization
          {hasUsd ? ` · $${Math.round(totalUsd).toLocaleString('en-US')} reported across shown filings` : ''}.
        </div>
      </div>

      {isExpanded && (
        <ul className="mt-3 space-y-2 border-t border-line-subtle pt-3">
          {members.map((filing, idx) => {
            const href =
              filing.externalUrl ||
              buildDestinationHref({ kind: 'archetype', archetype: filing.archetype, key: filing.key });
            const isExternal = Boolean(filing.externalUrl && !filing.externalUrl.startsWith('#/'));
            return (
              <li key={`${filing.key}-${idx}`}>
                <a
                  href={href}
                  target={isExternal ? '_blank' : undefined}
                  rel={isExternal ? 'noopener noreferrer' : undefined}
                  onClick={(e) => {
                    recordDirectoryResultClick(filing, rank);
                    if (filing.externalUrl || !isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onOpenArchetype(filing.archetype, filing.key, formatDisplayRecordTitle(filing.title));
                  }}
                  className="block rounded-md border border-line-subtle bg-subtle px-2.5 py-2 text-xs hover:border-accent-line"
                >
                  <div className="font-semibold text-link">
                    {filing.date ? formatHumanDate(filing.date) : `Filing ${idx + 1}`} →
                  </div>
                  <div className="mt-0.5 text-ink-secondary">{cleanRelatedRecordLabel(filing.subtitle)}</div>
                </a>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-auto pt-3">
        <div className="pt-2 border-t border-line-subtle flex items-center justify-between text-xs">
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={() => onToggle(groupKey)}
            className="inline-flex min-h-11 sm:min-h-6 items-center gap-1 font-semibold text-link hover:underline cursor-pointer"
          >
            <span>{isExpanded ? 'Hide filings' : `View ${members.length} filings`}</span>
            {isExpanded ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
