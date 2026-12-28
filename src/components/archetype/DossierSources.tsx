import { RecordCredits } from '../ui/RecordEvidence';
import { Database } from 'lucide-react';
import type { LiveArchetypeDossier } from '../../types/entities';
import { isValidEntityId } from '../../utils/entities/transport';
import { citedSourceOfTable } from '../../utils/citation';
import { formatDisplayRecordTitle } from '../../utils/dataTypeVisuals';
import { formatCatalogUpdatedLabel } from '../../utils/formatters';
import { CopyCitation } from '../CopyCitation';
import { Button } from '../ui/Button';
import { ControlRow } from '../ui/ControlRow';

interface DossierSourcesProps {
  dossier: LiveArchetypeDossier;
  onOpenCatalogDrawer?: (record: LiveArchetypeDossier) => void;
}

/** The end of a record's page: where its facts come from and how to cite it. */
export function DossierSources({ dossier, onOpenCatalogDrawer }: DossierSourcesProps) {
  const witnessId = [dossier.graphNodeId, dossier.key].find(isValidEntityId);
  // The banner at the top gives the date of saved data.
  const dataDateLabel = dossier.staleData ? undefined : formatCatalogUpdatedLabel(dossier.dataDate);

  return (
    <section aria-labelledby="record-sources-heading" className="mt-8 border-t border-line pt-5">
      <h2 id="record-sources-heading" className="text-sm font-semibold text-ink">
        Check or cite this page
      </h2>
      {dataDateLabel && <p className="mt-1 text-xs text-ink-muted">{dataDateLabel}</p>}
      <RecordCredits credits={dossier.credits} />
      <ControlRow className="mt-3">
        {onOpenCatalogDrawer && dossier.ddkTables.length > 0 && (
          <Button variant="secondary" onClick={() => onOpenCatalogDrawer(dossier)}>
            <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>View source tables</span>
          </Button>
        )}
        <CopyCitation
          recordId={witnessId}
          source={citedSourceOfTable(dossier.servingTable) ?? citedSourceOfTable(dossier.ddkTables[0]?.tableName)}
          coverage={dataDateLabel && `site data refreshed ${dossier.dataDate}`}
          title={formatDisplayRecordTitle(dossier.title)}
        />
      </ControlRow>
    </section>
  );
}
