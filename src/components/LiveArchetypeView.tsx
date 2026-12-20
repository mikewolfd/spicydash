import { ArrowLeft } from 'lucide-react';
import { useArchetypeDossier } from '../hooks/useArchetypeDossier';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  InsightDashboard,
  LiveArchetypeDossier,
  TopicLens,
} from '../types/entities';
import type { ArchetypeRelState } from '../utils/destinationModel';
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
import { NotFoundView } from './NotFoundView';
import { Card } from './ui/Card';

interface LiveArchetypeViewProps {
  archetype: EntityArchetypeId;
  entityKey: string;
  relState?: ArchetypeRelState;
  onRelStateChange?: (state: ArchetypeRelState) => void;
  onTitleResolved?: (title: string) => void;
  onBack: () => void;
  onGoHome?: () => void;
  backLabel: string;
  searchQuery?: string;
  onSearchQueryChange?: (val: string) => void;
  onSubmitSearch?: (query: string) => void;
  onOpenInsight?: (insight: InsightDashboard) => void;
  onOpenTopic?: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  onOpenCatalogDrawer?: (record: LiveArchetypeDossier) => void;
  insights?: InsightDashboard[];
}

export function LiveArchetypeView({
  archetype,
  entityKey,
  relState,
  onRelStateChange,
  onTitleResolved,
  onBack,
  onGoHome,
  backLabel,
  searchQuery = '',
  onSearchQueryChange,
  onSubmitSearch,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  onOpenCatalogDrawer,
  insights = [],
}: LiveArchetypeViewProps) {
  const state = useArchetypeDossier(archetype, entityKey, {
    initialRelState: relState,
    onRelStateChange,
    onTitleResolved,
  });
  const { dossier } = state;

  if (dossier && dossier.notFound) {
    return (
      <NotFoundView
        heading="Record not found"
        detail={`No ${dossier.archetypeLabel.toLowerCase()} record was found for ID “${entityKey}”. Check the identifier or search by name below.`}
        backLabel={backLabel}
        onBack={onBack}
        onGoHome={onGoHome ?? onBack}
        searchQuery={searchQuery}
        onSearchQueryChange={onSearchQueryChange ?? (() => undefined)}
        onSubmitSearch={onSubmitSearch ?? (() => undefined)}
        onOpenInsight={onOpenInsight}
        onOpenTopic={onOpenTopic}
        onOpenArchetype={onOpenArchetype}
        insights={insights}
      />
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-5 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 text-sm font-medium text-ink-secondary hover:text-link rounded-sm cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
      </div>

      {state.loading && !dossier ? (
        <Card as="section" className="mt-8 p-8 text-center">
          <p className="font-editorial text-xl text-ink">
            Loading public record…
          </p>
          <p className="mt-1 text-sm text-ink-secondary">
            Querying source federal tables for this record.
          </p>
        </Card>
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
        <div className="mt-6 space-y-6">
          <DossierHeader
            archetype={archetype}
            dossier={dossier}
            onOpenCatalogDrawer={onOpenCatalogDrawer}
            deferredSummaryText={state.deferredSummaryText}
            deferredSummaryLoading={state.deferredSummaryLoading}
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
