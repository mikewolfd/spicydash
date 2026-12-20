import { ArrowLeft, Database } from 'lucide-react';
import type { LiveArchetypeDossier } from '../../types/entities';
import { ActionDestination } from '../ActionDestination';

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
    <section
      aria-label={
        dossier.notFound ? 'Record not found' : 'Supporting records availability'
      }
      className="rounded-xl border border-[#dfe5dc] bg-[#fcfcf7] p-6"
    >
      <h2 className="font-editorial font-normal text-xl text-[#1a211d]">
        {dossier.notFound
          ? `No matching ${dossier.archetypeLabel.toLowerCase()} record found`
          : 'No linked records in this release'}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-[#4f6055] max-w-2xl">
        {dossier.notFound
          ? `The directory has no exact match for “${dossier.title}”. Search by name or another identifier.`
          : 'The directory lists this record. Search its name to find related entries in other sources.'}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <ActionDestination
          destination={{
            kind: 'search',
            query: dossier.suggestedSearchQuery ?? dossier.title,
          }}
          text={dossier.suggestedSearchQuery ?? dossier.title}
        />
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3.5 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
        {onOpenCatalogDrawer && dossier.ddkTables.length > 0 && (
          <button
            type="button"
            onClick={() => onOpenCatalogDrawer(dossier)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#245c3a] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1b472c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Inspect source tables</span>
          </button>
        )}
      </div>
    </section>
  );
}
