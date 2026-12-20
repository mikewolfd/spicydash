import type { LiveArchetypeDossier } from '../../types/entities';
import {
  isPlainLeftClick,
  jumpToSectionById,
} from '../../utils/destinationModel';
import { StatGrid } from '../ui/StatGrid';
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

  return (
    <section aria-label="Key record metrics">
      <StatGrid>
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
                coverage={st.coverage}
                href={`#${resolvedTargetId}`}
                ariaLabel={`${st.value}${st.unit ? ` ${st.unit}` : ''} ${st.label.toLowerCase()}, jump to section`}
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
              coverage={st.coverage}
            />
          );
        })}
      </StatGrid>
    </section>
  );
}
