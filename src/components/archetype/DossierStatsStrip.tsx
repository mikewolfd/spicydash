import type { LiveArchetypeDossier } from '../../types/entities';
import {
  isPlainLeftClick,
  jumpToSectionById,
} from '../../utils/destinationModel';
import {
  extractSourceTableFromNote,
  formatSourceAttributionLine,
} from '../../utils/homepageFormatting';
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
  if (dossier.stats.length === 0) return null;
  const fallbackSourceTable = dossier.ddkTables[0]?.tableName || dossier.servingTable;

  return (
    <section aria-label="Key record metrics">
      <StatGrid>
        {dossier.stats.map((st) => {
          const existingText = `${st.label} ${st.plainNote ?? ''} ${st.scopeNote ?? ''}`;
          const hasPeriodOrDate =
            /\b(?:FY\s?\d{2,4}|18\d{2}|19\d{2}|20\d{2}|as of|catalog updated|all-time|current)\b/i.test(
              existingText
            );
          const sourceCaption =
            formatSourceAttributionLine({
              sourceTable: extractSourceTableFromNote(st.stafferNote),
              fallbackSourceTable,
              dataDateLabel: hasPeriodOrDate ? undefined : dataDateLabel,
              includePrefix: false,
            }) ?? undefined;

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
                href={`#${resolvedTargetId}`}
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
