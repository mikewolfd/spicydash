import { ArrowLeft, Database } from 'lucide-react';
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
      ariaLabel="Supporting records availability"
      className="bg-paper"
    >
      <h2 className="font-editorial font-normal text-xl text-ink">
        Nothing else found about this record
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary max-w-2xl">
        It is listed in a public registry, but no other record we hold names it. Search its name to check for similar ones.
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
