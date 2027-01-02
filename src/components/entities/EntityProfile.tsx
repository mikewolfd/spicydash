import { VerifyAndCiteDrawer } from '../VerifyAndCiteDrawer';
import { safeRecordTree } from '../../utils/entities/publicRecords';
import { RecordCredits } from '../ui/RecordEvidence';
import { useEffect } from 'react';
import { RELATIONSHIP_GROUPS, relationshipGroupOf } from '../../data/connectionGroups.ts';
import type {
  DossierLabel,
  DossierLifecycleEvent,
  DossierList,
  EgoNetworkResult,
  EntityDossier,
  PublicationV2Manifest,
  RelationshipGroupMeta,
  RelationshipList,
} from '../../types/spicyEntities.ts';
import { isPlainLeftClick, jumpToSectionById } from '../../utils/destinationModel.ts';
import { loadEdgeReceipts, loadOtherNames, loadReceiptsByKeys } from '../../utils/entities/dossier.ts';
import { electionAmountOf } from '../../utils/entities/connectionDetail.ts';
import { lobbyingAmountOf, standingRank } from '../../utils/entities/moreConnections.ts';
import { loadEntityJudgements } from '../../utils/entities/dossierHelpers.ts';
import {
  formatEntityName,
  formatMergeReason,
  formatReleaseName,
  SANCTIONS_SCOPE_NOTICE,
} from '../../utils/entities/format.ts';
import { formatLifecycleEventKind } from '../../utils/formatters.ts';
import { countOf, joinNames } from '../../utils/joinNames.ts';
import { formatRecordDate } from '../../utils/recordDates.ts';
import { currentPageHref } from '../blocks/statTileProps.ts';
import { ChipRow } from '../ui/ChipRow.tsx';
import { FilterChip } from '../ui/FilterChip.tsx';
import { Notice } from '../ui/Notice.tsx';
import { PageContents } from '../ui/PageContents.tsx';
import { StatGrid } from '../ui/StatGrid.tsx';
import { StatTile } from '../ui/StatTile.tsx';
import { LIST_ROW_CLASS } from './ConnectionRow.tsx';
import { DerivedControllerCard } from './DerivedControllerCard.tsx';
import { EgoNetworkPanel } from './EgoNetworkPanel.tsx';
import { EntityLink } from './EntityLink.tsx';
import { EntityProfileHeader, type IdentifierMatches } from './EntityProfileHeader.tsx';
import { EvidenceReceiptList } from './EvidenceReceiptList.tsx';
import { ListCard } from './ListCard.tsx';
import { connectionKey, describeCutList, ListedConnectionRow, type ListedConnection } from './ListedConnectionRow.tsx';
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

interface ConnectionListSpec {
  list: DossierList;
  title: string;
  /** The label of its figure, and its name in "None in these records". */
  short: string;
  source: string;
  itemsOf: (dossier: EntityDossier) => ListedConnection[];
}

function dedupeConnections(items: ListedConnection[]): ListedConnection[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = connectionKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const fromOwnership = (items: EntityDossier['ownershipTree']['parents']): ListedConnection[] =>
  items.map((item) => ({ ...item, otherId: item.entityId, otherName: item.canonicalName }));

/** Current non-election ties first, then election/lobbying amounts largest first, then ended ties. */
const largestElectionAmountsFirst = (items: ListedConnection[]): ListedConnection[] =>
  items.sort(
    (a, b) =>
      standingRank(a) - standingRank(b) ||
      electionAmountOf(b.roleDetail) - electionAmountOf(a.roleDetail) ||
      lobbyingAmountOf(b.roleDetail) - lobbyingAmountOf(a.roleDetail)
  );

const listFromGroup = (
  list: RelationshipList,
  { title, label, source }: Pick<RelationshipGroupMeta, 'title' | 'label' | 'source'>
): ConnectionListSpec => ({
  list,
  title,
  short: label,
  source,
  itemsOf: ({ relationships }) =>
    largestElectionAmountsFirst(
      (relationships[list] ?? []).map((item) => ({ ...item, otherId: item.counterpartyId, otherName: item.counterpartyName }))
    ),
});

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
  ...RELATIONSHIP_GROUPS.map((group) =>
    // Owners and companies owned have lists of their own.
    listFromGroup(group.id, group.id === 'ownership' ? { ...group, label: group.title } : group)
  ),
  listFromGroup('other', {
    title: 'Other connections',
    label: 'Other connections',
    source: 'other official records',
  }),
];

/** The lists that a page names when they are empty. Naming all of them would bury the ones that matter. */
const NAMED_WHEN_EMPTY: ReadonlySet<DossierList> = new Set([
  'parents',
  'subsidiaries',
  'staff',
  'boards',
  'lobbying_domestic',
  'grants',
  'ofac_sanctions',
]);

/** Yearly reports list these, so the last date is that of the last report and seldom that of a sale. */
const FROM_YEARLY_LISTS: ReadonlySet<DossierList> = new Set(['parents', 'subsidiaries', 'ownership']);

/** The groups of connections that this name has now, the largest first. */
export function currentGroupsOf(dossier: EntityDossier): string[] {
  const counts = new Map<string, number>();
  for (const { relationshipType, isCurrent, assumedOpen, conflict } of CONNECTION_LISTS.flatMap(({ itemsOf }) =>
    itemsOf(dossier)
  )) {
    const group = relationshipGroupOf(relationshipType)?.id;
    if (group && isCurrent && !assumedOpen && !conflict) counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([group]) => group);
}

const sectionIdOf = (list: DossierList): string => `entity-${list}`;

export function EntityProfile(props: EntityProfileProps) {
  if (!safeRecordTree(props.dossier)) return <Notice tone="warn">This record is unavailable.</Notice>;
  return <PublicEntityProfile {...props} />;
}

function PublicEntityProfile({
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
    const total = dossier.totals[spec.list] ?? 0;
    const hidden = dossier.hidden[spec.list] ?? 0;
    const undated = dossier.undated?.[spec.list] ?? 0;
    const ended = dossier.ended?.[spec.list] ?? 0;
    // With nothing current, a list shows what ended.
    const isPast = total === 0 && items.length > 0;
    return { ...spec, items, total, hidden, undated, ended, isPast, shownTotal: isPast ? hidden : total };
  });
  const listed = counted.filter(({ total, hidden }) => total + hidden > 0);
  // Owners whose records disagree are listed with the other ownership ties (or counted as hidden), so the page can't say there are none.
  const ownersAreDisputed =
    Boolean(dossier.hasDisputedOwnership) ||
    (dossier.relationships.ownership ?? []).some(({ conflict }) => conflict);
  const absent = counted.filter(({ list, total, hidden }) =>
    total + hidden === 0 && NAMED_WHEN_EMPTY.has(list) && !(ownersAreDisputed && (list === 'parents' || list === 'subsidiaries')));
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

      <RecordCredits credits={dossier.credits} />
      <VerifyAndCiteDrawer recordId={id} />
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
              label={!isPast ? short : FROM_YEARLY_LISTS.has(list) ? `${short}, last reported` : `${short}, past`}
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

      <PageContents />

      {hasEnded && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-ink-secondary">Also show connections that</p>
          <ChipRow label="Also show connections that">
            <FilterChip
              label="Reported no end date"
              title="Company roles and appointments whose records report no end date"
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

      {listed.map(({ list, title: listTitle, source, items, hidden, undated, ended, isPast, shownTotal }) => {
        const howMany = !isPast
          ? countOf(shownTotal, 'connection')
          : `${countOf(shownTotal, 'connection')} that ended, or reported no end date`;
        return (
          <div key={list} className="space-y-3">
            {list === 'ofac_sanctions' && (
              <Notice tone="warn" role="note" title="Sanctions research scope">
                <p>{SANCTIONS_SCOPE_NOTICE}</p>
              </Notice>
            )}
            <ListCard
              id={sectionIdOf(list)}
              title={listTitle}
              source={source}
              note={
                shownTotal === 0
                  ? 'No current connection of this kind.'
                  : items.length < shownTotal
                    ? `${howMany}. ${describeCutList(items)}`
                    : howMany
              }
              items={dedupeConnections(items)}
              noun={['connection', 'connections']}
              renderItem={(item) => (
                <li key={connectionKey(item)} className={LIST_ROW_CLASS}>
                  <ListedConnectionRow
                    item={item}
                    loadReceipts={manifest ? () => loadEdgeReceipts(manifest, id, item.otherId, item.relationshipType) : undefined}
                  />
                </li>
              )}
              footer={
                hidden > 0 && !isPast && (
                  <EndedConnections count={hidden} undated={undated} ended={ended} onShow={showEnded} />
                )
              }
            />
          </div>
        );
      })}

      {absent.length > 0 && (
        <p className="text-sm text-ink-secondary">
          Not linked to this name: {joinNames(absent.map(({ short }) => short.toLowerCase()))}. The records can hold them under{' '}
          <a
            href={`#/entities?${new URLSearchParams({ q: title }).toString()}`}
            className="text-link underline underline-offset-2"
          >
            another spelling
          </a>.
        </p>
      )}

      <HistoryList events={dossier.lifecycleEvents} />

      {(initialEgoNetwork || Object.values(dossier.totals).some((total) => total > 0)) && (
        <EgoNetworkPanel
          manifest={manifest}
          entityId={id}
          includeAssumedOpen={includeAssumedOpen}
          knownGroups={currentGroupsOf(dossier)}
          initialEgoNetwork={initialEgoNetwork}
          onOpenSixDegreesPair={onOpenSixDegreesPair}
        />
      )}
    </article>
  );
}

/** Says that a list leaves out connections that ended, and shows them. */
function EndedConnections({
  count,
  undated,
  ended,
  onShow,
}: {
  count: number;
  undated: number;
  ended: number;
  onShow: () => void;
}) {
  const parts: string[] = [];
  if (undated > 0) parts.push(`${undated.toLocaleString('en-US')} without end dates`);
  if (ended > 0) parts.push(`${ended.toLocaleString('en-US')} ended`);
  const summary =
    parts.length > 0
      ? `${parts.join(' and ')} hidden.`
      : `${countOf(count, 'more connection')} ended, or reported no end date.`;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-secondary">
      <span>{summary}</span>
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
