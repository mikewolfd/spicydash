import { ArrowLeft } from 'lucide-react';
import { SITE_NAME } from '../../data/siteName';
import type { LiveArchetypeDossier } from '../../types/entities';
import { ActionDestination } from '../ActionDestination';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ControlRow } from '../ui/ControlRow';

interface DossierEmptyNoticeProps {
  dossier: LiveArchetypeDossier;
  backLabel: string;
  onBack: () => void;
}

export function DossierEmptyNotice({
  dossier,
  backLabel,
  onBack,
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
        It is listed in a public registry, but no other record on {SITE_NAME} names it. Search its name to check for similar ones.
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
      </ControlRow>
    </Card>
  );
}
