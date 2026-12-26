import { useEffect, useState } from 'react';
import { ArrowLeft, GitBranch } from 'lucide-react';
import { getRecordTypeLabel } from '../data/recordTypeLabels';
import { useArchetypeDossier } from '../hooks/useArchetypeDossier';
import { clearTracerUrlState, hasTracerUrlState } from '../hooks/useConnectionTracer';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  InsightDashboard,
  LiveArchetypeDossier,
  TopicLens,
} from '../types/entities';
import type { DataTableSection } from '../types/visualizations';
import { formatActionHeadingLabel } from '../utils/atAGlanceSummary';
import { formatUtcShortDate } from '../utils/civicPrimitives';
import { formatDisplayRecordTitle } from '../utils/dataTypeVisuals';
import { jumpToSectionById, type ArchetypeRelState } from '../utils/destinationModel';
import {
  buildDossierAppearsIn,
  buildDossierPolicyTopics,
} from '../utils/dossierAppearsIn';
import { formatReadableDate } from '../utils/homepageFormatting';
import { buildRecordNextQuestions, shortRecordLabel } from '../utils/recordNextQuestions';
import { findOfficialPage } from '../utils/officialRecordLinks';
import { entityIdOf } from '../utils/entities/format';
import { endSentence } from '../utils/readerText';
import { isDefinedRecordType } from '../data/recordDefinitions';
import { sisterLinkOfRecord } from '../utils/sisterLinks';
import { DossierEmptyNotice } from './archetype/DossierEmptyNotice';
import { DossierEvidenceTable } from './archetype/DossierEvidenceTable';
import { DossierHeader, DossierLeadPlaceholder } from './archetype/DossierHeader';
import { DossierLead } from './archetype/DossierLead';
import { DossierSources } from './archetype/DossierSources';
import { AgencyHistorySection } from './archetype/AgencyHistorySection';
import { DossierLineageSection } from './archetype/DossierLineageAndPaths';
import { DossierRelationshipsSection } from './archetype/DossierRelationshipsSection';
import { DossierStatsStrip } from './archetype/DossierStatsStrip';
import { MoreConnectionsSection } from './archetype/MoreConnectionsSection';
import { RecordCharts } from './archetype/RecordCharts';
import { RecordPassageSection } from './archetype/RecordPassageSection';
import { RecordVideosSection } from './archetype/RecordVideosSection';
import { buildRecordCharts } from './archetype/buildRecordCharts';
import { MEMBER_VOTES_SECTION_ID, MemberVotesSection } from './archetype/MemberVotesSection';
import { UnreadSourcesNotice } from './archetype/UnreadSourcesNotice';
import { ConnectionTracerBlock } from './blocks/ConnectionTracerBlock';
import { ExecutiveOrderDocumentBlock } from './blocks/ExecutiveOrderDocumentBlock';
import { NotFoundView } from './NotFoundView';
import { SisterSiteNote } from './SisterSites';
import { AsyncState } from './ui/AsyncState';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { SelectField } from './ui/ControlRow';
import { NextQuestions } from './ui/NextQuestions';
import { RecordHeading } from './ui/RecordHeading';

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
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  onOpenCatalogDrawer?: (record: LiveArchetypeDossier) => void;
  insights?: InsightDashboard[];
  topics?: TopicLens[];
  /** When true, AppMainRouter renders the single persistent <main>, back button, and <h1> outside Suspense (N9). */
  omitShellHeading?: boolean;
}

/** A page with fewer sections is short enough to scroll through, with every section open. */
const SECTIONS_FOR_MENU = 5;

interface ProfileSectionTocProps {
  tocItems: Array<{ id: string; label: string }>;
  collapsedCount: number;
  openAllSections: boolean;
  onOpenItem: (id: string) => void;
  onToggleAll: () => void;
}

function ProfileSectionToc({
  tocItems,
  collapsedCount,
  openAllSections,
  onOpenItem,
  onToggleAll,
}: ProfileSectionTocProps) {
  const hasExtras = collapsedCount > 1 || (openAllSections && collapsedCount > 0);
  if (tocItems.length < SECTIONS_FOR_MENU && !hasExtras) return null;
  const openItem = (id: string) => {
    onOpenItem(id);
    requestAnimationFrame(() => jumpToSectionById(id));
  };
  return (
    <nav
      aria-label="Jump to section"
      className="flex flex-col sm:flex-row sm:items-start justify-between gap-x-6 gap-y-3 border-y border-line py-3"
    >
      <div className="sm:hidden">
        <label htmlFor="profile-section-select" className="text-xs font-semibold text-ink-secondary">
          On this page
        </label>
        <SelectField
          id="profile-section-select"
          value=""
          onChange={(e) => openItem(e.target.value)}
          className="mt-1 w-full"
        >
          <option value="" disabled>
            Go to one of {tocItems.length} sections
          </option>
          {tocItems.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="hidden sm:flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <span className="font-semibold text-ink">On this page</span>
        {tocItems.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            onClick={(e) => {
              e.preventDefault();
              openItem(item.id);
            }}
            className="inline-flex min-h-7 items-center text-link underline-offset-2 hover:underline"
          >
            {item.label}
          </a>
        ))}
      </div>
      {hasExtras && (
        <Button variant="secondary" size="compact" className="shrink-0" onClick={onToggleAll}>
          {openAllSections
            ? 'Collapse extra sections'
            : `Open all sections (${collapsedCount} more)`}
        </Button>
      )}
    </nav>
  );
}

/** Lists of other names help to check a match. Nobody opens a page to read them first. */
const NAME_TABLE_IDS: ReadonlySet<string> = new Set(['directory-names', 'member-names', 'committee-names']);

function getProfilePrimaryJump(
  dossier: LiveArchetypeDossier | null,
  primaryTables: LiveArchetypeDossier['tables']
): { targetId: string | null; label: string | null } {
  if (dossier?.videos) return { targetId: dossier.videos.id, label: dossier.videos.title };
  const table = primaryTables.find((t) => t.rows.length > 0 && !NAME_TABLE_IDS.has(t.id));
  if (table) {
    return { targetId: table.id, label: formatActionHeadingLabel('View', table.title) };
  }
  if (dossier?.documentContent) {
    return { targetId: 'executive-order-document', label: 'Read order text' };
  }
  if (dossier && dossier.relationships.length > 0) {
    return { targetId: 'profile-relationships', label: 'View connections' };
  }
  return { targetId: null, label: null };
}

/** The number that files a person's votes. Officials who once served in Congress have one too. */
function findVotingRecordId(dossier: LiveArchetypeDossier): string | undefined {
  const { value = '' } = dossier.identifiers.find(({ label }) => label === 'Bioguide ID') ?? {};
  return /^[A-Z]\d{6}$/.test(value) ? value : undefined;
}

function buildProfileTocItems(
  dossier: LiveArchetypeDossier | null,
  primaryTables: LiveArchetypeDossier['tables'],
  collapsedTables: LiveArchetypeDossier['tables']
): Array<{ id: string; label: string }> {
  if (!dossier) return [];
  return [
    ...(dossier.videos ? [{ id: dossier.videos.id, label: dossier.videos.title }] : []),
    ...primaryTables.map((t) => ({ id: t.id, label: t.title })),
    ...(findVotingRecordId(dossier)
      ? [{ id: MEMBER_VOTES_SECTION_ID, label: 'Voting record' }]
      : []),
    ...(dossier.relationships.length > 0
      ? [{ id: 'profile-relationships', label: 'Connections' }]
      : []),
    ...(dossier.inConnectionGraph
      ? [{ id: 'dossier-connection-tracer', label: 'Connection tracer' }]
      : []),
    ...collapsedTables.map((t) => ({ id: t.id, label: t.title })),
  ];
}

function CollapsedTracerCard({
  title,
  onOpen,
}: {
  title: string;
  onOpen: () => void;
}) {
  return (
    <Card as="section" id="dossier-connection-tracer" className="scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-editorial font-semibold text-xl text-ink">
            Connection tracer and shared connections
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            See shared connections, key people and groups linking to outside institutions, or trace a path from {endSentence(title)}
          </p>
        </div>
        <Button variant="secondary" onClick={onOpen}>
          <GitBranch className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Open connection tracer</span>
        </Button>
      </div>
    </Card>
  );
}

function StandaloneProfileShell({
  backLabel,
  onBack,
  heading,
  omitShellHeading,
  children,
}: {
  backLabel: string;
  onBack: () => void;
  heading: string;
  omitShellHeading: boolean;
  children: React.ReactNode;
}) {
  if (omitShellHeading) {
    return <>{children}</>;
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
      <RecordHeading title={heading} className="mt-6" />
      {children}
    </main>
  );
}

function ProfileStatusBlock({
  loading,
  slow,
  error,
  errorRetryable,
  subject,
  retryLabel,
  onRetry,
}: {
  loading: boolean;
  slow: boolean;
  error: string | null;
  errorRetryable: boolean;
  subject: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <AsyncState
        kind={slow ? 'slow' : 'loading'}
        subject={subject}
        variant="card"
        rows={4}
        onRetry={onRetry}
      />
    );
  }
  return (
    <AsyncState
      kind={errorRetryable ? 'failed' : 'not-found'}
      subject={subject}
      title={errorRetryable ? `Could not load ${subject}` : undefined}
      detail={error ?? undefined}
      retryable={errorRetryable}
      onRetry={errorRetryable ? onRetry : undefined}
      retryLabel={retryLabel}
    />
  );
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
  topics = [],
  omitShellHeading = false,
}: LiveArchetypeViewProps) {
  const [openAllSections, setOpenAllSections] = useState(false);
  const [openSectionIds, setOpenSectionIds] = useState<ReadonlySet<string>>(new Set());
  const [showTracer, setShowTracer] = useState(hasTracerUrlState);
  const [shownRecord, setShownRecord] = useState(`${archetype}:${entityKey}`);
  if (shownRecord !== `${archetype}:${entityKey}`) {
    setShownRecord(`${archetype}:${entityKey}`);
    setOpenAllSections(false);
    setOpenSectionIds(new Set());
    setShowTracer(hasTracerUrlState());
  }
  const state = useArchetypeDossier(archetype, entityKey, {
    relState,
    onRelStateChange,
    onTitleResolved,
  });
  const { dossier } = state;
  // A policy topic has one page. Old addresses of the term's record open it, without a stop on the way back.
  const topicSlug = dossier?.topicSlug;
  /** What heads the page, before and after the rest of it is here. */
  const opening = topicSlug ? null : dossier ?? state.opening;

  useEffect(() => {
    const onBeforePrint = () => {
      setOpenAllSections(true);
      setShowTracer(true);
    };
    window.addEventListener('beforeprint', onBeforePrint);
    return () => window.removeEventListener('beforeprint', onBeforePrint);
  }, []);

  useEffect(() => {
    if (topicSlug) window.location.replace(`#/topic/${encodeURIComponent(topicSlug)}`);
  }, [topicSlug]);

  const singularLabel = getRecordTypeLabel(archetype, 1);
  const capitalizedLabel = singularLabel.charAt(0).toUpperCase() + singularLabel.slice(1);

  useEffect(() => {
    if (state.notFound || dossier?.notFound) {
      onTitleResolved?.('Record not found');
    } else if (state.error && !state.errorRetryable && !opening) {
      onTitleResolved?.(`${capitalizedLabel} not found`);
    }
  }, [state.notFound, dossier?.notFound, opening, state.error, state.errorRetryable, capitalizedLabel, onTitleResolved]);

  if (state.notFound || dossier?.notFound) {
    return (
      <NotFoundView
        heading="Record not found"
        detail={`We could not find this ${singularLabel} in our records. Search by name or official ID below.`}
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
        topics={topics}
        omitShellHeading={omitShellHeading}
        officialPage={findOfficialPage(archetype, entityKey)}
      />
    );
  }

  const persistentHeading = opening
    ? formatDisplayRecordTitle(opening.title)
    : state.error && !state.errorRetryable
      ? `${capitalizedLabel} not found`
      : capitalizedLabel;

  const allTables = dossier
    ? dossier.archetype === 'federal-agency'
      ? dossier.tables
      : state.secondaryTables
    : [];
  const openTables = allTables.length < SECTIONS_FOR_MENU ? allTables.length : 2;
  const primaryTables = allTables.slice(0, openTables);
  const collapsedTables = allTables.slice(openTables);
  const collapsedCount =
    collapsedTables.filter((t) => !openSectionIds.has(t.id)).length +
    (dossier?.inConnectionGraph && !showTracer ? 1 : 0);
  const { targetId: primaryJumpTargetId, label: primaryJumpLabel } =
    getProfilePrimaryJump(dossier, primaryTables);
  const tocItems = buildProfileTocItems(dossier, primaryTables, collapsedTables);
  const tracerExpanded = showTracer || openAllSections;

  /** Opens the one section a link points at; the other extra sections stay closed. */
  function openSection(id: string) {
    if (id === 'dossier-connection-tracer') setShowTracer(true);
    else if (collapsedTables.some((t) => t.id === id)) {
      setOpenSectionIds((prev) => new Set(prev).add(id));
    }
  }

  const isWaiting = Boolean(topicSlug) || (!dossier && state.loading);
  const status = (isWaiting || (!dossier && state.error)) && (
    <ProfileStatusBlock
      loading={isWaiting}
      slow={state.slow}
      error={state.error}
      errorRetryable={state.errorRetryable}
      subject={opening ? 'the rest of this page' : `this ${singularLabel}`}
      retryLabel={opening ? 'Try again' : 'Retry record fetch'}
      onRetry={state.retry}
    />
  );

  const body = (
    <div className="mt-4 space-y-6">
      {opening && (
        <DossierHeader
          archetype={archetype}
          opening={opening}
          dossier={dossier}
          omitHeading
          lead={
            dossier ? (
              <DossierLead
                archetype={archetype}
                dossier={dossier}
                deferredSummaryText={state.deferredSummaryText}
                deferredSummaryLoading={state.deferredSummaryLoading}
                primaryJumpTargetId={primaryJumpTargetId}
                primaryJumpLabel={primaryJumpLabel}
                onOpenConnections={() => {
                  setShowTracer(true);
                  requestAnimationFrame(() => jumpToSectionById('dossier-connection-tracer'));
                }}
              />
            ) : isWaiting ? (
              <DossierLeadPlaceholder />
            ) : (
              status
            )
          }
        />
      )}
      {/* A failure takes the place of the first sentence, so the facts beside it do not move. */}
      {(isWaiting || !opening) && status}
      {opening && dossier && (
        <>
          {/* Under the header, which can be on screen already and must not move. */}
          <UnreadSourcesNotice tables={dossier.unreadTables} onRetry={state.retry} />
          <DossierEvidenceBlocks
            dossier={dossier}
            primaryTables={primaryTables}
            collapsedTables={collapsedTables}
            tocItems={tocItems}
            collapsedCount={collapsedCount}
            openAllSections={openAllSections}
            openSectionIds={openSectionIds}
            tracerExpanded={tracerExpanded}
            state={state}
            onOpenItem={openSection}
            onToggleAll={() => {
              const next = !openAllSections;
              setOpenAllSections(next);
              setOpenSectionIds(new Set());
              setShowTracer(next);
              if (!next) clearTracerUrlState();
            }}
            onOpenTracer={() => setShowTracer(true)}
            // The page of a defined type is whole without other records: its facts are the record.
            emptyNotice={
              !state.hasSupportingEvidence && !isDefinedRecordType(dossier.archetype) && (
                <DossierEmptyNotice dossier={dossier} backLabel={backLabel} onBack={onBack} />
              )
            }
          />

          <ProfileAppearsInSection dossier={dossier} />
          <NextQuestions
            className="mt-8"
            heading={`More about ${shortRecordLabel(dossier)}`}
            questions={buildRecordNextQuestions(dossier)}
            onSelectQuestion={(item) => {
              if (!item.href.startsWith('#') || item.href.startsWith('#/')) return false;
              const id = item.href.slice(1);
              openSection(id);
              requestAnimationFrame(() => jumpToSectionById(id));
              return true;
            }}
          />
          <SisterSiteNote link={sisterLinkOfRecord(dossier)} />
          <DossierSources dossier={dossier} onOpenCatalogDrawer={onOpenCatalogDrawer} />
        </>
      )}
    </div>
  );

  return (
    <StandaloneProfileShell
      backLabel={backLabel}
      onBack={onBack}
      heading={persistentHeading}
      omitShellHeading={omitShellHeading}
    >
      {body}
    </StandaloneProfileShell>
  );
}

function ProfileAppearsInSection({ dossier }: { dossier: LiveArchetypeDossier }) {
  const appearsIn = buildDossierAppearsIn(dossier);
  const topics = buildDossierPolicyTopics(dossier);
  if (appearsIn.length === 0 && topics.length === 0) return null;
  return (
    <section
      data-testid="profile-appears-in"
      aria-labelledby="profile-appears-in-heading"
      className="mt-8"
    >
      <Card>
        <h2 id="profile-appears-in-heading" className="font-editorial text-xl font-semibold text-ink">Appears in</h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Dashboards and policy topics linked to {endSentence(shortRecordLabel(dossier))}
        </p>
        {appearsIn.length > 0 && (
          <ul className="mt-3 grid grid-cols-1 gap-x-8 md:grid-cols-2">
            {appearsIn.map((item) => (
              <li key={item.slug} className="border-t border-line-subtle">
                <a
                  href={item.href}
                  className="group flex min-h-11 items-baseline justify-between gap-3 py-2.5 text-sm"
                >
                  <span className="min-w-0 font-medium text-link underline-offset-2 group-hover:underline">
                    {item.title}
                  </span>
                  <span className="shrink-0 text-xs text-ink-secondary tabular-nums">
                    {item.countLabel}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        {topics.length > 0 && (
          <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
            <span className="text-xs font-medium text-ink-secondary">Policy topics:</span>
            {topics.map((t) => (
              <a
                key={t.slug}
                href={t.href}
                className="inline-flex min-h-11 sm:min-h-8 items-center rounded-md bg-subtle px-2.5 text-xs font-medium text-link hover:bg-tint hover:underline"
              >
                {t.name}
              </a>
            ))}
          </div>
        )}
      </Card>
    </section>
  );
}

const RELATIONSHIP_SOURCE_RE = /projected[-_]relationships$/;

function DossierEvidenceBlocks({
  dossier,
  primaryTables,
  collapsedTables,
  tocItems,
  collapsedCount,
  openAllSections,
  openSectionIds,
  tracerExpanded,
  state,
  onOpenItem,
  onToggleAll,
  onOpenTracer,
  emptyNotice,
}: {
  dossier: LiveArchetypeDossier;
  primaryTables: LiveArchetypeDossier['tables'];
  collapsedTables: LiveArchetypeDossier['tables'];
  tocItems: Array<{ id: string; label: string }>;
  collapsedCount: number;
  openAllSections: boolean;
  openSectionIds: ReadonlySet<string>;
  tracerExpanded: boolean;
  state: ReturnType<typeof useArchetypeDossier>;
  onOpenItem: (id: string) => void;
  onToggleAll: () => void;
  onOpenTracer: () => void;
  /** Shown when the record has nothing else to list. */
  emptyNotice: React.ReactNode;
}) {
  const savedDataLabel = dossier.staleData?.asOf
    ? `Saved data from ${formatUtcShortDate(dossier.staleData.asOf) || 'an earlier load'}`
    : undefined;
  // dossier.asOfDate dates the relationship records only; tables and figures have other sources
  const relationshipDateLabel =
    savedDataLabel ??
    (dossier.asOfDate ? `As of ${formatReadableDate(dossier.asOfDate)}` : undefined);
  const tableDateLabel = (tbl: DataTableSection) => {
    if (savedDataLabel) return savedDataLabel;
    if (tbl.asOfDate) return `As of ${formatReadableDate(tbl.asOfDate)}`;
    return RELATIONSHIP_SOURCE_RE.test(tbl.sourceTable ?? '') ? relationshipDateLabel : undefined;
  };
  const fallbackSourceTable = dossier.ddkTables[0]?.tableName || dossier.servingTable;
  const votingRecordId = findVotingRecordId(dossier);
  const entityId = dossier.notFound ? undefined : entityIdOf(dossier);

  return (
    <>
      <DossierStatsStrip
        dossier={dossier}
        dataDateLabel={savedDataLabel}
        onJumpToRelationships={(filterRole) => state.resetRelationshipFilters(filterRole)}
      />

      {dossier.videos && <RecordVideosSection key={dossier.key} videos={dossier.videos} />}

      {dossier.passage && <RecordPassageSection passage={dossier.passage} />}

      <RecordCharts charts={buildRecordCharts(dossier)} />

      <ProfileSectionToc
        tocItems={tocItems}
        collapsedCount={collapsedCount}
        openAllSections={openAllSections}
        onOpenItem={onOpenItem}
        onToggleAll={onToggleAll}
      />

      {dossier.documentContent && (
        <ExecutiveOrderDocumentBlock content={dossier.documentContent} orderNumber={dossier.key} />
      )}

      {dossier.archetype === 'federal-agency' &&
        primaryTables.map((tbl) => (
          <DossierEvidenceTable
            key={`primary-${tbl.id}`}
            tbl={tbl}
            dataDateLabel={tableDateLabel(tbl)}
            fallbackSourceTable={fallbackSourceTable}
          />
        ))}

      {dossier.agencyHistory ? (
        <AgencyHistorySection history={dossier.agencyHistory} agencyKey={dossier.key} />
      ) : (
        <DossierLineageSection stages={dossier.lineageStages ?? []} />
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
        mergedDestinations={state.mergedDestinations}
        groupedRelationships={state.groupedRelationships}
        expandedRelGroups={state.expandedRelGroups}
        onSearchTextChange={state.setRelSearchText}
        onSubmitSearch={() => state.setRelSubmittedQuery(state.relSearchText.trim())}
        onResetFilters={() => state.resetRelationshipFilters('all')}
        onSelectRole={state.setActiveRoleFilter}
        onToggleGroup={state.toggleRelGroup}
        onPageChange={state.setRelPage}
        dataDateLabel={relationshipDateLabel}
      />

      {entityId ? (
        <MoreConnectionsSection
          key={`more-${entityId}`}
          entityId={entityId}
          listsCongressSeats={dossier.relationships.some((edge) => edge.relationshipType === 'committee_member')}
          whenNone={emptyNotice}
        />
      ) : (
        emptyNotice
      )}

      {dossier.inConnectionGraph &&
        (tracerExpanded ? (
          <ConnectionTracerBlock
            sectionId="dossier-connection-tracer"
            anchorKey={dossier.graphNodeId ?? dossier.key}
            anchorLabel={dossier.title}
          />
        ) : (
          <CollapsedTracerCard
            title={shortRecordLabel(dossier)}
            onOpen={onOpenTracer}
          />
        ))}

      {dossier.archetype !== 'federal-agency' &&
        primaryTables.map((tbl) => (
          <DossierEvidenceTable
            key={tbl.id}
            tbl={tbl}
            dataDateLabel={tableDateLabel(tbl)}
            fallbackSourceTable={fallbackSourceTable}
          />
        ))}

      {votingRecordId && <MemberVotesSection key={votingRecordId} bioguideId={votingRecordId} />}

      {collapsedTables.map((tbl) => (
        <DossierEvidenceTable
          key={`extra-${tbl.id}`}
          tbl={tbl}
          dataDateLabel={tableDateLabel(tbl)}
          fallbackSourceTable={fallbackSourceTable}
          defaultCollapsed={!openAllSections && !openSectionIds.has(tbl.id)}
          forceExpanded={openAllSections || openSectionIds.has(tbl.id)}
        />
      ))}
    </>
  );
}
