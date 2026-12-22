import { Fragment } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { CivicDestination } from '../../types/navigation';
import type { GraphEdgeRecord } from '../../types/graph';
import { formatRelationshipDateContext } from '../../utils/civicLabelFormatters';
import { normalizeDisplayName } from '../../utils/displayNormalization';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import type { GroupedRelationship } from '../../utils/relationshipGrouping';
import { CivicLink } from '../CivicLink';
import { ExternalLink } from '../ui/ExternalLink';

interface DossierRelationshipGroupRowProps {
  group: GroupedRelationship;
  idx: number;
  isExpanded: boolean;
  onToggle: (groupKey: string) => void;
  activeRelationships: GraphEdgeRecord[];
  mergedDestinations: Record<string, CivicDestination>;
}

/** The grouping step writes this word when a record carries no role detail; it says nothing to a reader. */
const NO_DETAIL_PLACEHOLDER = 'Recorded';

function readableDetail(detail: string): string {
  return detail === NO_DETAIL_PLACEHOLDER ? '' : detail;
}

function useRelationshipRowData(
  group: GroupedRelationship,
  activeRelationships: GraphEdgeRecord[]
) {
  const isNomination = group.counterpartKind === 'nomination';
  const nomLink = isNomination
    ? composeOfficialSourceLink(group.counterpartId, 'nomination') ??
      composeOfficialSourceLink(group.counterpartLabel, 'nomination')
    : null;
  const isMulti = group.totalRecords > 1;
  const cleanName = normalizeDisplayName(group.counterpartLabel);
  const primaryEdge = activeRelationships.find(
    (e) =>
      e.subjectId === group.counterpartId || e.objectId === group.counterpartId
  );
  const contextualDate = isMulti
    ? group.dateSummary
    : primaryEdge
      ? formatRelationshipDateContext({
          relationshipType: primaryEdge.relationshipType,
          validFrom: primaryEdge.validFrom,
          validThrough: primaryEdge.validThrough,
          isCurrent: primaryEdge.isCurrent,
        })
      : group.dateSummary;

  return {
    isNomination,
    nomLink,
    isMulti,
    cleanName,
    contextualDate,
    detailSummary: readableDetail(group.detailSummary),
  };
}

function RelationshipCounterpartLink({
  nomLink,
  isNomination,
  cleanName,
  destination,
}: {
  nomLink: ReturnType<typeof composeOfficialSourceLink>;
  isNomination: boolean;
  cleanName: string;
  destination: CivicDestination;
}) {
  if (nomLink) {
    return (
      <ExternalLink
        href={nomLink.url}
        variant="plain"
        ariaLabel={nomLink.label}
        className="inline-flex items-baseline gap-1 text-link underline underline-offset-2 hover:text-accent-hover"
      >
        <span>{cleanName}</span>
      </ExternalLink>
    );
  }
  if (isNomination) {
    return <span className="font-semibold text-ink">{cleanName}</span>;
  }
  return (
    <CivicLink
      text={cleanName}
      destination={destination}
      className="font-semibold text-ink hover:text-link"
    />
  );
}

export function DossierRelationshipGroupRow({
  group,
  idx,
  isExpanded,
  onToggle,
  activeRelationships,
  mergedDestinations,
}: DossierRelationshipGroupRowProps) {
  const { isNomination, nomLink, isMulti, cleanName, contextualDate, detailSummary } =
    useRelationshipRowData(group, activeRelationships);
  const panelId = `rel-group-panel-${idx}`;
  const destination = mergedDestinations[group.counterpartId] ?? { kind: 'none' };

  return (
    <Fragment>
      <tr
        className={`transition-colors ${
          isExpanded ? 'bg-subtle' : 'hover:bg-subtle'
        }`}
      >
        <td className="px-4 py-3 align-top font-medium text-ink min-w-52 max-w-sm">
          <div className="line-clamp-3">
            <RelationshipCounterpartLink
              nomLink={nomLink}
              isNomination={isNomination}
              cleanName={cleanName}
              destination={destination}
            />
          </div>
          {isMulti && (
            <button
              type="button"
              onClick={() => onToggle(group.groupKey)}
              aria-expanded={isExpanded}
              aria-controls={panelId}
              aria-label={`${isExpanded ? 'Hide' : 'Show'} ${group.totalRecords} underlying records for ${cleanName}`}
              className="mt-1 inline-flex min-h-7 items-center gap-1 text-xs font-medium text-link hover:underline rounded-sm cursor-pointer"
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                <span className="font-mono tabular-nums">{group.totalRecords}</span>{' '}
                records on this page
              </span>
            </button>
          )}
        </td>
        <td className="px-4 py-3 align-top text-ink-secondary">
          <div className="space-y-1.5">
            {group.roles.map((role) => (
              <div key={role.roleKey}>
                <div className="flex items-baseline gap-x-1.5 whitespace-nowrap">
                  <span className="font-medium text-link">
                    {role.roleLabel}
                  </span>
                  {role.count > 1 && (
                    <span className="font-mono text-xs text-ink-muted tabular-nums">
                      ×{role.count}
                    </span>
                  )}
                </div>
                {role.sourceLabel && (
                  <div
                    title={role.reason}
                    className="text-xs leading-snug text-ink-muted whitespace-nowrap"
                  >
                    via {role.sourceLabel}
                  </div>
                )}
              </div>
            ))}
            {group.conflictCount > 0 && (
              <div className="text-xs font-semibold text-info-ink whitespace-nowrap">
                {group.conflictCount === 1
                  ? 'Source disagreement'
                  : `${group.conflictCount} source disagreements`}
              </div>
            )}
          </div>
        </td>
        <td className="px-4 py-3 align-top font-mono text-xs text-ink-secondary tabular-nums whitespace-nowrap">
          {contextualDate || group.dateSummary || 'Date not listed'}
        </td>
        <td className="px-4 py-3 align-top text-xs text-ink-secondary max-w-md">
          <div>
            <span>{detailSummary}</span>
            {group.extraDetailCount > 0 && (
              <span className="ml-1.5 text-ink-muted">
                <span className="font-mono tabular-nums">+{group.extraDetailCount}</span> more
              </span>
            )}
          </div>
        </td>
      </tr>
      {isMulti && isExpanded && (
        <tr id={panelId} className="bg-paper">
          <td colSpan={4} className="px-4 sm:px-6 py-3">
            <div className="border-l-2 border-accent-line pl-3.5 space-y-2">
              <div className="text-xs font-medium text-ink-secondary">
                Recorded history for{' '}
                <span className="font-semibold text-ink">{cleanName}</span> (
                {group.totalRecords} underlying{' '}
                {group.totalRecords === 1 ? 'record' : 'records'})
              </div>
              <ul className="divide-y divide-line-subtle">
                {group.entries.map((entry) => (
                  <li
                    key={entry.key}
                    className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 py-1.5 first:pt-0.5 last:pb-0 text-xs"
                  >
                    <span className="font-mono text-ink-secondary tabular-nums sm:w-28 shrink-0">
                      {entry.dateLabel}
                    </span>
                    <span className="font-medium text-link sm:w-48 shrink-0">
                      {entry.roleLabel}
                      {entry.count > 1 && (
                        <span className="ml-1.5 font-mono text-ink-muted tabular-nums">
                          ×{entry.count}
                        </span>
                      )}
                    </span>
                    <span className="text-ink flex-1 min-w-0">
                      {readableDetail(entry.detail)}
                      {entry.conflictCount > 0 && (
                        <span className="ml-2 font-semibold text-info-ink">
                          Source disagreement
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

export function DossierRelationshipGroupCard({
  group,
  idx,
  isExpanded,
  onToggle,
  activeRelationships,
  mergedDestinations,
}: DossierRelationshipGroupRowProps) {
  const { isNomination, nomLink, isMulti, cleanName, contextualDate, detailSummary } =
    useRelationshipRowData(group, activeRelationships);
  const panelId = `rel-group-card-panel-${idx}`;
  const destination = mergedDestinations[group.counterpartId] ?? { kind: 'none' };

  return (
    <li data-phone-record="true" className="px-4 py-3">
      <div className="text-sm font-semibold text-ink leading-snug line-clamp-2">
        <RelationshipCounterpartLink
          nomLink={nomLink}
          isNomination={isNomination}
          cleanName={cleanName}
          destination={destination}
        />
      </div>

      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <div className="min-w-0">
          <dt className="font-medium text-ink-muted">Role</dt>
          <dd className="mt-0.5 space-y-1">
            {group.roles.map((role) => (
              <div key={role.roleKey}>
                <span className="font-medium text-link">
                  {role.count > 1 ? `${role.roleLabel} ×${role.count}` : role.roleLabel}
                </span>
                {role.sourceLabel && (
                  <span className="block text-ink-muted">via {role.sourceLabel}</span>
                )}
              </div>
            ))}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-medium text-ink-muted">Date and context</dt>
          <dd className="mt-0.5 font-mono text-xs text-ink-secondary tabular-nums">
            {contextualDate || group.dateSummary || 'Date not listed'}
          </dd>
        </div>
        {detailSummary && (
          <div className="col-span-2 min-w-0">
            <dt className="font-medium text-ink-muted">Role details</dt>
            <dd className="mt-0.5 text-ink-secondary">
              {detailSummary}
              {group.extraDetailCount > 0 && ` (+${group.extraDetailCount} more)`}
            </dd>
          </div>
        )}
      </dl>

      {group.conflictCount > 0 && (
        <div className="mt-1.5 text-xs font-semibold text-info-ink">
          {group.conflictCount === 1
            ? 'Source disagreement'
            : `${group.conflictCount} source disagreements`}
        </div>
      )}

      {isMulti && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => onToggle(group.groupKey)}
            aria-expanded={isExpanded}
            aria-controls={panelId}
            className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-link hover:underline cursor-pointer"
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>
              {isExpanded ? 'Hide' : 'Show'} {group.totalRecords} records
            </span>
          </button>
          {isExpanded && (
            <ul
              id={panelId}
              className="mt-2 border-l-2 border-accent-line pl-3 space-y-2 text-xs"
            >
              {group.entries.map((entry) => (
                <li key={entry.key}>
                  <div className="font-medium text-link">
                    {entry.roleLabel}{' '}
                    {entry.count > 1 && (
                      <span className="font-mono text-ink-muted tabular-nums">
                        ×{entry.count}{' '}
                      </span>
                    )}
                    <span className="font-mono text-ink-muted tabular-nums">
                      ({entry.dateLabel})
                    </span>
                  </div>
                  {readableDetail(entry.detail) && (
                    <div className="text-ink-secondary">{readableDetail(entry.detail)}</div>
                  )}
                  {entry.conflictCount > 0 && (
                    <div className="font-semibold text-info-ink">Source disagreement</div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}
