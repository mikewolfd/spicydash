import { Layers } from 'lucide-react';
import type { LiveArchetypeDossier } from '../../types/entities';
import { Card } from '../ui/Card';

type LineageStage = NonNullable<LiveArchetypeDossier['lineageStages']>[number];

/** Stages run oldest to newest, so only the last one can still be in effect. */
function stageStatusLabel(stage: LineageStage, isLatest: boolean): string {
  if (stage.status === 'upcoming') return 'Upcoming';
  return stage.status === 'current' && isLatest ? 'Current' : 'Completed';
}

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
        {stages.map((stage, idx) => {
          const statusLabel = stageStatusLabel(stage, idx === stages.length - 1);
          return (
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
                    statusLabel === 'Current' ? 'text-link' : 'text-ink-muted'
                  }`}
                >
                  {statusLabel}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/**
 * Retired: the connection tracer shows these two-step links for every record in
 * the graph, and no other record has any. Kept as an empty component only until
 * LiveArchetypeView stops rendering it.
 */
export function DossierTwoHopSection(_props: { dossier: LiveArchetypeDossier }) {
  return null;
}
