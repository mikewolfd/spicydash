import { getStableDashboardTitle } from '../../data/dashboardDirectory';
import type { CivicDestination } from '../../types/navigation';
import type { InsightDashboard, LiveActivityItem } from '../../types/entities';
import {
  formatActivityRowType,
  formatReadableDate,
} from '../../utils/homepageFormatting';
import { ActionDestination } from '../ActionDestination';

function resolveActivityDestination(item: LiveActivityItem): CivicDestination {
  if (item.targetArchetype === 'executive-order' && item.targetKey) {
    return {
      kind: 'archetype',
      archetype: 'executive-order',
      key: item.targetKey,
    };
  }
  if (item.externalUrl) {
    return {
      kind: 'external',
      url: item.externalUrl,
      publisher: item.externalLabel ?? 'Official source',
      label: `${item.title} (${item.externalLabel ?? 'Official source'})`,
    };
  }
  if (item.targetArchetype && item.targetKey) {
    return {
      kind: 'archetype',
      archetype: item.targetArchetype,
      key: item.targetKey,
    };
  }
  return { kind: 'none' };
}

interface HomeActivityRowProps {
  item: LiveActivityItem;
  insightsById: Map<string, InsightDashboard>;
}

export function HomeActivityRow({ item, insightsById }: HomeActivityRowProps) {
  const rowType = formatActivityRowType(item.ddkTable, item.stream);
  const readableDate = formatReadableDate(item.date);
  const primaryDest = resolveActivityDestination(item);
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
          className="font-mono font-medium text-[#1a211d] tabular-nums whitespace-nowrap"
        >
          {readableDate}
        </time>
        <span aria-hidden="true" className="text-[#9aa89e] sm:hidden">
          ·
        </span>
        <span className="text-[#4f6055] font-medium whitespace-nowrap">
          {rowType}
        </span>
      </div>

      <div className="flex-1 min-w-0">
        <h3 className="font-editorial font-normal text-[17px] sm:text-[18px] leading-snug text-[#1a211d]">
          <ActionDestination
            destination={primaryDest}
            text={item.title}
            className="text-left"
          />
        </h3>

        {(item.plainDetail ||
          showRelatedEntity ||
          showRelatedDashboard ||
          showExplicitSearch ||
          item.externalUrl ||
          item.sourceBrowse) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#4f6055]">
            {item.plainDetail && (
              <span className="leading-snug">{item.plainDetail}</span>
            )}

            {showRelatedEntity && (
              <ActionDestination
                destination={{
                  kind: 'archetype',
                  archetype: item.targetArchetype!,
                  key: item.targetKey!,
                }}
                text={item.entityName}
                accent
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
                  }}
                  text={targetInsightTitle}
                  accent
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
                accent
                className="font-medium whitespace-nowrap"
              />
            )}

            {item.externalUrl &&
              primaryDest.kind === 'external' &&
              item.externalLabel && (
                <span className="text-[#596a5f]">{item.externalLabel}</span>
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
              />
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
