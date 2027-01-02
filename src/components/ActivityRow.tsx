import { ALL_ARCHETYPES } from '../data/archetypeRegistry';
import { getStableDashboardTitle } from '../data/dashboardDirectory';
import type { CivicDestination } from '../types/navigation';
import type { InsightDashboard, LiveActivityItem } from '../types/entities';
import {
  isMostlyUppercase,
  normalizeCaseName,
  normalizeHearingTitle,
} from '../utils/displayNormalization';
import {
  formatActivityRowType,
  formatReadableDate,
} from '../utils/homepageFormatting';
import { formatHumanDate } from '../utils/formatters';
import { ActionDestination } from './ActionDestination';
import { StatusBadge, type StatusTone } from './ui/StatusBadge';
import { GlossaryText } from './ui/TermDef';
import { TitleText } from './ui/TitleText';

const NOMINATION_RE = /\b(?:on the nomination|confirmation:|senate nomination|pn\d+-\d+)\b/i;

function resolveActivityKind(item: LiveActivityItem): string {
  if (
    item.ddkTable === 'nominations' ||
    NOMINATION_RE.test(item.title) ||
    NOMINATION_RE.test(item.entitySubtitle) ||
    NOMINATION_RE.test(item.plainDetail)
  ) {
    return 'Nomination';
  }
  return formatActivityRowType(item.ddkTable, item.stream);
}

function resolveOutcomeBadge(outcome: string): { label: string; tone: StatusTone } | null {
  const clean = outcome.trim();
  if (!clean) return null;
  if (/\b(?:confirmed|passed|enacted|agreed|approved)\b/i.test(clean)) {
    return { label: clean, tone: 'live' };
  }
  if (/\b(?:failed|rejected|vetoed|vacated|repealed)\b/i.test(clean)) {
    return { label: clean, tone: 'err' };
  }
  if (/\b(?:withdrawn|pending|under review)\b/i.test(clean)) {
    return { label: clean, tone: 'closing' };
  }
  return null;
}

/** Sources often send titles in capitals; case names use the same format as case profiles. */
function formatActivityTitle(item: LiveActivityItem): string {
  if (item.stream === 'courts') return normalizeCaseName(item.title);
  return isMostlyUppercase(item.title) ? normalizeHearingTitle(item.title) : item.title;
}

/** Pages about people and organizations say who acted. The other pages are the item itself. */
const ACTOR_PAGES = new Set(ALL_ARCHETYPES.filter(({ engineGroup }) => engineGroup !== 'legal-policy').map(({ id }) => id));

/** Our own page of the item or its subject comes first, then its official page, then the page of who acted. */
function resolveActivityDestination(item: LiveActivityItem, title: string): CivicDestination {
  const page: CivicDestination =
    item.targetArchetype && item.targetKey
      ? { kind: 'archetype', archetype: item.targetArchetype, key: item.targetKey, label: title }
      : { kind: 'none' };
  if (item.targetArchetype && !ACTOR_PAGES.has(item.targetArchetype)) return page;
  if (item.relatedRecord && !ACTOR_PAGES.has(item.relatedRecord.archetype)) {
    return { kind: 'archetype', ...item.relatedRecord };
  }
  if (item.externalUrl) {
    return {
      kind: 'external',
      url: item.externalUrl,
      publisher: item.externalLabel ?? 'Official source',
      label: `${title} (${item.externalLabel ?? 'Official source'})`,
    };
  }
  return page;
}

interface ActivityRowProps {
  item: LiveActivityItem;
  insightsById: Map<string, InsightDashboard>;
}

export function ActivityRow({ item, insightsById }: ActivityRowProps) {
  const rowType = resolveActivityKind(item);
  const outcomeBadge = resolveOutcomeBadge(item.outcome);
  const readableDate = formatHumanDate(formatReadableDate(item.date));
  const title = formatActivityTitle(item);
  const primaryDest = resolveActivityDestination(item, title);
  const targetInsight = item.targetInsightId
    ? insightsById.get(item.targetInsightId)
    : undefined;
  const targetInsightTitle = item.targetInsightId
    ? getStableDashboardTitle(item.targetInsightId, targetInsight?.title ?? '')
    : undefined;
  const showRelatedEntity =
    primaryDest.kind !== 'archetype' &&
    Boolean(item.targetArchetype && item.targetKey) &&
    item.entityName.toLowerCase() !== item.title.toLowerCase();
  const showRelatedDashboard =
    primaryDest.kind !== 'dashboard' &&
    Boolean(item.targetInsightId && targetInsight && targetInsightTitle);
  const showExplicitSearch =
    primaryDest.kind === 'none' &&
    !showRelatedDashboard &&
    Boolean(item.entityName);

  return (
    <li className="py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-baseline gap-1.5 sm:gap-6">
      <div className="sm:w-40 shrink-0 flex flex-wrap sm:flex-col items-baseline gap-x-3 gap-y-1 text-xs">
        <time
          dateTime={item.date || undefined}
          className="num-tabular font-medium whitespace-nowrap"
        >
          {readableDate}
        </time>
        <span className="text-ink-secondary font-medium whitespace-nowrap">
          {rowType}
        </span>
        {outcomeBadge && (
          <StatusBadge tone={outcomeBadge.tone} inControl>
            {outcomeBadge.label}
          </StatusBadge>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <h3 className="text-base font-semibold leading-snug text-ink">
          <ActionDestination
            destination={primaryDest}
            text={title}
            className="text-left"
          >
            <span className="text-base font-semibold leading-snug">{primaryDest.kind === 'none' ? title : <TitleText text={title} />}</span>
          </ActionDestination>
        </h3>

        {(item.plainDetail ||
          showRelatedEntity ||
          item.relatedRecord ||
          showRelatedDashboard ||
          showExplicitSearch ||
          item.externalUrl ||
          item.sourceBrowse) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-secondary">
            {item.plainDetail && (
              <span className="leading-snug">
                <GlossaryText text={item.plainDetail} />
              </span>
            )}

            {showRelatedEntity && (
              <ActionDestination
                destination={{
                  kind: 'archetype',
                  archetype: item.targetArchetype!,
                  key: item.targetKey!,
                  label: item.entityName,
                }}
                text={item.entityName}
                className="font-medium"
              />
            )}

            {item.relatedRecord && !(primaryDest.kind === 'archetype' && primaryDest.key === item.relatedRecord.key) && (
              <ActionDestination
                destination={{ kind: 'archetype', ...item.relatedRecord }}
                text={item.relatedRecord.label}
                className="font-medium"
              />
            )}

            {showRelatedDashboard &&
              item.targetInsightId &&
              targetInsightTitle && (
                <ActionDestination
                  destination={{
                    kind: 'dashboard',
                    insightId: item.targetInsightId,
                    explorer: item.targetExplorer,
                  }}
                  text={targetInsightTitle}
                  className="font-medium"
                />
              )}

            {item.externalUrl && primaryDest.kind !== 'external' && (
              <ActionDestination
                destination={{
                  kind: 'external',
                  url: item.externalUrl,
                  publisher: item.externalLabel ?? 'Original source',
                  label: item.externalLabel ?? 'Original source',
                }}
                text={item.externalLabel ?? 'Original source'}
                className="font-medium"
              />
            )}

            {item.externalUrl &&
              primaryDest.kind === 'external' &&
              item.externalLabel && (
                <span className="text-ink-muted">{item.externalLabel}</span>
              )}

            {item.sourceBrowse && (
              <ActionDestination
                destination={{
                  kind: 'external',
                  url: item.sourceBrowse.url,
                  publisher: item.sourceBrowse.publisher,
                  label: item.sourceBrowse.label,
                  isGenericBrowse: true,
                }}
                text={item.sourceBrowse.label}
              >
                <span className="text-xs">{item.sourceBrowse.label}</span>
              </ActionDestination>
            )}

            {showExplicitSearch && (
              <ActionDestination
                destination={{
                  kind: 'search',
                  query: item.entityName,
                }}
                text={item.entityName}
              />
            )}
          </div>
        )}
      </div>
    </li>
  );
}
