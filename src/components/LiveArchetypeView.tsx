import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { getRecordTypeLabel } from '../data/recordTypeLabels';
import { useArchetypeDossier } from '../hooks/useArchetypeDossier';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  InsightDashboard,
  LiveArchetypeDossier,
  TopicLens,
} from '../types/entities';
import { formatDisplayRecordTitle } from '../utils/dataTypeVisuals';
import { jumpToSectionById, type ArchetypeRelState } from '../utils/destinationModel';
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
import { NotFoundView } from './NotFoundView';
import { AsyncState } from './ui/AsyncState';
import { Button } from './ui/Button';
import { GlossaryPageProvider } from './ui/TermDef';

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

interface ProfileSectionTocProps {
  tocItems: Array<{ id: string; label: string }>;
  collapsedTables: LiveArchetypeDossier['tables'];
  openAllSections: boolean;
  onOpenAll: () => void;
  onToggleAll: () => void;
}

function ProfileSectionToc({
  tocItems,
  collapsedTables,
  openAllSections,
  onOpenAll,
  onToggleAll,
}: ProfileSectionTocProps) {
  if (tocItems.length <= 2) return null;
  return (
    <nav
      aria-label="Jump to section"
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-subtle px-4 py-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold text-ink-secondary">Sections:</span>
        {tocItems.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            onClick={(e) => {
              e.preventDefault();
              if (collapsedTables.some((t) => t.id === item.id)) onOpenAll();
              requestAnimationFrame(() => jumpToSectionById(item.id));
            }}
            className="text-link underline underline-offset-2 decoration-line hover:decoration-accent-line"
          >
            {item.label}
          </a>
        ))}
      </div>
      {collapsedTables.length > 0 && (
        <Button variant="secondary" size="compact" onClick={onToggleAll}>
          {openAllSections
            ? 'Collapse extra sections'
            : `Open all sections (${collapsedTables.length} more)`}
        </Button>
      )}
    </nav>
  );
}

function getProfilePrimaryJump(
  dossier: LiveArchetypeDossier | null,
  primaryTables: LiveArchetypeDossier['tables']
): { targetId: string | null; label: string | null } {
  if (primaryTables[0]) {
    return {
      targetId: primaryTables[0].id,
      label: `View ${primaryTables[0].title.toLowerCase()}`,
    };
  }
  if (dossier?.documentContent) {
    return { targetId: 'executive-order-document', label: 'Read order text' };
  }
  if (dossier && dossier.relationships.length > 0) {
    return { targetId: 'profile-relationships', label: 'View connections' };
  }
  return { targetId: null, label: null };
}

function buildProfileTocItems(
  dossier: LiveArchetypeDossier | null,
  primaryTables: LiveArchetypeDossier['tables'],
  collapsedTables: LiveArchetypeDossier['tables']
): Array<{ id: string; label: string }> {
  if (!dossier) return [];
  return [
    ...primaryTables.map((t) => ({ id: t.id, label: t.title })),
    ...(dossier.relationships.length > 0
      ? [{ id: 'profile-relationships', label: 'Connections' }]
      : []),
    ...collapsedTables.map((t) => ({ id: t.id, label: t.title })),
  ];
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
  const [openAllSections, setOpenAllSections] = useState(false);
  const state = useArchetypeDossier(archetype, entityKey, {
    initialRelState: relState,
    onRelStateChange,
    onTitleResolved,
  });
  const { dossier } = state;

  useEffect(() => {
    setOpenAllSections(false);
  }, [archetype, entityKey]);

  useEffect(() => {
    const onBeforePrint = () => setOpenAllSections(true);
    window.addEventListener('beforeprint', onBeforePrint);
    return () => window.removeEventListener('beforeprint', onBeforePrint);
  }, []);

  const singularLabel = getRecordTypeLabel(archetype, 1);
  const capitalizedLabel = singularLabel.charAt(0).toUpperCase() + singularLabel.slice(1);

  if (dossier && dossier.notFound) {
    return (
      <NotFoundView
        heading="Record not found"
        detail={`No ${singularLabel} was found for ID “${entityKey}”. Check the identifier or search by name below.`}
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

  const persistentHeading = dossier
    ? formatDisplayRecordTitle(dossier.title)
    : state.error && !state.errorRetryable
      ? `${capitalizedLabel} not found`
      : capitalizedLabel;

  const allTables = dossier
    ? dossier.archetype === 'federal-agency'
      ? dossier.tables
      : state.secondaryTables
    : [];
  const primaryTables = allTables.slice(0, 2);
  const collapsedTables = allTables.slice(2);
  const { targetId: primaryJumpTargetId, label: primaryJumpLabel } =
    getProfilePrimaryJump(dossier, primaryTables);
  const tocItems = buildProfileTocItems(dossier, primaryTables, collapsedTables);

  return (
    <GlossaryPageProvider resetKey={`${archetype}:${entityKey}`}>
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

        {/* Single persistent h1 stays mounted across loading -> error -> loaded (M1) */}
        <h1 className="mt-6 font-editorial font-normal text-2xl sm:text-3xl text-ink leading-tight">
          {persistentHeading}
        </h1>

        {state.loading && !dossier ? (
          <AsyncState
            kind={state.slow ? 'slow' : 'loading'}
            subject={`this ${singularLabel}`}
            variant="card"
            rows={4}
            className="mt-4"
          />
        ) : state.error && !dossier ? (
          <div className="mt-4">
            <AsyncState
              kind={state.errorRetryable ? 'failed' : 'not-found'}
              subject={`this ${singularLabel}`}
              title={
                state.errorRetryable
                  ? `Could not load this ${singularLabel}`
                  : undefined
              }
              detail={state.error}
              retryable={state.errorRetryable}
              onRetry={state.errorRetryable ? state.retry : undefined}
              retryLabel="Retry record fetch"
            />
          </div>
        ) : dossier ? (
          <div className="mt-4 space-y-6">
            <DossierHeader
              archetype={archetype}
              dossier={dossier}
              onOpenCatalogDrawer={onOpenCatalogDrawer}
              deferredSummaryText={state.deferredSummaryText}
              deferredSummaryLoading={state.deferredSummaryLoading}
              omitHeading
              primaryJumpTargetId={primaryJumpTargetId}
              primaryJumpLabel={primaryJumpLabel}
            />

            <DossierStatsStrip
              dossier={dossier}
              onJumpToRelationships={(filterRole) =>
                state.resetRelationshipFilters(filterRole)
              }
            />

            <ProfileSectionToc
              tocItems={tocItems}
              collapsedTables={collapsedTables}
              openAllSections={openAllSections}
              onOpenAll={() => setOpenAllSections(true)}
              onToggleAll={() => setOpenAllSections((v) => !v)}
            />

            {dossier.documentContent && (
              <ExecutiveOrderDocumentBlock
                content={dossier.documentContent}
                onOpenArchetype={onOpenArchetype}
              />
            )}

            {dossier.archetype === 'federal-agency' &&
              primaryTables.map((tbl) => (
                <DossierEvidenceTable key={`primary-${tbl.id}`} tbl={tbl} />
              ))}

            {dossier.lineageStages && dossier.lineageStages.length > 0 && (
              <DossierLineageSection stages={dossier.lineageStages} />
            )}

            <DossierRelationshipsSection
              dossier={dossier}
              relPageData={state.relPageData}
              relLoading={state.relLoading}
              relSlow={state.relSlow}
              relError={state.relError}
              relRetryable={state.relRetryable}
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
              primaryTables.map((tbl) => (
                <DossierEvidenceTable key={tbl.id} tbl={tbl} />
              ))}

            {collapsedTables.map((tbl) => (
              <DossierEvidenceTable
                key={`extra-${tbl.id}`}
                tbl={tbl}
                defaultCollapsed={!openAllSections}
                forceExpanded={openAllSections}
              />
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
    </GlossaryPageProvider>
  );
}
