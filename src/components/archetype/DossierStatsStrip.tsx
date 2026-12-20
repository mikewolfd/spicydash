import type { LiveArchetypeDossier } from '../../types/entities';
import {
  isPlainLeftClick,
  jumpToSectionById,
} from '../../utils/destinationModel';
import { StatTile } from '../ui/StatTile';

interface DossierStatsStripProps {
  dossier: LiveArchetypeDossier;
  onJumpToRelationships: (filterRole?: string) => void;
}

export function DossierStatsStrip({
  dossier,
  onJumpToRelationships,
}: DossierStatsStripProps) {
  if (dossier.stats.length === 0) return null;

  const statsGridClass =
    dossier.stats.length === 2
      ? 'grid grid-cols-1 sm:grid-cols-2 gap-4'
      : dossier.stats.length === 3 ||
          dossier.stats.length === 5 ||
          dossier.stats.length === 6
        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
        : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';

  return (
    <section aria-label="Key record metrics" className={statsGridClass}>
      {dossier.stats.map((st) => {
        if (st.targetSectionId) {
          const resolvedTargetId =
            (st.targetSectionId === 'archetype-edges' ||
              st.targetSectionId === 'agency-connected-records') &&
            dossier.relationships.length > 0
              ? 'profile-relationships'
              : st.targetSectionId;
          return (
            <StatTile
              key={st.label}
              label={st.label}
              value={st.value}
              unit={st.unit}
              sublabel={st.plainNote}
              scopeNote={st.scopeNote}
              href={`#${resolvedTargetId}`}
              actionLabel="Jump to records"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                if (resolvedTargetId === 'profile-relationships') {
                  onJumpToRelationships(st.filterRole ?? 'all');
                }
                jumpToSectionById(resolvedTargetId);
              }}
            />
          );
        }

        return (
          <StatTile
            key={st.label}
            label={st.label}
            value={st.value}
            unit={st.unit}
            sublabel={st.plainNote}
            scopeNote={st.scopeNote}
          />
        );
      })}
    </section>
  );
}
