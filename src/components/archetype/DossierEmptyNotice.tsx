import { ArrowLeft, Database } from 'lucide-react';
import { getRecordTypeLabel } from '../../data/recordTypeLabels';
import type { LiveArchetypeDossier } from '../../types/entities';
import { ActionDestination } from '../ActionDestination';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ControlRow } from '../ui/ControlRow';

interface DossierEmptyNoticeProps {
  dossier: LiveArchetypeDossier;
  backLabel: string;
  onBack: () => void;
  onOpenCatalogDrawer?: (record: LiveArchetypeDossier) => void;
}

export function DossierEmptyNotice({
  dossier,
  backLabel,
  onBack,
  onOpenCatalogDrawer,
}: DossierEmptyNoticeProps) {
  return (
    <Card
      as="section"
      ariaLabel={
        dossier.notFound ? 'Record not found' : 'Supporting records availability'
      }
      className="bg-paper"
    >
      <h2 className="font-editorial font-normal text-xl text-ink">
        {dossier.notFound
          ? `No matching ${getRecordTypeLabel(dossier.archetype)} found`
          : 'No linked records in this release'}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary max-w-2xl">
        {dossier.notFound
          ? `The directory has no exact match for “${dossier.title}”. Search by name or another identifier.`
          : 'The directory lists this record. Search its name to find related entries in other sources.'}
      </p>
      <ControlRow className="mt-4">
        <ActionDestination
          destination={{
            kind: 'search',
            query: dossier.suggestedSearchQuery ?? dossier.title,
          }}
          text={dossier.suggestedSearchQuery ?? dossier.title}
        />
        <Button variant="secondary" onClick={onBack}>
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{backLabel}</span>
        </Button>
        {onOpenCatalogDrawer && dossier.ddkTables.length > 0 && (
          <Button
            variant="secondary"
            onClick={() => onOpenCatalogDrawer(dossier)}
          >
            <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Inspect source tables</span>
          </Button>
        )}
      </ControlRow>
    </Card>
  );
}
