import { Fragment } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  archetypeForNodeKind,
  CLUSTER_BADGE_STYLES,
} from '../../../hooks/useConnectionTracer';
import {
  formatAnchorRolePhrase,
  type CorridorDisplayItem,
} from '../../../utils/corridorGrouping';
import { normalizeDisplayName } from '../../../utils/displayNormalization';
import { CivicLink } from '../../CivicLink';

type SharedConnectorItem = Extract<
  CorridorDisplayItem,
  { kind: 'shared-connector' }
>;

interface TracerSharedConnectorCardProps {
  item: SharedConnectorItem;
  displayAnchor: string;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onOpenInTracer: (targetId: string, targetLabel: string) => void;
}

export function TracerSharedConnectorCard({
  item,
  displayAnchor,
  isExpanded,
  onToggleExpand,
  onOpenInTracer,
}: TracerSharedConnectorCardProps) {
  const clusterStyle = CLUSTER_BADGE_STYLES[item.clusterId];
  const shownTargets = item.targets.slice(0, 3);
  const hiddenTargetCount = Math.max(0, item.targets.length - shownTargets.length);

  return (
    <div className="px-3.5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm font-semibold text-[#1a211d]">
              {shownTargets.map((t, idx) => (
                <Fragment key={t.target.id}>
                  <CivicLink
                    text={t.target.label}
                    explicitArchetype={archetypeForNodeKind(t.target.kind)}
                    explicitKey={t.target.id}
                    className="text-sm font-semibold text-[#1a211d]"
                  />
                  {idx < shownTargets.length - 1 && (
                    <span className="font-normal text-muted" aria-hidden="true">
                      &amp;
                    </span>
                  )}
                </Fragment>
              ))}
              {hiddenTargetCount > 0 && (
                <span className="font-mono text-xs font-normal text-muted">
                  +{hiddenTargetCount} more
                </span>
              )}
            </div>
            <span
              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${clusterStyle}`}
            >
              {item.clusterLabel}
            </span>
            {item.isClosedTriangle && (
              <span
                title={`Also directly connected with ${displayAnchor}`}
                className="inline-flex items-center rounded border border-[#d6e0d4] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#3a4a40]"
              >
                Direct + indirect
              </span>
            )}
            {item.hasConflict && (
              <span className="text-[11px] font-semibold text-[#8c3b23]">
                · Data conflict flag
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <div
              className="h-1.5 flex-1 max-w-[260px] overflow-hidden rounded-full bg-[#e4eae1]"
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full bg-[#245c3a] transition-all"
                style={{ width: `${item.relativeStrength}%` }}
              />
            </div>
            <span className="font-mono text-xs font-semibold text-[#1d4c30] tabular-nums">
              1 shared connector · {item.targets.length}{' '}
              {item.targets.every((t) => t.target.kind.toLowerCase().includes('org'))
                ? 'linked institutions'
                : item.targets.every((t) => !t.target.kind.toLowerCase().includes('org'))
                  ? 'linked people'
                  : 'linked entities'}
            </span>
          </div>

          {!isExpanded && (
            <p className="mt-1.5 text-xs text-[#4f6055] truncate">
              via {normalizeDisplayName(item.bridge.label)}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? 'Hide details' : 'Inspect'} for ${normalizeDisplayName(item.bridge.label)}`}
            onClick={onToggleExpand}
            className="inline-flex items-center gap-1 rounded-md border border-[#d6e0d4] bg-white px-2.5 py-1 text-xs font-medium text-[#245c3a] transition-colors hover:border-[#245c3a] hover:bg-[#f3f7f2] cursor-pointer"
          >
            <span>{isExpanded ? 'Hide details' : 'Inspect'}</span>
            {isExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="mt-3 rounded-md border border-[#e4eae1] bg-white px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#edf1eb] text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted">Shared connector:</span>
              <CivicLink
                text={normalizeDisplayName(item.bridge.label)}
                explicitArchetype={archetypeForNodeKind(item.bridge.kind)}
                explicitKey={item.bridge.id}
                className="font-semibold text-[#1a211d]"
              />
              <span className="rounded bg-[#e9f1ea] px-1.5 py-0.5 text-[11px] font-medium text-[#245c3a]">
                {formatAnchorRolePhrase(item.bridge.relToAnchor, displayAnchor)}
              </span>
            </div>
            <span
              title="Total public-record relationships recorded for this person or organization across federal disclosures"
              className="font-mono text-[11px] text-muted tabular-nums"
            >
              {item.bridge.degree}{' '}
              {item.bridge.degree === 1 ? 'public-record tie' : 'public-record ties'}
            </span>
          </div>
          {item.bridge.roleDetail && (
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#4f6055]">
              {item.bridge.roleDetail}
            </p>
          )}
          <ul className="mt-2 divide-y divide-[#f1f4ef]">
            {item.targets.map((t) => {
              const b = t.bridges[0];
              return (
                <li
                  key={t.target.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-1 last:pb-0 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="text-muted" aria-hidden="true">→</span>
                    <CivicLink
                      text={t.target.label}
                      explicitArchetype={archetypeForNodeKind(t.target.kind)}
                      explicitKey={t.target.id}
                      className="font-semibold text-[#1a211d]"
                    />
                    {b?.relToTarget && (
                      <span className="rounded bg-[#eaf2f8] px-1.5 py-0.5 text-[11px] font-medium text-[#235070]">
                        {b.relToTarget}
                      </span>
                    )}
                    {t.hasConflict && (
                      <span className="text-[11px] font-semibold text-[#8c3b23]">
                        · Data conflict flag
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenInTracer(t.target.id, t.target.label)}
                    className="text-[11px] font-semibold text-[#245c3a] underline underline-offset-2 cursor-pointer shrink-0"
                  >
                    Open in path tracer
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
