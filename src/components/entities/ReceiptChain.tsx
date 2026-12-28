import { CONDUIT_HUB_CLASS_LABELS } from '../../data/spicyEntitiesMeta';
import type { PathHop, PublicationV2Manifest, RelationshipGroupMeta, SixDegreesSearchResult } from '../../types/spicyEntities';
import { safeRecordTree } from '../../utils/entities/publicRecords';
import { loadEdgeReceipts } from '../../utils/entities/dossier';
import { formatEntityRelLabel } from '../../utils/entities/format';
import { DEFAULT_MAX_HOPS as MOST_STEPS } from '../../utils/entities/graphCore';
import { countOf, joinNames } from '../../utils/joinNames';
import { VerifyAndCiteDrawer } from '../VerifyAndCiteDrawer';
import { Card } from '../ui/Card';
import { Notice } from '../ui/Notice';
import { ProvenanceBadge, RecordCredits } from '../ui/RecordEvidence';
import { SectionHeader } from '../ui/SectionHeader';
import { StatusBadge } from '../ui/StatusBadge';
import { GlossaryText } from '../ui/TermDef';
import { ConnectionBadges, ConnectionRow } from './ConnectionRow';
import { EntityLink, EntityLinkById, useFiledName } from './EntityLink';

/** One step of a route: what the next name is to the one above it. */
function RouteStep({ hop, manifest, mixed }: { hop: PathHop; manifest: PublicationV2Manifest | null; mixed: boolean }) {
  const byId = hop.toName === hop.toEntityId;
  const filedName = useFiledName(byId ? hop.toEntityId : '');
  if (byId && !filedName) return <li>{filedName === null ? 'Record unavailable' : 'Checking record…'}</li>;
  const showTier = mixed || hop.provenance === 'HYPOTHESIS_SIGNAL';
  return (
    <li className="ml-1 mt-3 rounded-md border border-line border-l-4 border-l-line-strong bg-paper p-3 wrap-anywhere">
      <ConnectionRow
        entityId={hop.toEntityId}
        name={filedName || hop.toName}
        relation={formatEntityRelLabel(hop.relationshipType, hop.direction === 1 ? 'subject' : 'object')}
        badges={
          <>
            <ConnectionBadges assumedOpen={hop.assumedOpen} />
            {showTier && hop.provenance && <ProvenanceBadge tier={hop.provenance} />}
            {hop.toHubClass && !(hop.assumedOpen && showTier && hop.provenance) && (
              <StatusBadge tone="warn">{CONDUIT_HUB_CLASS_LABELS[hop.toHubClass]}</StatusBadge>
            )}
          </>
        }
        loadReceipts={
          manifest
            ? () => loadEdgeReceipts(manifest, hop.fromEntityId, hop.toEntityId, hop.relationshipType)
            : undefined
        }
      />
      <RecordCredits credits={hop.credits} />
      {hop.recordId && <VerifyAndCiteDrawer recordId={hop.recordId} tier={hop.provenance} />}
    </li>
  );
}

export function ReceiptChain({
  result,
  searched = [],
  maxHops,
  manifest,
}: {
  result: SixDegreesSearchResult;
  /** The kinds of connection searched, up to the one that gave this result. */
  searched?: readonly Pick<RelationshipGroupMeta, 'label'>[];
  maxHops: number;
  manifest: PublicationV2Manifest | null;
}) {
  if (!safeRecordTree(result)) return <Notice tone="warn">This route is unavailable.</Notice>;
  const warning = result.truncated && <Notice tone="warn">Partial results. The service stopped before it checked every route.</Notice>;
  if (result.paths.length === 0) {
    return (
      <Card className="space-y-2">
        {warning}
        <SectionHeader title={`No connection found within ${countOf(maxHops, 'step')}`} />
        <p className="max-w-prose text-sm leading-relaxed text-ink-secondary">
          {searched.length > 1 ? (
            <>We searched {joinNames(searched.map(({ label }) => `“${label}”`))}, one at a time.</>
          ) : (
            <GlossaryText text={result.hubCapExplanation} />
          )}
          {searched.length === 1 && ' Another kind of connection may join them.'}
          {maxHops < MOST_STEPS && ' You can also allow more steps.'}
        </p>
      </Card>
    );
  }
  const mixed = new Set(result.paths.flatMap((path) => path.hopsDetail.map((hop) => hop.provenance)).filter(Boolean)).size > 1;
  const fewest = Math.min(...result.paths.map(({ hops }) => hops));
  return (
    <section className="space-y-4" aria-labelledby="entity-routes-heading">
      {warning}
      <div className="space-y-1">
        <p className="text-sm font-semibold text-ink-secondary">Chain of Receipts</p>
        <h2 id="entity-routes-heading" className="font-editorial text-xl font-semibold text-ink">
          {fewest === 0
            ? 'Both names are the same record'
            : `Connected in ${countOf(fewest, 'step')}`}
        </h2>
        <p className="max-w-prose text-sm leading-relaxed text-ink-secondary">
          {fewest > 0 && searched.length > 0 && `Kind of connection: ${searched[searched.length - 1].label}. `}
          {result.paths.length > 1 && `We found ${countOf(result.paths.length, 'route')}. `}
          <GlossaryText text={result.hubCapExplanation} />
        </p>
      </div>
      {fewest > 0 && (
        <ol className="space-y-4">
          {result.paths.map((path, idx) => (
            <li key={`${path.entityIds.join('->')}-${idx}`}>
              <Card as="div">
                {(result.paths.length > 1 || (path.conduitHopCount ?? 0) > 0) && (
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    {result.paths.length > 1 && (
                      <h3 className="text-xs font-semibold text-ink-muted">
                        Route {idx + 1} · {countOf(path.hops, 'step')}
                      </h3>
                    )}
                    {(path.conduitHopCount ?? 0) > 0 && (
                      <StatusBadge tone="warn">
                        Passes through {countOf(path.conduitHopCount ?? 0, 'shared intermediary', 'shared intermediaries')}
                      </StatusBadge>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {path.hopsDetail[0].fromName === path.hopsDetail[0].fromEntityId ? (
                    <EntityLinkById
                      entityId={path.hopsDetail[0].fromEntityId}
                      className="inline-flex min-h-11 items-center text-sm font-semibold sm:min-h-7"
                    />
                  ) : (
                    <EntityLink
                      entityId={path.hopsDetail[0].fromEntityId}
                      name={path.hopsDetail[0].fromName}
                      className="inline-flex min-h-11 items-center text-sm font-semibold sm:min-h-7"
                    />
                  )}
                  {path.hopsDetail[0].fromHubClass && (
                    <StatusBadge tone="warn">
                      {CONDUIT_HUB_CLASS_LABELS[path.hopsDetail[0].fromHubClass]}
                    </StatusBadge>
                  )}
                </div>
                <ol>
                  {path.hopsDetail.map((hop, hopIdx) => (
                    <RouteStep key={`${hop.edgeIdx}-${hopIdx}`} hop={hop} manifest={manifest} mixed={mixed} />
                  ))}
                </ol>
              </Card>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
