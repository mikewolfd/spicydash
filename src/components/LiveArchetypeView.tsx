import { ArrowLeft } from 'lucide-react';
import { useArchetypeDossier } from '../hooks/useArchetypeDossier';
import type { EntityArchetypeId } from '../types/navigation';
import type { LiveArchetypeDossier } from '../types/entities';
import { DossierEmptyNotice } from './archetype/DossierEmptyNotice';
import { DossierEvidenceTable } from './archetype/DossierEvidenceTable';
import { DossierHeader } from './archetype/DossierHeader';
import {
  DossierLineageSection,
  DossierTwoHopSection,
} from './archetype/DossierLineageAndPaths';
import { DossierRelationshipsSection } from './archetype/DossierRelationshipsSection';
import { DossierStatsStrip } from './archetype/DossierStatsStrip';
import { ConnectionTracerBlock } from './blocks/ConnectionTracerBlock';
import { ExecutiveOrderDocumentBlock } from './blocks/ExecutiveOrderDocumentBlock';
import { LiveErrorPanel } from './blocks/LiveErrorPanel';

interface LiveArchetypeViewProps {
  archetype: EntityArchetypeId;
  entityKey: string;
  onBack: () => void;
  backLabel: string;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  onOpenCatalogDrawer?: (record: LiveArchetypeDossier) => void;
}

export function LiveArchetypeView({
  archetype,
  entityKey,
  onBack,
  backLabel,
  onOpenArchetype,
  onOpenCatalogDrawer,
}: LiveArchetypeViewProps) {
  const state = useArchetypeDossier(archetype, entityKey);
  const { dossier } = state;

  return (
    <main className="mx-auto max-w-[1160px] px-4 sm:px-6 pt-6 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#dfe5dc]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4f6055] hover:text-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-xs cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
      </div>

      {state.loading && !dossier ? (
        <div className="mt-8 rounded-xl border border-[#dfe5dc] bg-white p-10 text-center">
          <p className="font-editorial text-xl text-[#1a211d]">
            Loading public record...
          </p>
          <p className="mt-1 text-xs text-[#4f6055]">
            Querying source federal tables for this record.
          </p>
        </div>
      ) : state.error && !dossier ? (
        <div className="mt-8">
          <LiveErrorPanel
            title="Could not load this public record"
            detail={state.error}
            onRetry={state.retry}
            retryLabel="Retry record fetch"
          />
        </div>
      ) : dossier ? (
        <div className="mt-7 space-y-8">
          <DossierHeader
            archetype={archetype}
            dossier={dossier}
            onOpenCatalogDrawer={onOpenCatalogDrawer}
          />

          <DossierStatsStrip
            dossier={dossier}
            onJumpToRelationships={(filterRole) =>
              state.resetRelationshipFilters(filterRole)
            }
          />

          {dossier.documentContent && (
            <ExecutiveOrderDocumentBlock
              content={dossier.documentContent}
              onOpenArchetype={onOpenArchetype}
            />
          )}

          {dossier.archetype === 'federal-agency' &&
            dossier.tables.map((tbl) => (
              <DossierEvidenceTable key={`primary-${tbl.id}`} tbl={tbl} />
            ))}

          {dossier.lineageStages && dossier.lineageStages.length > 0 && (
            <DossierLineageSection stages={dossier.lineageStages} />
          )}

          <DossierRelationshipsSection
            dossier={dossier}
            relPageData={state.relPageData}
            relLoading={state.relLoading}
            relError={state.relError}
            onRetryRelationships={state.retryRelationships}
            activeRoleFilter={state.activeRoleFilter}
            relSearchText={state.relSearchText}
            relSubmittedQuery={state.relSubmittedQuery}
            roleFilterOptions={state.roleFilterOptions}
            activeRelationships={state.activeRelationships}
            mergedDestinations={state.mergedDestinations}
            groupedRelationships={state.groupedRelationships}
            expandedRelGroups={state.expandedRelGroups}
            onSearchTextChange={state.setRelSearchText}
            onSubmitSearch={() => {
              state.setRelSubmittedQuery(state.relSearchText.trim());
              state.setRelPage(1);
            }}
            onResetFilters={() => state.resetRelationshipFilters('all')}
            onSelectRole={(roleId) => {
              state.setActiveRoleFilter(roleId);
              state.setRelPage(1);
            }}
            onToggleGroup={state.toggleRelGroup}
            onPageChange={state.setRelPage}
          />

          <DossierTwoHopSection dossier={dossier} />

          {dossier.inConnectionGraph && (
            <ConnectionTracerBlock
              sectionId="dossier-connection-tracer"
              anchorKey={dossier.graphNodeId ?? dossier.key}
              anchorLabel={dossier.title}
              suggestedTargets={dossier.notableTwoHopPaths?.map((p) => p.target)}
              onOpenArchetype={onOpenArchetype}
            />
          )}

          {dossier.archetype !== 'federal-agency' &&
            state.secondaryTables.map((tbl) => (
              <DossierEvidenceTable key={tbl.id} tbl={tbl} />
            ))}

          {(dossier.notFound || !state.hasSupportingEvidence) && (
            <DossierEmptyNotice
              dossier={dossier}
              backLabel={backLabel}
              onBack={onBack}
              onOpenCatalogDrawer={onOpenCatalogDrawer}
            />
          )}
        </div>
      ) : null}
    </main>
  );
}
