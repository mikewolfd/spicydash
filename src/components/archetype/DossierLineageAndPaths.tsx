import { Layers } from 'lucide-react';
import type { LiveArchetypeDossier } from '../../types/entities';
import { formatRelationshipLabel } from '../../utils/formatters';
import { CivicLink } from '../CivicLink';
import { Card } from '../ui/Card';
import { StatusBadge } from '../ui/StatusBadge';

export function DossierLineageSection({
  stages,
}: {
  stages: NonNullable<LiveArchetypeDossier['lineageStages']>;
}) {
  if (stages.length === 0) return null;

  return (
    <Card as="section" id="agency-history" className="scroll-mt-24">
      <div className="flex items-center gap-2">
        <Layers className="h-4 w-4 text-link shrink-0" aria-hidden="true" />
        <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
          History and status
        </h2>
      </div>
      <ol className="mt-4 divide-y divide-line-subtle">
        {stages.map((stage, idx) => (
          <li
            key={`${stage.label}-${idx}`}
            className="py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2"
          >
            <div>
              <div className="text-sm font-semibold text-ink">
                {stage.label}
              </div>
              {stage.detail && (
                <div className="text-xs text-ink-secondary mt-0.5">
                  {stage.detail}
                </div>
              )}
            </div>
            <div className="flex items-center gap-3 shrink-0 text-xs">
              {stage.date && (
                <span className="font-mono text-ink-secondary tabular-nums">
                  {stage.date}
                </span>
              )}
              <span
                className={`font-semibold ${
                  stage.status === 'current' ? 'text-link' : 'text-ink-muted'
                }`}
              >
                {stage.status === 'current'
                  ? 'Current'
                  : stage.status === 'complete'
                    ? 'Recorded'
                    : 'Connected'}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function DossierTwoHopSection({
  dossier,
}: {
  dossier: LiveArchetypeDossier;
}) {
  if (
    dossier.inConnectionGraph ||
    !dossier.notableTwoHopPaths ||
    dossier.notableTwoHopPaths.length === 0
  ) {
    return null;
  }

  return (
    <Card as="section">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-line-subtle">
        <div>
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            Notable two-step connections
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Pre-ranked indirect ties through shared people, PACs, or organizations (filtering out broad super-hubs).
          </p>
        </div>
        <span className="text-xs text-ink-muted">
          Top{' '}
          <span className="font-mono tabular-nums">
            {dossier.notableTwoHopPaths.length}
          </span>{' '}
          indirect links
        </span>
      </div>

      <div className="mt-4 divide-y divide-line-subtle">
        {dossier.notableTwoHopPaths.map((path) => (
          <div
            key={path.id}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <StatusBadge tone="ok">
                  {formatRelationshipLabel(path.firstEdge.relationshipType)}
                </StatusBadge>
                <span className="text-ink-muted">via</span>
                <CivicLink
                  text={path.via.label}
                  destination={
                    dossier.destinations?.[path.via.id] ?? { kind: 'none' }
                  }
                  className="font-semibold text-ink"
                />
                <span className="text-ink-muted" aria-hidden="true">
                  →
                </span>
                <StatusBadge tone="info">
                  {formatRelationshipLabel(path.secondEdge.relationshipType)}
                </StatusBadge>
                {path.hasConflict && (
                  <StatusBadge tone="err">Data conflict flag</StatusBadge>
                )}
              </div>
              <div className="mt-1 text-sm font-semibold text-ink">
                <CivicLink
                  text={path.target.label}
                  destination={
                    dossier.destinations?.[path.target.id] ?? { kind: 'none' }
                  }
                  className="font-semibold"
                />
                <span className="ml-2 text-xs font-normal text-ink-muted">
                  (
                  <span className="font-mono tabular-nums">
                    {path.target.degree}
                  </span>{' '}
                  {path.target.degree === 1 ? 'link' : 'links'})
                </span>
              </div>
              {(path.firstEdge.roleDetail || path.secondEdge.roleDetail) && (
                <p className="mt-0.5 text-xs text-ink-secondary line-clamp-1">
                  {[path.firstEdge.roleDetail, path.secondEdge.roleDetail]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
