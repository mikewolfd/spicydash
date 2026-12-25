import { useEffect } from 'react';
import type {
  DossierLabel,
  DossierLifecycleEvent,
  DossierList,
  EgoNetworkResult,
  EntityDossier,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import { isPlainLeftClick, jumpToSectionById } from '../../utils/destinationModel.ts';
import { loadEdgeReceipts, loadOtherNames, loadReceiptsByKeys } from '../../utils/entities/dossier.ts';
import { loadEntityJudgements } from '../../utils/entities/dossierHelpers.ts';
import {
  formatEntityDateSpan,
  formatEntityEpisodeMeta,
  formatEntityName,
  formatEntityRelLabel,
  formatEntitySource,
  formatMergeReason,
  formatReleaseName,
} from '../../utils/entities/format.ts';
import { classifyRelationshipFamily } from '../../utils/entities/graphCore.ts';
import { formatLifecycleEventKind } from '../../utils/formatters.ts';
import { countOf, joinNames } from '../../utils/joinNames.ts';
import { formatRecordDate } from '../../utils/recordDates.ts';
import { currentPageHref } from '../blocks/statTileProps.ts';
import { ChipRow } from '../ui/ChipRow.tsx';
import { FilterChip } from '../ui/FilterChip.tsx';
import { Notice } from '../ui/Notice.tsx';
import { StatGrid } from '../ui/StatGrid.tsx';
import { StatTile } from '../ui/StatTile.tsx';
import { ConnectionBadges, ConnectionRow, LIST_ROW_CLASS } from './ConnectionRow.tsx';
import { DerivedControllerCard } from './DerivedControllerCard.tsx';
import { EgoNetworkPanel } from './EgoNetworkPanel.tsx';
import { EntityLink } from './EntityLink.tsx';
import { EntityProfileHeader, type IdentifierMatches } from './EntityProfileHeader.tsx';
import { EvidenceReceiptList } from './EvidenceReceiptList.tsx';
import { ListCard } from './ListCard.tsx';
import { MetaLine } from './MetaLine.tsx';

export interface EntityProfileProps {
  manifest: PublicationV2Manifest | null;
  dossier: EntityDossier;
  includeAssumedOpen: boolean;
  includeHistorical: boolean;
  /** The lists are being read again for other filters. */
  isUpdating: boolean;
  initialEgoNetwork: EgoNetworkResult | null;
  initialMatches: IdentifierMatches | null;
  initialNames: readonly DossierLabel[] | null;
  onToggleAssumedOpen: (included: boolean) => void;
  onToggleHistorical: (included: boolean) => void;
  onOpenSixDegrees: (srcEntityId: string) => void;
  onOpenSixDegreesPair?: (srcEntityId: string, dstEntityId: string) => void;
  onTitleResolved?: (title: string) => void;
}

/** One connection, whichever list it is in. */
interface ListedConnection {
  otherId: string;
  otherName: string;
  relationshipType: string;
  direction: 'outgoing' | 'incoming';
  validFrom: string | null;
  validThrough: string | null;
  isCurrent: boolean;
  assumedOpen: boolean;
  conflict: boolean;
  episodeCount: number | null;
  datePrecision: string | null;
  roleDetail?: string | null;
  assertedBy?: string | null;
}

interface ConnectionListSpec {
  list: DossierList;
  title: string;
  /** The label of its figure, and its name in "None in these records". */
  short: string;
  source: string;
  itemsOf: (dossier: EntityDossier) => ListedConnection[];
}

type Relationships = EntityDossier['leadershipAndRoles'];
type OwnershipEdges = EntityDossier['ownershipTree']['parents'];

const fromRelationships = (items: Relationships): ListedConnection[] =>
  items.map((item) => ({ ...item, otherId: item.counterpartyId, otherName: item.counterpartyName }));
const fromOwnership = (items: OwnershipEdges): ListedConnection[] =>
  items.map((item) => ({ ...item, otherId: item.entityId, otherName: item.canonicalName }));

/** The lists of a page, in the order a reader asks for them. */
const CONNECTION_LISTS: readonly ConnectionListSpec[] = [
  {
    list: 'parents',
    title: 'Owners',
    short: 'Owners',
    source: 'ownership filings and fund structures',
    itemsOf: (dossier) => fromOwnership(dossier.ownershipTree.parents),
  },
  {
    list: 'subsidiaries',
    title: 'Companies owned',
    short: 'Companies owned',
    source: 'ownership filings and fund structures',
    itemsOf: (dossier) => fromOwnership(dossier.ownershipTree.subsidiaries),
  },
  {
    list: 'leadership',
    title: 'Boards, officers, elections and government jobs',
    short: 'Boards and jobs',
    source: 'SEC filings, court records, appointments, outside spending and committee lists',
    itemsOf: (dossier) => fromRelationships(dossier.leadershipAndRoles),
  },
  {
    list: 'lobbying',
    title: 'Lobbying, rulemaking and foreign agents',
    short: 'Lobbying',
    source: 'federal and state lobbying reports, public comments, FCC filings and foreign agent registrations',
    itemsOf: (dossier) => fromRelationships(dossier.lobbyingAndFara),
  },
  {
    list: 'grants',
    title: 'Grants, vendors and funding',
    short: 'Grants and payments',
    source: 'nonprofit tax returns, campaign and election vendor reports, and Medicare Open Payments',
    itemsOf: (dossier) => fromRelationships(dossier.grantsAndPayments),
  },
  {
    list: 'sanctions',
    title: 'Sanctions, contract bans and enforcement',
    short: 'Sanctions and enforcement',
    source: 'Treasury sanctions list, SAM.gov, FEC enforcement cases and GAO contract protests',
    itemsOf: (dossier) => fromRelationships(dossier.sanctionsAndExclusions),
  },
  {
    list: 'other',
    title: 'Other connections',
    short: 'Other connections',
    source: 'mergers, fund structures and other official records',
    itemsOf: (dossier) => fromRelationships(dossier.otherRelationships),
  },
];

/** The kinds of connection that this name has now. */
function currentFamiliesOf(dossier: EntityDossier): ReadonlySet<string> {
  return new Set(
    CONNECTION_LISTS.flatMap(({ itemsOf }) => itemsOf(dossier))
      .filter(({ isCurrent, assumedOpen, conflict }) => isCurrent && !assumedOpen && !conflict)
      .map(({ relationshipType }) => classifyRelationshipFamily(relationshipType))
  );
}

const sectionIdOf = (list: DossierList): string => `entity-${list}`;

export function EntityProfile({
  manifest,
  dossier,
  includeAssumedOpen,
  includeHistorical,
  isUpdating,
  initialEgoNetwork,
  initialMatches,
  initialNames,
  onToggleAssumedOpen,
  onToggleHistorical,
  onOpenSixDegrees,
  onOpenSixDegreesPair,
  onTitleResolved,
}: EntityProfileProps) {
  const id = dossier.resolvedEntityId;
  const title = formatEntityName(dossier.canonicalName);
  useEffect(() => onTitleResolved?.(title), [title, onTitleResolved]);

  const counted = CONNECTION_LISTS.map((spec) => {
    const items = spec.itemsOf(dossier);
    const total = dossier.totals[spec.list];
    const hidden = dossier.hidden[spec.list];
    // With nothing current, a list shows what ended.
    const isPast = total === 0 && items.length > 0;
    return { ...spec, items, total, hidden, isPast, shownTotal: isPast ? hidden : total };
  });
  const listed = counted.filter(({ total, hidden }) => total + hidden > 0);
  const absent = counted.filter(({ list, total, hidden }) => total + hidden === 0 && list !== 'other');
  const tiles = listed.filter(({ shownTotal }) => shownTotal > 0);
  const includesEnded = includeAssumedOpen || includeHistorical;
  const hasEnded = includesEnded || listed.some(({ hidden, isPast }) => hidden > 0 && !isPast);
  const missingParts = dossier.warnings.filter((warning) => !warning.endsWith('.'));
  const fullWarnings = dossier.warnings.filter((warning) => warning.endsWith('.'));
  const showEnded = () => {
    onToggleAssumedOpen(true);
    onToggleHistorical(true);
  };

  return (
    <article className="space-y-6" aria-busy={isUpdating}>
      {dossier.resolution.status === 'redirected' && (
        <Notice tone="info" role="status" title="This record was merged into another">
          <p>
            The ID <span className="font-mono civic-id-wrap">{dossier.requestedEntityId}</span> now leads to this page
            {dossier.resolution.redirectReason
              ? `, because ${formatMergeReason(dossier.resolution.redirectReason)}`
              : ''}
            .
          </p>
        </Notice>
      )}

      <EntityProfileHeader
        dossier={dossier}
        includesEnded={includesEnded}
        initialMatches={initialMatches}
        initialNames={initialNames}
        loadNames={manifest ? () => loadOtherNames(manifest, id, dossier.canonicalName) : undefined}
        loadMatches={manifest ? () => loadEntityJudgements(manifest, id, dossier.crosswalk) : undefined}
        onOpenSixDegrees={onOpenSixDegrees}
      />

      {dossier.warnings.length > 0 && (
        <Notice tone="warn" role="status">
          {missingParts.length > 0 && (
            <p>
              Some of our files did not load, so this page is missing {joinNames(missingParts)}. Open it again to retry.
            </p>
          )}
          {fullWarnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </Notice>
      )}

      {tiles.length > 1 && (
        <StatGrid>
          {tiles.map(({ list, short, shownTotal, isPast }) => (
            <StatTile
              key={list}
              label={isPast ? `${short}, past` : short}
              value={shownTotal.toLocaleString('en-US')}
              href={currentPageHref()}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                jumpToSectionById(sectionIdOf(list));
              }}
            />
          ))}
        </StatGrid>
      )}

      {hasEnded && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-ink-secondary">Also show connections that</p>
          <ChipRow label="Also show connections that">
            <FilterChip
              label="May have ended"
              title="Officers and directors whose filings report no end date"
              selected={includeAssumedOpen}
              onClick={() => onToggleAssumedOpen(!includeAssumedOpen)}
            />
            <FilterChip
              label="Ended"
              selected={includeHistorical}
              onClick={() => onToggleHistorical(!includeHistorical)}
            />
          </ChipRow>
        </div>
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
        />
      )}

      {listed.map(({ list, title: listTitle, source, items, hidden, isPast, shownTotal }) => {
        const howMany = `${countOf(shownTotal, 'connection')}${isPast ? ' that ended or may have ended' : ''}`;
        return (
          <ListCard
            key={list}
            id={sectionIdOf(list)}
            title={listTitle}
            source={source}
            note={
              shownTotal === 0
                ? 'No current connection of this kind.'
                : items.length < shownTotal
                  ? `${howMany}. This page holds ${items.length.toLocaleString('en-US')}, the first of each kind by name.`
                  : howMany
            }
            items={items}
            noun={['connection', 'connections']}
            renderItem={(item) => (
              <li key={connectionKey(item)} className={LIST_ROW_CLASS}>
                <ListedConnectionRow item={item} manifest={manifest} pageId={id} />
              </li>
            )}
            footer={hidden > 0 && !isPast && <EndedConnections count={hidden} onShow={showEnded} />}
          />
        );
      })}

      {absent.length > 0 && (
        <p className="text-sm text-ink-secondary">
          None in these records: {joinNames(absent.map(({ short }) => short.toLowerCase()))}.
        </p>
      )}

      <HistoryList events={dossier.lifecycleEvents} />

      {(initialEgoNetwork || Object.values(dossier.totals).some((total) => total > 0)) && (
        <EgoNetworkPanel
          manifest={manifest}
          entityId={id}
          includeAssumedOpen={includeAssumedOpen}
          knownFamilies={currentFamiliesOf(dossier)}
          initialEgoNetwork={initialEgoNetwork}
          onOpenSixDegreesPair={onOpenSixDegreesPair}
        />
      )}
    </article>
  );
}

const connectionKey = (item: ListedConnection): string =>
  [item.relationshipType, item.direction, item.otherId, item.validFrom, item.validThrough, item.roleDetail].join('|');

function ListedConnectionRow({
  item,
  manifest,
  pageId,
}: {
  item: ListedConnection;
  manifest: PublicationV2Manifest | null;
  pageId: string;
}) {
  return (
    <ConnectionRow
      entityId={item.otherId}
      name={item.otherName}
      relation={formatEntityRelLabel(item.relationshipType, item.direction === 'outgoing' ? 'subject' : 'object')}
      badges={<ConnectionBadges assumedOpen={item.assumedOpen} conflict={item.conflict} />}
      meta={[
        item.roleDetail,
        formatEntityDateSpan(item.validFrom, item.validThrough, item.isCurrent, item.datePrecision),
        ...formatEntityEpisodeMeta({ episodeCount: item.episodeCount }),
        item.assertedBy && formatEntitySource(item.assertedBy),
      ]}
      loadReceipts={manifest ? () => loadEdgeReceipts(manifest, pageId, item.otherId, item.relationshipType) : undefined}
    />
  );
}

/** Says that a list leaves out connections that ended, and shows them. */
function EndedConnections({ count, onShow }: { count: number; onShow: () => void }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-secondary">
      <span>{countOf(count, 'more connection')} ended or may have ended.</span>
      <button
        type="button"
        className="min-h-11 font-semibold text-link underline-offset-2 hover:underline sm:min-h-8 cursor-pointer"
        onClick={onShow}
      >
        Include them
      </button>
    </p>
  );
}

function HistoryList({ events }: { events: readonly DossierLifecycleEvent[] }) {
  if (events.length === 0) return null;
  return (
    <ListCard
      title="History"
      note="New names, mergers and changes of status."
      items={events}
      noun={['event', 'events']}
      renderItem={(event) => (
        <li key={event.eventId} className={LIST_ROW_CLASS}>
          <p className="text-xs text-ink-secondary">
            {event.effectiveOn ? formatRecordDate(event.effectiveOn) : 'Date not reported'}
          </p>
          <p className="text-sm text-ink">
            <span className="font-medium">{formatLifecycleEventKind(event.eventKind)}</span>
            {event.relatedEntityId && (
              <>
                {': '}
                <EntityLink entityId={event.relatedEntityId} name={event.relatedEntityName ?? event.relatedEntityId} />
              </>
            )}
          </p>
          {event.receipt ? (
            <EvidenceReceiptList receipts={[event.receipt]} />
          ) : (
            <MetaLine parts={[event.evidence]} />
          )}
        </li>
      )}
    />
  );
}
