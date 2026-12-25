import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, GitBranch, Network, Search } from 'lucide-react';
import type {
  DirectoryEntityItem,
  EgoNetworkResult,
  EntityDossier,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import { isPlainLeftClick } from '../../utils/destinationModel.ts';
import { loadEntityDossier, searchEntityShards } from '../../utils/entities/dossier.ts';
import {
  entitiesRouteHref,
  formatEntitiesErrorForReader,
  formatEntityLabelKind,
  formatEntityRelLabel,
} from '../../utils/entities/format.ts';
import { isValidEntityId } from '../../utils/entities/transport.ts';
import { AsyncState } from '../ui/AsyncState.tsx';
import { Button } from '../ui/Button.tsx';
import { Card } from '../ui/Card.tsx';
import { Notice } from '../ui/Notice.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { EgoNetworkPanel } from './EgoNetworkPanel.tsx';
import {
  CrosswalkChipsBlock,
  DerivedControllerCard,
  EntityKindBadge,
  LifecycleTimelineSection,
  OwnershipEdgeCard,
  RelationshipSection,
} from './EntityDossierParts.tsx';
import { EvidenceReceiptList } from './EvidenceReceiptList.tsx';

export interface EntityDossierViewProps {
  manifest: PublicationV2Manifest | null;
  manifestError: string | null;
  entityId: string;
  directory: readonly DirectoryEntityItem[];
  initialDossier?: EntityDossier | null;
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
  onToggleAssumedOpen: (checked: boolean) => void;
  onToggleHistorical: (checked: boolean) => void;
  onNavigateEntity: (entityId: string) => void;
  onOpenSixDegrees: (srcEntityId: string) => void;
  onOpenSixDegreesPair?: (srcEntityId: string, dstEntityId: string) => void;
}) {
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
              <span>Open canonical link</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          }
        >
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <GitBranch className="h-4 w-4 shrink-0" aria-hidden="true" />
            <strong>Redirected (1-hop canonical resolution):</strong>
            <code className="font-mono text-xs">{dossier.requestedEntityId}</code> was superseded
            by <code className="font-mono text-xs">{dossier.resolvedEntityId}</code>
            {dossier.resolution.redirectReason ? ` (${dossier.resolution.redirectReason})` : ''}.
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
              {dossier.roleOrKind && <span>{formatEntityRelLabel(dossier.roleOrKind)}</span>}
              {dossier.status && <span>Status: {dossier.status}</span>}
              {dossier.asOf && <span>As of {dossier.asOf}</span>}
              <span>Release {dossier.provenance.releaseId}</span>
            </div>

            {dossier.labels.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <span className="text-xs font-semibold text-ink-muted">
                  Names, DBAs &amp; Former Names ({dossier.labels.length})
                </span>
                <ul className="flex flex-wrap gap-1.5">
                  {dossier.labels.map((item, idx) => (
                    <li
                      key={`${item.kind ?? 'alias'}-${item.label}-${item.tenure ?? idx}-${item.validFrom ?? ''}-${item.validThrough ?? ''}`}
                      className="inline-flex flex-wrap items-center gap-1.5 rounded-sm border border-line-subtle bg-subtle px-2 py-1 text-xs"
                    >
                      <span className="font-semibold text-ink-muted">
                        {formatEntityLabelKind(item.kind)}
                      </span>
                      <span className="text-ink">{item.label}</span>
                      {(item.validFrom || item.validThrough) && (
                        <span className="font-mono text-ink-muted">
                          {item.validFrom && item.validThrough
                            ? `${item.validFrom} – ${item.validThrough}`
                            : item.validFrom
                              ? `${item.validFrom} – present`
                              : `through ${item.validThrough}`}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="shrink-0">
            <Button variant="primary" onClick={() => onOpenSixDegrees(dossier.resolvedEntityId)}>
              <Network className="h-4 w-4" aria-hidden="true" />
              <span>Trace in Six Degrees</span>
            </Button>
          </div>
        </div>

        <CrosswalkChipsBlock crosswalk={dossier.crosswalk} judgements={dossier.judgements} />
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
              Include inferred current SEC roles (<code className="font-mono text-xs">assumed_open</code>)
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-ink">
            <input
              type="checkbox"
              checked={includeHistorical}
              onChange={(e) => onToggleHistorical(e.target.checked)}
            />
            <span>Include historical relationships</span>
          </label>
        </div>
        <span className="text-xs text-ink-muted">
          {includeAssumedOpen
            ? 'Showing strict + assumed_open links (conflicts still flagged)'
            : 'Default: strict_links only'}
        </span>
      </div>

      {dossier.warnings.length > 0 && (
        <Notice tone="warn" role="status">
          <div className="space-y-1">
            {dossier.warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        </Notice>
      )}

      {dossier.derivedUltimateController && (
        <DerivedControllerCard
          controller={dossier.derivedUltimateController}
          onNavigateEntity={onNavigateEntity}
        />
      )}

      <EntityOwnershipSection dossier={dossier} onNavigateEntity={onNavigateEntity} />

      {dossier.grantsAndPayments.length > 0 && (
        <RelationshipSection
          title="Grants, Vendors & Funding"
          eyebrow="IRS 990 Grants · Campaign & Election Vendors · Open Payments"
          items={dossier.grantsAndPayments}
          emptyText=""
          onNavigateEntity={onNavigateEntity}
        />
      )}

      {dossier.sanctionsAndExclusions.length > 0 && (
        <RelationshipSection
          title="Sanctions, Exclusions & Enforcement"
          eyebrow="OFAC SDN · SAM Exclusions · FEC Enforcement · GAO Protests"
          items={dossier.sanctionsAndExclusions}
          tone="destructive"
          emptyText="No active sanctions, federal exclusions, or enforcement actions recorded."
          onNavigateEntity={onNavigateEntity}
        />
      )}

      <RelationshipSection
        title="Leadership, Boards, Elections & Revolving Door"
        eyebrow="Appointments · Judges · Committees · Political Committees · Officers & Directors"
        items={dossier.leadershipAndRoles}
        emptyText="No leadership, board, election, or public-official roles in this view."
        onNavigateEntity={onNavigateEntity}
      />

      <RelationshipSection
        title="Lobbying, Rulemaking & Foreign Agents (FARA)"
        eyebrow="Senate LDA · State Lobbying · Regulations.gov · DOJ FARA"
        items={dossier.lobbyingAndFara}
        emptyText="No federal or state lobbying, rulemaking comment, or DOJ FARA registrations in this view."
        onNavigateEntity={onNavigateEntity}
      />

      {dossier.sanctionsAndExclusions.length === 0 && (
        <RelationshipSection
          title="Sanctions, Exclusions & Enforcement"
          eyebrow="OFAC SDN · SAM Exclusions · FEC Enforcement · GAO Protests"
          items={dossier.sanctionsAndExclusions}
          tone="destructive"
          emptyText="No active OFAC sanctions, SAM exclusions, or enforcement actions recorded in this publishable release."
          onNavigateEntity={onNavigateEntity}
        />
      )}

      {dossier.otherRelationships.length > 0 && (
        <RelationshipSection
          title="Corporate Events & Institutional Ties"
          eyebrow="Mergers · Fund Structures · Affiliated Orgs"
          items={dossier.otherRelationships}
          emptyText=""
          onNavigateEntity={onNavigateEntity}
        />
      )}

      <LifecycleTimelineSection events={dossier.lifecycleEvents} onNavigateEntity={onNavigateEntity} />

      <EgoNetworkPanel
        manifest={manifest}
        entityId={dossier.resolvedEntityId}
        includeAssumedOpen={includeAssumedOpen}
        initialEgoNetwork={initialEgoNetwork}
        onNavigateEntity={onNavigateEntity}
        onOpenSixDegreesPair={onOpenSixDegreesPair}
      />

      <Card as="section" className="space-y-2">
        <p className="text-xs font-semibold text-ink-muted">Release Provenance &amp; Privacy Boundary</p>
        <p className="text-sm text-ink-secondary leading-relaxed">
          {dossier.provenance.statutoryNotice}
        </p>
        <EvidenceReceiptList
          receipts={dossier.allReceipts}
          basis="primary"
          summaryLabel={`All primary-source receipts on this profile (${dossier.allReceipts.length})`}
        />
      </Card>
    </article>
  );
}

function EntityOwnershipSection({
  dossier,
  onNavigateEntity,
}: {
  dossier: EntityDossier;
  onNavigateEntity: (entityId: string) => void;
}) {
  return (
    <section className="space-y-3 border-t border-line pt-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-ink-muted">Primary ownership filings</p>
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            Ownership Tree
          </h2>
        </div>
        <StatusBadge tone="neutral">
          {dossier.ownershipTree.parents.length + dossier.ownershipTree.subsidiaries.length}
        </StatusBadge>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-ink-secondary">
            Direct Parents ({dossier.ownershipTree.parents.length})
          </h3>
          {dossier.ownershipTree.parents.length === 0 ? (
            <p className="text-sm text-ink-secondary">No direct parent filings in this view.</p>
          ) : (
            <ul className="space-y-2.5">
              {dossier.ownershipTree.parents.map((edge) => (
                <OwnershipEdgeCard
                  key={`${edge.relationshipKey}-${edge.entityId}`}
                  edge={edge}
                  onNavigateEntity={onNavigateEntity}
                />
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-ink-secondary">
            Subsidiaries ({dossier.ownershipTree.subsidiaries.length})
          </h3>
          {dossier.ownershipTree.subsidiaries.length === 0 ? (
            <p className="text-sm text-ink-secondary">No subsidiary filings in this view.</p>
          ) : (
            <ul className="space-y-2.5">
              {dossier.ownershipTree.subsidiaries.map((edge) => (
                <OwnershipEdgeCard
                  key={`${edge.relationshipKey}-${edge.entityId}`}
                  edge={edge}
                  onNavigateEntity={onNavigateEntity}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function EntityLookupHero({
  searchDraft,
  suggestions,
  directory,
  entityId,
  manifestError,
  onSearchDraftChange,
  onSearchSubmit,
  onNavigateEntity,
}: {
  searchDraft: string;
  suggestions: readonly DirectoryEntityItem[];
  directory: readonly DirectoryEntityItem[];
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
              Look up an entity by canonical ID or name
            </label>
            <input
              id="se-profile-input"
              type="search"
              value={searchDraft}
              onChange={(e) => onSearchDraftChange(e.target.value)}
              placeholder="Search organization, official, or paste ID (e.g. org:..., ref_org:..., person:...)"
              autoComplete="off"
              className="w-full min-h-9 bg-card text-sm text-ink focus:outline-none"
            />
          </div>
          <Button type="submit" variant="primary">
            Open profile
          </Button>
        </form>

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
                    {hit.isTier2Ref && <StatusBadge tone="warn">Tier-2</StatusBadge>}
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
          subject="the public entity release"
          title="Publication manifest unavailable"
          detail={manifestError}
          retryable={false}
        />
      )}

      {!entityId && !manifestError && (
        <Card className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-ink-muted">Public Entity Profile</p>
            <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
              Inspect verified public entities, ownership trees, and primary filings
            </h2>
            <p className="max-w-3xl text-sm text-ink-secondary leading-relaxed">
              Enter an organization, public official, government unit, or Tier-2 state charter ID to
              inspect crosswalk identifiers, direct ownership trees, derived α-ICON ultimate
              controllers, boards, lobbying and FARA ties, and sanctions records — with expandable
              primary-source filing receipts on every claim.
            </p>
          </div>
          {directory.length > 0 && (
            <div className="space-y-2 border-t border-line-subtle pt-4">
              <span className="text-xs font-semibold text-ink-muted">
                Featured entities in this release
              </span>
              <div className="flex flex-wrap gap-2">
                {directory.slice(0, 6).map((item) => (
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
  directory,
  initialDossier = null,
  initialEgoNetwork = null,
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
  const [shardSuggestions, setShardSuggestions] = useState<DirectoryEntityItem[]>([]);

  useEffect(() => {
    setSearchDraft(entityId);
  }, [entityId]);

  const localSuggestions = useMemo(() => {
    const q = searchDraft.trim().toLowerCase();
    if (!q || q === entityId.toLowerCase()) return [];
    const hits: DirectoryEntityItem[] = [];
    for (const item of directory) {
      if (item.entityId.toLowerCase().includes(q) || item.canonicalName.toLowerCase().includes(q)) {
        hits.push(item);
        if (hits.length >= 8) break;
      }
    }
    return hits;
  }, [directory, searchDraft, entityId]);

  useEffect(() => {
    const q = searchDraft.trim();
    if (
      !manifest?.searchEntities ||
      q.length < 3 ||
      q.toLowerCase() === entityId.toLowerCase() ||
      localSuggestions.length >= 6
    ) {
      setShardSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchEntityShards(manifest, q, { signal: controller.signal, limit: 8 })
        .then((hits) => {
          if (!controller.signal.aborted) setShardSuggestions(hits);
        })
        .catch(() => {
          // Expected: autocomplete shard lookup is best-effort enhancement.
          if (!controller.signal.aborted) setShardSuggestions([]);
        });
    }, 240);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [manifest, searchDraft, entityId, localSuggestions.length]);

  const suggestions = useMemo(() => {
    if (shardSuggestions.length === 0) return localSuggestions;
    const seen = new Set(localSuggestions.map((s) => s.entityId));
    const merged = [...localSuggestions];
    for (const hit of shardSuggestions) {
      if (!seen.has(hit.entityId)) {
        seen.add(hit.entityId);
        merged.push(hit);
      }
      if (merged.length >= 10) break;
    }
    return merged;
  }, [localSuggestions, shardSuggestions]);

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
        'That entity ID format is not recognized. Paste a canonical organization, person, or government-unit ID, or choose a suggestion.'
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
          setErrorMsg(formatEntitiesErrorForReader(err, 'this entity profile'));
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [manifest, entityId, includeAssumedOpen, includeHistorical]);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = searchDraft.trim();
    if (!trimmed) return;
    if (isValidEntityId(trimmed)) {
      onNavigateEntity(trimmed);
      return;
    }
    if (suggestions.length > 0) {
      onNavigateEntity(suggestions[0].entityId);
      return;
    }
    setErrorMsg(
      'No matching entity was found in this release. Paste a canonical organization, person, or government-unit ID, or choose a suggestion.'
    );
  }

  const awaitingManifest =
    !manifest && !manifestError && Boolean(entityId) && isValidEntityId(entityId) && !dossier;

  return (
    <div className="space-y-6">
      <EntityLookupHero
        searchDraft={searchDraft}
        suggestions={suggestions}
        directory={directory}
        entityId={entityId}
        manifestError={manifestError}
        onSearchDraftChange={setSearchDraft}
        onSearchSubmit={handleSearchSubmit}
        onNavigateEntity={onNavigateEntity}
      />

      {errorMsg && (
        <AsyncState
          kind="failed"
          subject="this entity profile"
          title="Could not load entity profile"
          detail={errorMsg}
          retryable={false}
        />
      )}

      {(loading || awaitingManifest) && (
        <AsyncState
          kind="loading"
          subject="verified entity records"
          title="Verifying publication shards and decoding public records…"
          variant="cards"
          rows={3}
        />
      )}

      {dossier && !loading && !dossier.found && (
        <Card className="space-y-3">
          <p className="text-xs font-semibold text-ink-muted">Entity not found</p>
          <h2 className="font-editorial font-normal text-xl text-ink">
            <code className="font-mono text-base">{dossier.requestedEntityId}</code> is not in this
            publishable release
          </h2>
          <p className="text-sm text-ink-secondary max-w-2xl">
            Private individuals, uncorroborated internal records, and retracted IDs are excluded
            fail-closed from public SpicyEntities releases.
          </p>
          {dossier.resolution.splitSuccessors.length > 0 && (
            <div className="space-y-2 pt-2">
              <span className="text-xs font-semibold text-ink-muted">Split successor entities</span>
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
