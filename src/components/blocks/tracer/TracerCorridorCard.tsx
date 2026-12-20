import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  archetypeForNodeKind,
  CLUSTER_BADGE_STYLES,
} from '../../../hooks/useConnectionTracer';
import type { CorridorDisplayItem } from '../../../utils/corridorGrouping';
import { normalizeDisplayName } from '../../../utils/displayNormalization';
import { CivicLink } from '../../CivicLink';
import { Button } from '../../ui/Button';
import { CardWell } from '../../ui/Card';
import { StatusBadge } from '../../ui/StatusBadge';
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
              explicitArchetype={archetypeForNodeKind(link.target.kind, {
                label: link.target.label,
                rel: link.bridges[0]?.relToTarget,
              })}
              explicitKey={link.target.id}
              className="text-sm font-semibold text-ink"
            />
            <span
              className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-medium ${clusterStyle}`}
            >
              {link.clusterLabel}
            </span>
            {link.isClosedTriangle && (
              <StatusBadge
                tone="neutral"
                title={`${link.target.label} also has a direct connection with ${displayAnchor}`}
              >
                Direct and indirect
              </StatusBadge>
            )}
            {link.hasConflict && (
              <StatusBadge tone="info">Source disagreement</StatusBadge>
            )}
          </div>

          <div className="mt-2 flex items-center gap-3">
            <svg
              viewBox="0 0 260 6"
              preserveAspectRatio="none"
              className="h-1.5 flex-1 max-w-64 block"
              aria-hidden="true"
            >
              <rect width="260" height="6" rx="1.5" fill="var(--color-subtle)" />
              <rect
                width={Math.max(4, (link.relativeStrength / 100) * 260)}
                height="6"
                rx="1.5"
                fill="var(--color-chart-1)"
              />
            </svg>
            <span className="text-xs font-semibold text-link">
              <span className="font-mono tabular-nums">{link.sharedBridgeCount}</span>{' '}
              {link.sharedBridgeCount === 1
                ? 'shared connector'
                : 'shared connectors'}
            </span>
          </div>

          {!isExpanded && previewNames.length > 0 && (
            <p className="mt-1.5 text-xs text-ink-secondary truncate">
              via {previewNames.join(', ')}
              {remainingCount > 0 ? ` +${remainingCount} more` : ''}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="compact"
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? 'Hide connectors' : 'Inspect connectors'} for ${link.target.label}`}
            onClick={onToggleExpand}
          >
            <span>{isExpanded ? 'Hide connectors' : 'Inspect'}</span>
            {isExpanded ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {isExpanded && link.bridges.length > 0 && (
        <CardWell className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line-subtle text-xs text-ink-muted">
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
              className="min-h-11 sm:min-h-6 inline-flex items-center font-semibold text-link underline underline-offset-2 cursor-pointer"
            >
              Open in path tracer
            </button>
          </div>

          <ul className="mt-2 divide-y divide-line-subtle">
            {link.bridges.map((bridge) => (
              <li key={bridge.id} className="py-2 first:pt-0 last:pb-0 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <CivicLink
                      text={normalizeDisplayName(bridge.label)}
                      explicitArchetype={archetypeForNodeKind(bridge.kind, {
                        label: bridge.label,
                        rel: bridge.relToAnchor,
                      })}
                      explicitKey={bridge.id}
                      className="font-semibold text-ink"
                    />
                    <StatusBadge tone="ok">{bridge.relToAnchor}</StatusBadge>
                    {bridge.relToTarget !== bridge.relToAnchor && (
                      <>
                        <span className="text-ink-muted" aria-hidden="true">→</span>
                        <StatusBadge tone="info">{bridge.relToTarget}</StatusBadge>
                      </>
                    )}
                    {bridge.conflict && (
                      <StatusBadge tone="info">Source disagreement</StatusBadge>
                    )}
                  </div>
                  <span
                    title="Total public-record relationships recorded for this person or organization across federal disclosures"
                    className="text-xs text-ink-muted"
                  >
                    <span className="font-mono tabular-nums">{bridge.degree}</span>{' '}
                    {bridge.degree === 1 ? 'public-record tie' : 'public-record ties'}
                  </span>
                </div>
                {bridge.roleDetail && (
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                    {bridge.roleDetail}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </CardWell>
      )}
    </div>
  );
}
