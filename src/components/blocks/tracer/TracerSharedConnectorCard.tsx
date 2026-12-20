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
import { Button } from '../../ui/Button';
import { CardWell } from '../../ui/Card';
import { StatusBadge } from '../../ui/StatusBadge';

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
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm font-semibold text-ink">
              {shownTargets.map((t, idx) => (
                <Fragment key={t.target.id}>
                  <CivicLink
                    text={t.target.label}
                    explicitArchetype={archetypeForNodeKind(t.target.kind, {
                      label: t.target.label,
                      rel: t.bridges[0]?.relToTarget,
                    })}
                    explicitKey={t.target.id}
                    className="text-sm font-semibold text-ink"
                  />
                  {idx < shownTargets.length - 1 && (
                    <span className="font-normal text-ink-muted" aria-hidden="true">
                      {idx === shownTargets.length - 2 ? 'and' : ','}
                    </span>
                  )}
                </Fragment>
              ))}
              {hiddenTargetCount > 0 && (
                <span className="text-xs font-normal text-ink-muted">
                  <span className="font-mono tabular-nums">+{hiddenTargetCount}</span> more
                </span>
              )}
            </div>
            <span
              className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-medium ${clusterStyle}`}
            >
              {item.clusterLabel}
            </span>
            {item.isClosedTriangle && (
              <StatusBadge
                tone="neutral"
                title={`Also directly connected with ${displayAnchor}`}
              >
                Direct and indirect
              </StatusBadge>
            )}
            {item.hasConflict && (
              <StatusBadge tone="info">Source disagreement</StatusBadge>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <svg
              viewBox="0 0 260 6"
              preserveAspectRatio="none"
              className="h-1.5 flex-1 max-w-64 block"
              aria-hidden="true"
            >
              <rect width="260" height="6" rx="1.5" fill="var(--color-subtle)" />
              <rect
                width={Math.max(4, (item.relativeStrength / 100) * 260)}
                height="6"
                rx="1.5"
                fill="var(--color-chart-1)"
              />
            </svg>
            <span className="text-xs font-semibold text-link">
              <span className="font-mono tabular-nums">1</span> shared connector ·{' '}
              <span className="font-mono tabular-nums">{item.targets.length}</span>{' '}
              {item.targets.every((t) => t.target.kind.toLowerCase().includes('org'))
                ? 'linked institutions'
                : item.targets.every((t) => !t.target.kind.toLowerCase().includes('org'))
                  ? 'linked people'
                  : 'linked entities'}
            </span>
          </div>

          {!isExpanded && (
            <p className="mt-1.5 text-xs text-ink-secondary truncate">
              via {normalizeDisplayName(item.bridge.label)}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="compact"
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? 'Hide details' : 'Inspect'} for ${normalizeDisplayName(item.bridge.label)}`}
            onClick={onToggleExpand}
          >
            <span>{isExpanded ? 'Hide details' : 'Inspect'}</span>
            {isExpanded ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {isExpanded && (
        <CardWell className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line-subtle text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-ink-muted">Shared connector:</span>
              <CivicLink
                text={normalizeDisplayName(item.bridge.label)}
                explicitArchetype={archetypeForNodeKind(item.bridge.kind, {
                  label: item.bridge.label,
                  rel: item.bridge.relToAnchor,
                })}
                explicitKey={item.bridge.id}
                className="font-semibold text-ink"
              />
              <StatusBadge tone="ok">
                {formatAnchorRolePhrase(item.bridge.relToAnchor, displayAnchor)}
              </StatusBadge>
            </div>
            <span
              title="Total public-record relationships recorded for this person or organization across federal disclosures"
              className="text-xs text-ink-muted"
            >
              <span className="font-mono tabular-nums">{item.bridge.degree}</span>{' '}
              {item.bridge.degree === 1 ? 'public-record tie' : 'public-record ties'}
            </span>
          </div>
          {item.bridge.roleDetail && (
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
              {item.bridge.roleDetail}
            </p>
          )}
          <ul className="mt-2 divide-y divide-line-subtle">
            {item.targets.map((t) => {
              const b = t.bridges[0];
              return (
                <li
                  key={t.target.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-1 last:pb-0 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="text-ink-muted" aria-hidden="true">→</span>
                    <CivicLink
                      text={t.target.label}
                      explicitArchetype={archetypeForNodeKind(t.target.kind, {
                        label: t.target.label,
                        rel: b?.relToTarget,
                      })}
                      explicitKey={t.target.id}
                      className="font-semibold text-ink"
                    />
                    {b?.relToTarget && (
                      <StatusBadge tone="info">{b.relToTarget}</StatusBadge>
                    )}
                    {t.hasConflict && (
                      <StatusBadge tone="info">Source disagreement</StatusBadge>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenInTracer(t.target.id, t.target.label)}
                    className="min-h-11 sm:min-h-6 inline-flex items-center text-xs font-semibold text-link underline underline-offset-2 cursor-pointer shrink-0"
                  >
                    Open in path tracer
                  </button>
                </li>
              );
            })}
          </ul>
        </CardWell>
      )}
    </div>
  );
}
