import { ALL_ARCHETYPES } from '../../data/archetypeRegistry';
import { getStableDashboardTitle } from '../../data/dashboardDirectory';
import type { CivicDestination } from '../../types/navigation';
import type { InsightDashboard, LiveActivityItem } from '../../types/entities';
import {
  isMostlyUppercase,
  normalizeCaseName,
  normalizeHearingTitle,
} from '../../utils/displayNormalization';
import {
  formatActivityRowType,
  formatReadableDate,
} from '../../utils/homepageFormatting';
import { ActionDestination } from '../ActionDestination';
import { GlossaryText } from '../ui/TermDef';
import { TitleText } from '../ui/TitleText';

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

interface HomeActivityRowProps {
  item: LiveActivityItem;
  insightsById: Map<string, InsightDashboard>;
}

export function HomeActivityRow({ item, insightsById }: HomeActivityRowProps) {
  const rowType = formatActivityRowType(item.ddkTable, item.stream);
  const readableDate = formatReadableDate(item.date);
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
      <div className="sm:w-40 shrink-0 flex sm:flex-col items-baseline gap-x-2 gap-y-0.5 text-xs">
        <time
          dateTime={item.date || undefined}
          className="font-mono font-medium text-ink tabular-nums whitespace-nowrap"
        >
          {readableDate}
        </time>
        <span aria-hidden="true" className="text-ink-muted sm:hidden">
          ·
        </span>
        <span className="text-ink-secondary font-medium whitespace-nowrap">
          <GlossaryText text={rowType} />
        </span>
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
