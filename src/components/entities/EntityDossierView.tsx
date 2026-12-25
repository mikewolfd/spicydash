import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, GitBranch, Network, Search } from 'lucide-react';
import type {
  DirectoryEntityItem,
  DossierLabel,
  EgoNetworkResult,
  EntityDossier,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import { isPlainLeftClick } from '../../utils/destinationModel.ts';
import { searchEntityNames } from '../../utils/entities/connectionFiles.ts';
import { loadEntityDossier, loadEdgeReceipts, loadOtherNames, loadReceiptsByKeys } from '../../utils/entities/dossier.ts';
import { loadEntityJudgements } from '../../utils/entities/dossierHelpers.ts';
import {
  entitiesRouteHref,
  formatEntitiesErrorForReader,
  formatMergeReason,
  formatReleaseName,
} from '../../utils/entities/format.ts';
import { joinNames } from '../../utils/joinNames.ts';
import { isValidEntityId } from '../../utils/entities/transport.ts';
import { formatRecordDate } from '../../utils/recordDates.ts';
import { AsyncState } from '../ui/AsyncState.tsx';
import { Button } from '../ui/Button.tsx';
import { Card } from '../ui/Card.tsx';
import { Notice } from '../ui/Notice.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { EgoNetworkPanel } from './EgoNetworkPanel.tsx';
import {
  connectionKey,
  CrosswalkChipsBlock,
  DerivedControllerCard,
  EntityKindBadge,
  HiddenConnections,
  LifecycleTimelineSection,
  OtherNamesBlock,
  OwnershipEdgeCard,
  RelationshipSection,
  ShownOfTotal,
  type IdentifierMatches,
  type LoadEdgeReceipts,
} from './EntityDossierParts.tsx';
import { useEntitySearch } from './useEntitySearch.ts';

export interface EntityDossierViewProps {
  manifest: PublicationV2Manifest | null;
  manifestError: string | null;
  entityId: string;
  /** Names to start from. */
  examples: readonly DirectoryEntityItem[];
  initialDossier?: EntityDossier | null;
  initialMatches?: IdentifierMatches | null;
  initialNames?: readonly DossierLabel[] | null;
  initialEgoNetwork?: EgoNetworkResult | null;
  onNavigateEntity: (entityId: string) => void;
  onOpenSixDegrees: (srcEntityId: string) => void;
  onOpenSixDegreesPair?: (srcEntityId: string, dstEntityId: string) => void;
}

function EntityProfileArticle({
  manifest,
  dossier,
  includeAssumedOpen,
  includeHistorical,
  initialEgoNetwork,
  initialMatches,
  initialNames,
  onToggleAssumedOpen,
  onToggleHistorical,
  onNavigateEntity,
  onOpenSixDegrees,
  onOpenSixDegreesPair,
}: {
  manifest: PublicationV2Manifest | null;
  dossier: EntityDossier;
  includeAssumedOpen: boolean;
  includeHistorical: boolean;
  initialEgoNetwork: EgoNetworkResult | null;
  initialMatches: IdentifierMatches | null;
  initialNames: readonly DossierLabel[] | null;
  onToggleAssumedOpen: (checked: boolean) => void;
  onToggleHistorical: (checked: boolean) => void;
  onNavigateEntity: (entityId: string) => void;
  onOpenSixDegrees: (srcEntityId: string) => void;
  onOpenSixDegreesPair?: (srcEntityId: string, dstEntityId: string) => void;
}) {
  const id = dossier.resolvedEntityId;
  const loadReceipts: LoadEdgeReceipts | undefined =
    manifest ? (otherId, type) => loadEdgeReceipts(manifest, id, otherId, type) : undefined;
  const showHidden = () => {
    onToggleAssumedOpen(true);
    onToggleHistorical(true);
  };
  const missingParts = dossier.warnings.filter((w) => !w.endsWith('.'));
  const detailedWarnings = dossier.warnings.filter((w) => w.endsWith('.'));

  return (
    <article className="space-y-6">
      {dossier.resolution.status === 'redirected' && (
        <Notice
          tone="info"
          role="status"
          action={
            <a
              href={entitiesRouteHref({ entityId: dossier.resolvedEntityId })}
              className="inline-flex items-center gap-1 text-sm font-semibold text-link hover:underline underline-offset-2"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onNavigateEntity(dossier.resolvedEntityId);
              }}
            >
              <span>Open the current page</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          }
        >
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <GitBranch className="h-4 w-4 shrink-0" aria-hidden="true" />
            <strong>This record was merged into another.</strong>
            <code className="font-mono text-xs">{dossier.requestedEntityId}</code> is now{' '}
            <code className="font-mono text-xs">{dossier.resolvedEntityId}</code>
            {dossier.resolution.redirectReason ? ` (${formatMergeReason(dossier.resolution.redirectReason)})` : ''}.
          </span>
        </Notice>
      )}

      <Card as="section">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <EntityKindBadge kind={dossier.entityKind} isTier2Ref={dossier.isTier2Ref} />
            <h2 className="font-editorial font-normal text-2xl sm:text-3xl text-ink leading-tight">
              {dossier.canonicalName}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-secondary">
              <code className="rounded-sm border border-line-subtle bg-subtle px-2 py-0.5 font-mono text-ink">
                {dossier.resolvedEntityId}
              </code>
              <span>As of {formatRecordDate(dossier.provenance.publishedAt.slice(0, 10), 'exact_day')}</span>
              <span title={dossier.provenance.releaseId}>{formatReleaseName(dossier.provenance.releaseId)} of the data</span>
            </div>

            <OtherNamesBlock
              key={id}
              initialNames={initialNames}
              loadNames={manifest ? () => loadOtherNames(manifest, id, dossier.canonicalName) : undefined}
            />
          </div>

          <div className="shrink-0">
            <Button variant="primary" onClick={() => onOpenSixDegrees(dossier.resolvedEntityId)}>
              <Network className="h-4 w-4" aria-hidden="true" />
              <span>Find a connection to another name</span>
            </Button>
          </div>
        </div>

        <CrosswalkChipsBlock
          key={id}
          crosswalk={dossier.crosswalk}
          initialMatches={initialMatches}
          loadMatches={manifest ? () => loadEntityJudgements(manifest, id, dossier.crosswalk) : undefined}
        />
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-subtle px-4 py-2.5 text-xs sm:text-sm">
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 cursor-pointer text-ink">
            <input
              type="checkbox"
              checked={includeAssumedOpen}
              onChange={(e) => onToggleAssumedOpen(e.target.checked)}
            />
            <span>
              Include company roles that may have ended
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-ink">
            <input
              type="checkbox"
              checked={includeHistorical}
              onChange={(e) => onToggleHistorical(e.target.checked)}
            />
            <span>Include past connections</span>
          </label>
        </div>
        {!includeAssumedOpen && !includeHistorical && (
          <span className="text-xs text-ink-muted">Showing current connections only</span>
        )}
      </div>

      {dossier.warnings.length > 0 && (
        <Notice tone="warn" role="status">
          <div className="space-y-1">
            {missingParts.length > 0 && (
              <p>
                Some of our files did not load, so this page is missing {joinNames(missingParts)}. Open it again to retry.
              </p>
            )}
            {detailedWarnings.map((msg) => (
              <p key={msg}>{msg}</p>
            ))}
          </div>
        </Notice>
      )}

      {dossier.connectionsReleaseId && (
        <p className="text-xs text-ink-muted">
          The connections below are from {formatReleaseName(dossier.connectionsReleaseId).toLowerCase()} of the data. We are updating them.
        </p>
      )}

      {dossier.derivedUltimateController && (
        <DerivedControllerCard
          controller={dossier.derivedUltimateController}
          loadReceipts={manifest ? (keys) => loadReceiptsByKeys(manifest, keys) : undefined}
          onNavigateEntity={onNavigateEntity}
        />
      )}

      <EntityConnectionSections
        dossier={dossier}
        onShowHidden={showHidden}
        loadReceipts={loadReceipts}
        onNavigateEntity={onNavigateEntity}
      />

      <LifecycleTimelineSection events={dossier.lifecycleEvents} onNavigateEntity={onNavigateEntity} />

      <EgoNetworkPanel
        key={id}
        manifest={manifest}
        entityId={dossier.resolvedEntityId}
        includeAssumedOpen={includeAssumedOpen}
        initialEgoNetwork={initialEgoNetwork}
        onNavigateEntity={onNavigateEntity}
        onOpenSixDegreesPair={onOpenSixDegreesPair}
      />

      <Card as="section" className="space-y-2">
        <p className="text-xs font-semibold text-ink-muted">What this data leaves out</p>
        <p className="text-sm text-ink-secondary leading-relaxed">
          This public copy leaves out private individuals and records that are still being checked. It also
          leaves out campaign contributions and officials’ financial disclosures, because federal law
          limits how those can be used.
        </p>
      </Card>
    </article>
  );
}

function EntityConnectionSections({
  dossier,
  onShowHidden,
  loadReceipts,
  onNavigateEntity,
}: {
  dossier: EntityDossier;
  onShowHidden: () => void;
  loadReceipts?: LoadEdgeReceipts;
  onNavigateEntity: (entityId: string) => void;
}) {
  const grantsTotal = dossier.totals.grants ?? dossier.grantsAndPayments.length;
  const grantsHidden = dossier.hidden.grants ?? 0;
  return (
    <>
      <EntityOwnershipSection dossier={dossier} onShowHidden={onShowHidden} loadReceipts={loadReceipts} onNavigateEntity={onNavigateEntity} />

      {grantsTotal + grantsHidden > 0 && (
        <RelationshipSection
          title="Grants, vendors and funding"
          eyebrow="From nonprofit tax returns, campaign and election vendor reports, and Medicare Open Payments"
          items={dossier.grantsAndPayments}
          total={grantsTotal}
          hidden={grantsHidden}
          onShowHidden={onShowHidden}
          loadReceipts={loadReceipts}
          emptyText="No current grants or vendor payments in this view."
          onNavigateEntity={onNavigateEntity}
        />
      )}

      {dossier.sanctionsAndExclusions.length > 0 && (
        <RelationshipSection
          title="Sanctions, contract bans and enforcement"
          eyebrow="Treasury sanctions list · Contract bans · FEC enforcement · GAO contract protests"
          items={dossier.sanctionsAndExclusions}
          total={dossier.totals.sanctions}
          hidden={dossier.hidden.sanctions}
          onShowHidden={onShowHidden}
          loadReceipts={loadReceipts}
          tone="destructive"
          emptyText="No active sanctions, contract bans or enforcement actions in these records."
          onNavigateEntity={onNavigateEntity}
        />
      )}

      <RelationshipSection
        title="Boards, officers, elections and government jobs"
        eyebrow="From SEC filings, court records, appointments, outside spending and committee lists"
        items={dossier.leadershipAndRoles}
        total={dossier.totals.leadership}
        hidden={dossier.hidden.leadership}
        onShowHidden={onShowHidden}
        loadReceipts={loadReceipts}
        emptyText="No board, officer, election or government roles in this view."
        onNavigateEntity={onNavigateEntity}
      />

      <RelationshipSection
        title="Lobbying, rulemaking and foreign agents"
        eyebrow="From federal and state lobbying reports, agency public comments, FCC filings and foreign agent registrations"
        items={dossier.lobbyingAndFara}
        total={dossier.totals.lobbying}
        hidden={dossier.hidden.lobbying}
        onShowHidden={onShowHidden}
        loadReceipts={loadReceipts}
        emptyText="No lobbying, rulemaking or foreign agent filings in this view."
        onNavigateEntity={onNavigateEntity}
      />

      {dossier.sanctionsAndExclusions.length === 0 && (
        <RelationshipSection
          title="Sanctions, contract bans and enforcement"
          eyebrow="Treasury sanctions list · Contract bans · FEC enforcement · GAO contract protests"
          items={dossier.sanctionsAndExclusions}
          total={dossier.totals.sanctions}
          hidden={dossier.hidden.sanctions}
          onShowHidden={onShowHidden}
          loadReceipts={loadReceipts}
          tone="destructive"
          emptyText="No active sanctions, contract bans or enforcement actions in these records."
          onNavigateEntity={onNavigateEntity}
        />
      )}

      {dossier.totals.other + dossier.hidden.other > 0 && (
        <RelationshipSection
          title="Other connections"
          eyebrow="From mergers, fund structures and other official records"
          items={dossier.otherRelationships}
          total={dossier.totals.other}
          hidden={dossier.hidden.other}
          onShowHidden={onShowHidden}
          loadReceipts={loadReceipts}
          emptyText="No other current connections in these records."
          onNavigateEntity={onNavigateEntity}
        />
      )}
    </>
  );
}

function EntityOwnershipSection({
  dossier,
  onShowHidden,
  loadReceipts,
  onNavigateEntity,
}: {
  dossier: EntityDossier;
  onShowHidden: () => void;
  loadReceipts?: LoadEdgeReceipts;
  onNavigateEntity: (entityId: string) => void;
}) {
  const { totals, hidden, ownershipTree } = dossier;
  return (
    <section className="space-y-3 border-t border-line pt-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-ink-muted">From ownership filings and fund structures</p>
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            Owners and companies owned
          </h2>
        </div>
        <StatusBadge tone="neutral">
          {(totals.parents + totals.subsidiaries).toLocaleString('en-US')}
        </StatusBadge>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-ink-secondary">
            Owned by ({totals.parents.toLocaleString('en-US')})
          </h3>
          <ShownOfTotal shown={ownershipTree.parents.length} total={totals.parents} />
          {ownershipTree.parents.length === 0 ? (
            <p className="text-sm text-ink-secondary">No current owner in these records.</p>
          ) : (
            <ul className="space-y-2.5">
              {ownershipTree.parents.map((edge) => (
                <OwnershipEdgeCard
                  key={connectionKey(edge, edge.entityId)}
                  edge={edge}
                  loadReceipts={loadReceipts}
                  onNavigateEntity={onNavigateEntity}
                />
              ))}
            </ul>
          )}
          <HiddenConnections count={hidden.parents} onShow={onShowHidden} />
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-ink-secondary">
            Owns ({totals.subsidiaries.toLocaleString('en-US')})
          </h3>
          <ShownOfTotal shown={ownershipTree.subsidiaries.length} total={totals.subsidiaries} />
          {ownershipTree.subsidiaries.length === 0 ? (
            <p className="text-sm text-ink-secondary">No companies owned now in these records.</p>
          ) : (
            <ul className="space-y-2.5">
              {ownershipTree.subsidiaries.map((edge) => (
                <OwnershipEdgeCard
                  key={connectionKey(edge, edge.entityId)}
                  edge={edge}
                  loadReceipts={loadReceipts}
                  onNavigateEntity={onNavigateEntity}
                />
              ))}
            </ul>
          )}
          <HiddenConnections count={hidden.subsidiaries} onShow={onShowHidden} />
        </div>
      </div>
    </section>
  );
}

function EntityLookupHero({
  searchDraft,
  suggestions,
  searchNote,
  examples,
  entityId,
  manifestError,
  onSearchDraftChange,
  onSearchSubmit,
  onNavigateEntity,
}: {
  searchDraft: string;
  suggestions: readonly DirectoryEntityItem[];
  searchNote: string | null;
  examples: readonly DirectoryEntityItem[];
  entityId: string;
  manifestError: string | null;
  onSearchDraftChange: (next: string) => void;
  onSearchSubmit: (event: FormEvent) => void;
  onNavigateEntity: (entityId: string) => void;
}) {
  return (
    <>
      <div className="relative">
        <form
          role="search"
          onSubmit={onSearchSubmit}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-lg border border-line-strong bg-card p-2"
        >
          <div className="flex flex-1 items-center gap-2 px-2">
            <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            <label htmlFor="se-profile-input" className="sr-only">
              Look up a company, agency or person by name or ID
            </label>
            <input
              id="se-profile-input"
              type="search"
              value={searchDraft}
              onChange={(e) => onSearchDraftChange(e.target.value)}
              placeholder="Type a company, agency or official"
              autoComplete="off"
              className="w-full min-h-9 bg-card text-sm text-ink focus:outline-none"
            />
          </div>
          <Button type="submit" variant="primary">
            Open profile
          </Button>
        </form>

        {searchNote && (
          <p className="mt-2 text-sm text-ink-secondary" role="status">{searchNote}</p>
        )}
        {suggestions.length > 0 && (
          <ul
            role="listbox"
            aria-label="Matching entities"
            className="mt-1.5 divide-y divide-line-subtle rounded-lg border border-line bg-card"
          >
            {suggestions.map((hit) => (
              <li key={hit.entityId} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm hover:bg-subtle cursor-pointer"
                  onClick={() => onNavigateEntity(hit.entityId)}
                >
                  <span className="flex items-center gap-2 font-medium text-ink">
                    <span>{hit.canonicalName}</span>
                    {hit.isTier2Ref && <StatusBadge tone="warn" inControl>Less certain</StatusBadge>}
                  </span>
                  <code className="font-mono text-xs text-ink-muted">{hit.entityId}</code>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {manifestError && (
        <AsyncState
          kind="failed"
          subject="the public records"
          title="The data did not load"
          detail={manifestError}
          retryable={false}
        />
      )}

      {!entityId && !manifestError && (
        <Card className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-ink-muted">Look up a name</p>
            <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
              See who owns a company, who runs it and who lobbies for it
            </h2>
            <p className="max-w-3xl text-sm text-ink-secondary leading-relaxed">
              Type the name of a company, nonprofit, agency or public official. Its page lists owners, grants, board members, lobbying, sanctions and official ID numbers, with the filing behind each one.
            </p>
          </div>
          {examples.length > 0 && (
            <div className="space-y-2 border-t border-line-subtle pt-4">
              <span className="text-xs font-semibold text-ink-muted">
                Names with many connections
              </span>
              <div className="flex flex-wrap gap-2">
                {examples.map((item) => (
                  <button
                    key={item.entityId}
                    type="button"
                    className="inline-flex min-h-9 items-center gap-2 rounded-md border border-line bg-subtle px-3 py-1.5 text-xs font-medium text-ink hover:border-accent-line hover:bg-tint cursor-pointer"
                    onClick={() => onNavigateEntity(item.entityId)}
                  >
                    <span className="font-semibold text-link">{item.canonicalName}</span>
                    <code className="font-mono text-ink-muted">{item.entityId}</code>
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}
    </>
  );
}

export function EntityDossierView({
  manifest,
  manifestError,
  entityId,
  examples,
  initialDossier = null,
  initialEgoNetwork = null,
  initialMatches = null,
  initialNames = null,
  onNavigateEntity,
  onOpenSixDegrees,
  onOpenSixDegreesPair,
}: EntityDossierViewProps) {
  const [searchDraft, setSearchDraft] = useState(entityId);
  const [includeAssumedOpen, setIncludeAssumedOpen] = useState(false);
  const [includeHistorical, setIncludeHistorical] = useState(false);
  const [dossier, setDossier] = useState<EntityDossier | null>(initialDossier);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setSearchDraft(entityId);
  }, [entityId]);

  const { hits: suggestions, status: searchStatus } = useEntitySearch(searchDraft === entityId ? '' : searchDraft);

  useEffect(() => {
    if (!entityId) {
      setDossier(null);
      setErrorMsg(null);
      setLoading(false);
      return;
    }
    if (!isValidEntityId(entityId)) {
      setDossier(null);
      setErrorMsg(
        'We do not recognize that ID. Type a name and choose a suggestion.'
      );
      setLoading(false);
      return;
    }
    if (!manifest) return;

    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);
    loadEntityDossier(manifest, entityId, {
      signal: controller.signal,
      includeAssumedOpen,
      includeHistorical,
    })
      .then((result) => {
        if (!controller.signal.aborted) {
          setDossier(result);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setDossier(null);
          setErrorMsg(formatEntitiesErrorForReader(err, 'this page'));
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [manifest, entityId, includeAssumedOpen, includeHistorical]);

  async function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = searchDraft.trim();
    if (!trimmed) return;
    if (isValidEntityId(trimmed)) {
      onNavigateEntity(trimmed);
      return;
    }
    try {
      const [best] = await searchEntityNames(trimmed, { limit: 1 });
      if (best) onNavigateEntity(best.entityId);
      else setErrorMsg('We found no match. Check the spelling, or type part of the name and choose a suggestion.');
    } catch (err) {
      setErrorMsg(formatEntitiesErrorForReader(err, 'the list of names'));
    }
  }

  const awaitingManifest =
    !manifest && !manifestError && Boolean(entityId) && isValidEntityId(entityId) && !dossier;

  return (
    <div className="space-y-6">
      <EntityLookupHero
        searchDraft={searchDraft}
        suggestions={suggestions}
        searchNote={
          searchStatus === 'failed'
            ? 'The list of names did not load. Type again to retry.'
            : searchStatus === 'done' && suggestions.length === 0
              ? 'No name with a recorded connection matches. Check the spelling, or type fewer words.'
              : null
        }
        examples={examples}
        entityId={entityId}
        manifestError={manifestError}
        onSearchDraftChange={setSearchDraft}
        onSearchSubmit={(event) => void handleSearchSubmit(event)}
        onNavigateEntity={onNavigateEntity}
      />

      {errorMsg && (
        <AsyncState
          kind="failed"
          subject="this page"
          title="This page did not load"
          detail={errorMsg}
          retryable={false}
        />
      )}

      {(loading || awaitingManifest) && (
        <AsyncState
          kind="loading"
          subject="public records"
          title="Loading public records…"
          variant="cards"
          rows={3}
        />
      )}

      {dossier && !loading && !dossier.found && (
        <Card className="space-y-3">
          <p className="text-xs font-semibold text-ink-muted">Not found</p>
          <h2 className="font-editorial font-normal text-xl text-ink">
            <code className="font-mono text-base">{dossier.requestedEntityId}</code> is not in our
            data
          </h2>
          <p className="text-sm text-ink-secondary max-w-2xl">
            We leave out private individuals, records we could not confirm, and IDs that were withdrawn.
          </p>
          {dossier.resolution.splitSuccessors.length > 0 && (
            <div className="space-y-2 pt-2">
              <span className="text-xs font-semibold text-ink-muted">This record was split into</span>
              <div className="flex flex-wrap gap-2">
                {dossier.resolution.splitSuccessors.map((succ) => (
                  <Button
                    key={succ}
                    variant="secondary"
                    size="compact"
                    onClick={() => onNavigateEntity(succ)}
                  >
                    <code className="font-mono">{succ}</code>
                  </Button>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {dossier && !loading && dossier.found && (
        <EntityProfileArticle
          manifest={manifest}
          dossier={dossier}
          includeAssumedOpen={includeAssumedOpen}
          includeHistorical={includeHistorical}
          initialEgoNetwork={initialEgoNetwork}
          initialMatches={initialMatches}
          initialNames={initialNames}
          onToggleAssumedOpen={setIncludeAssumedOpen}
          onToggleHistorical={setIncludeHistorical}
          onNavigateEntity={onNavigateEntity}
          onOpenSixDegrees={onOpenSixDegrees}
          onOpenSixDegreesPair={onOpenSixDegreesPair}
        />
      )}
    </div>
  );
}
