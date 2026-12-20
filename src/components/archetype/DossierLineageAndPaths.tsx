import { Layers } from 'lucide-react';
import type { LiveArchetypeDossier } from '../../types/entities';
import { formatRelationshipLabel } from '../../utils/formatters';
import { CivicLink } from '../CivicLink';

export function DossierLineageSection({
  stages,
}: {
  stages: NonNullable<LiveArchetypeDossier['lineageStages']>;
}) {
  if (stages.length === 0) return null;

  return (
    <section
      id="agency-history"
      className="scroll-mt-24 rounded-xl border border-[#dfe5dc] bg-white p-6"
    >
      <div className="flex items-center gap-2">
        <Layers className="h-4 w-4 text-[#245c3a]" aria-hidden="true" />
        <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
          History &amp; Status
        </h2>
      </div>
      <ol className="mt-4 divide-y divide-[#edf1eb]">
        {stages.map((stage, idx) => (
          <li
            key={`${stage.label}-${idx}`}
            className="py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2"
          >
            <div>
              <div className="text-sm font-semibold text-[#1a211d]">
                {stage.label}
              </div>
              {stage.detail && (
                <div className="text-xs text-[#4f6055] mt-0.5">
                  {stage.detail}
                </div>
              )}
            </div>
            <div className="flex items-center gap-3 shrink-0 text-xs">
              {stage.date && (
                <span className="font-mono text-[#4f6055] tabular-nums">
                  {stage.date}
                </span>
              )}
              <span
                className={`font-semibold ${
                  stage.status === 'current' ? 'text-[#245c3a]' : 'text-muted'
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
    </section>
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
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#edf1eb]">
        <div>
          <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
            Notable Two-Step Connections
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">
            Pre-ranked indirect ties through shared people, PACs, or
            organizations (filtering out broad super-hubs).
          </p>
        </div>
        <span className="font-mono text-xs text-muted tabular-nums">
          Top {dossier.notableTwoHopPaths.length} indirect links
        </span>
      </div>

      <div className="mt-4 divide-y divide-[#edf1eb]">
        {dossier.notableTwoHopPaths.map((path) => (
          <div
            key={path.id}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="rounded bg-[#e9f1ea] px-1.5 py-0.5 text-xs font-medium text-[#245c3a]">
                  {formatRelationshipLabel(path.firstEdge.relationshipType)}
                </span>
                <span className="text-muted">via</span>
                <CivicLink
                  text={path.via.label}
                  destination={
                    dossier.destinations?.[path.via.id] ?? { kind: 'none' }
                  }
                  className="font-semibold text-[#1a211d]"
                />
                <span className="text-muted" aria-hidden="true">
                  →
                </span>
                <span className="rounded bg-[#eaf2f8] px-1.5 py-0.5 text-xs font-medium text-[#235070]">
                  {formatRelationshipLabel(path.secondEdge.relationshipType)}
                </span>
                {path.hasConflict && (
                  <span className="font-semibold text-[#8c3b23]">
                    · Data conflict flag
                  </span>
                )}
              </div>
              <div className="mt-1 text-sm font-semibold text-[#1a211d]">
                <CivicLink
                  text={path.target.label}
                  destination={
                    dossier.destinations?.[path.target.id] ?? { kind: 'none' }
                  }
                  className="font-semibold"
                />
                <span className="ml-2 font-mono text-xs font-normal text-muted tabular-nums">
                  ({path.target.degree}{' '}
                  {path.target.degree === 1 ? 'link' : 'links'})
                </span>
              </div>
              {(path.firstEdge.roleDetail || path.secondEdge.roleDetail) && (
                <p className="mt-0.5 text-xs text-[#4f6055] line-clamp-1">
                  {[path.firstEdge.roleDetail, path.secondEdge.roleDetail]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
