import type { LiveArchetypeDossier } from '../../types/entities';
import {
  isPlainLeftClick,
  jumpToSectionById,
} from '../../utils/destinationModel';
import { buildStatSourceCaption, currentPageHref } from '../blocks/statTileProps';
import { StatGrid } from '../ui/StatGrid';
import { StatTile } from '../ui/StatTile';

interface DossierStatsStripProps {
  dossier: LiveArchetypeDossier;
  dataDateLabel?: string;
  onJumpToRelationships: (filterRole?: string) => void;
}

export function DossierStatsStrip({
  dossier,
  dataDateLabel,
  onJumpToRelationships,
}: DossierStatsStripProps) {
  // The total of all links says little next to a figure that names what they are.
  const named = dossier.stats.filter((st) => st.filterRole !== 'all');
  const stats = named.length > 0 ? named : dossier.stats;
  if (stats.length === 0) return null;
  const fallbackSourceTable = dossier.ddkTables[0]?.tableName || dossier.servingTable;

  return (
    <section aria-label="Key record metrics">
      <StatGrid>
        {stats.map((st) => {
          const sourceCaption = buildStatSourceCaption(st, {
            fallbackSourceTable,
            pageDateLabel: dataDateLabel,
          });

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
                sourceCaption={sourceCaption}
                coverage={st.coverage}
                href={currentPageHref()}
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
              sourceCaption={sourceCaption}
              coverage={st.coverage}
            />
          );
        })}
      </StatGrid>
    </section>
  );
}
