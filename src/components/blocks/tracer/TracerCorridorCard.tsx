import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  archetypeForNodeKind,
  CLUSTER_BADGE_STYLES,
} from '../../../hooks/useConnectionTracer';
import type { CorridorDisplayItem } from '../../../utils/corridorGrouping';
import { normalizeDisplayName } from '../../../utils/displayNormalization';
import { CivicLink } from '../../CivicLink';
import { TracerSharedConnectorCard } from './TracerSharedConnectorCard';

interface TracerCorridorCardProps {
  item: CorridorDisplayItem;
  displayAnchor: string;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onOpenInTracer: (targetId: string, targetLabel: string) => void;
}

export function TracerCorridorCard({
  item,
  displayAnchor,
  isExpanded,
  onToggleExpand,
  onOpenInTracer,
}: TracerCorridorCardProps) {
  if (item.kind === 'shared-connector') {
    return (
      <TracerSharedConnectorCard
        item={item}
        displayAnchor={displayAnchor}
        isExpanded={isExpanded}
        onToggleExpand={onToggleExpand}
        onOpenInTracer={onOpenInTracer}
      />
    );
  }

  const link = item.link;
  const previewNames = link.bridges
    .slice(0, 3)
    .map((b) => normalizeDisplayName(b.label));
  const remainingCount = Math.max(0, link.sharedBridgeCount - previewNames.length);
  const clusterStyle = CLUSTER_BADGE_STYLES[link.clusterId];

  return (
    <div className="px-3.5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <CivicLink
              text={link.target.label}
              explicitArchetype={archetypeForNodeKind(link.target.kind)}
              explicitKey={link.target.id}
              className="text-sm font-semibold text-[#1a211d]"
            />
            <span
              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${clusterStyle}`}
            >
              {link.clusterLabel}
            </span>
            {link.isClosedTriangle && (
              <span
                title={`${link.target.label} also has a direct connection with ${displayAnchor}`}
                className="inline-flex items-center rounded border border-[#d6e0d4] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#3a4a40]"
              >
                Direct + indirect
              </span>
            )}
            {link.hasConflict && (
              <span className="text-[11px] font-semibold text-[#8c3b23]">
                · Data conflict flag
              </span>
            )}
          </div>

          <div className="mt-2 flex items-center gap-3">
            <div
              className="h-1.5 flex-1 max-w-[260px] overflow-hidden rounded-full bg-[#e4eae1]"
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full bg-[#245c3a] transition-all"
                style={{ width: `${link.relativeStrength}%` }}
              />
            </div>
            <span className="font-mono text-xs font-semibold text-[#1d4c30] tabular-nums">
              {link.sharedBridgeCount}{' '}
              {link.sharedBridgeCount === 1
                ? 'shared connector'
                : 'shared connectors'}
            </span>
          </div>

          {!isExpanded && previewNames.length > 0 && (
            <p className="mt-1.5 text-xs text-[#4f6055] truncate">
              via {previewNames.join(', ')}
              {remainingCount > 0 ? ` +${remainingCount} more` : ''}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={onToggleExpand}
            className="inline-flex items-center gap-1 rounded-md border border-[#d6e0d4] bg-white px-2.5 py-1 text-xs font-medium text-[#245c3a] transition-colors hover:border-[#245c3a] hover:bg-[#f3f7f2] cursor-pointer"
          >
            <span>{isExpanded ? 'Hide connectors' : 'Inspect'}</span>
            {isExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && link.bridges.length > 0 && (
        <div className="mt-3 rounded-md border border-[#e4eae1] bg-white px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#edf1eb] text-[11px] text-muted">
            <span>
              {link.sharedBridgeCount > link.bridges.length
                ? `Showing top ${link.bridges.length} most specific connectors of ${link.sharedBridgeCount}`
                : `All ${link.bridges.length} shared ${
                    link.bridges.length === 1 ? 'connector' : 'connectors'
                  } linking ${displayAnchor} and ${link.target.label}`}
            </span>
            <button
              type="button"
              onClick={() => onOpenInTracer(link.target.id, link.target.label)}
              className="font-semibold text-[#245c3a] underline underline-offset-2 cursor-pointer"
            >
              Open in path tracer
            </button>
          </div>

          <ul className="mt-2 divide-y divide-[#f1f4ef]">
            {link.bridges.map((bridge) => (
              <li key={bridge.id} className="py-2 first:pt-0 last:pb-0 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <CivicLink
                      text={normalizeDisplayName(bridge.label)}
                      explicitArchetype={archetypeForNodeKind(bridge.kind)}
                      explicitKey={bridge.id}
                      className="font-semibold text-[#1a211d]"
                    />
                    <span className="rounded bg-[#e9f1ea] px-1.5 py-0.5 text-[11px] font-medium text-[#245c3a]">
                      {bridge.relToAnchor}
                    </span>
                    {bridge.relToTarget !== bridge.relToAnchor && (
                      <>
                        <span className="text-muted" aria-hidden="true">→</span>
                        <span className="rounded bg-[#eaf2f8] px-1.5 py-0.5 text-[11px] font-medium text-[#235070]">
                          {bridge.relToTarget}
                        </span>
                      </>
                    )}
                    {bridge.conflict && (
                      <span className="text-[11px] font-semibold text-[#8c3b23]">
                        · Data conflict flag
                      </span>
                    )}
                  </div>
                  <span
                    title="Total public-record relationships recorded for this person or organization across federal disclosures"
                    className="font-mono text-[11px] text-muted tabular-nums"
                  >
                    {bridge.degree}{' '}
                    {bridge.degree === 1 ? 'public-record tie' : 'public-record ties'}
                  </span>
                </div>
                {bridge.roleDetail && (
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#4f6055] line-clamp-1">
                    {bridge.roleDetail}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
