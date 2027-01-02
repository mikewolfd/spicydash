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

          // Preserve explicit scoped labels (e.g. "Not in 2024 log", "0 (2024 only)") instead of StatTile's generic fallback.
          const hasScopedOverride =
            (st.coverage?.state === 'not_covered' || st.coverage?.state === 'confirmed_empty') &&
            typeof st.value === 'string' &&
            st.value !== 'Not covered' &&
            st.value !== '0';
          const tileCoverage = hasScopedOverride ? undefined : st.coverage;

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
                coverage={tileCoverage}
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
              coverage={tileCoverage}
            />
          );
        })}
      </StatGrid>
    </section>
  );
}
