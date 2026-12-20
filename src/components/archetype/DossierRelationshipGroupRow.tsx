import { Fragment } from 'react';
import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import type { CivicDestination } from '../../types/navigation';
import type { GraphEdgeRecord } from '../../types/graph';
import { formatRelationshipDateContext } from '../../utils/civicLabelFormatters';
import { normalizeDisplayName } from '../../utils/displayNormalization';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import type { GroupedRelationship } from '../../utils/relationshipGrouping';
import { CivicLink } from '../CivicLink';

interface DossierRelationshipGroupRowProps {
  group: GroupedRelationship;
  idx: number;
  isExpanded: boolean;
  onToggle: (groupKey: string) => void;
  activeRelationships: GraphEdgeRecord[];
  mergedDestinations: Record<string, CivicDestination>;
}

export function DossierRelationshipGroupRow({
  group,
  idx,
  isExpanded,
  onToggle,
  activeRelationships,
  mergedDestinations,
}: DossierRelationshipGroupRowProps) {
  const isNomination = group.counterpartKind === 'nomination';
  const nomLink = isNomination
    ? composeOfficialSourceLink(group.counterpartId, 'nomination') ??
      composeOfficialSourceLink(group.counterpartLabel, 'nomination')
    : null;
  const isMulti = group.totalRecords > 1;
  const panelId = `rel-group-panel-${idx}`;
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

  return (
    <Fragment>
      <tr
        className={`transition-colors ${
          isExpanded ? 'bg-[#f8faf7]' : 'hover:bg-[#fcfcf7]'
        }`}
      >
        <td className="px-4 py-3 align-top font-medium text-[#1a211d]">
          <div>
            {nomLink ? (
              <a
                href={nomLink.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={nomLink.label}
                className="inline-flex items-baseline gap-1 text-[#245c3a] underline decoration-[#245c3a]/40 underline-offset-2 hover:decoration-[#245c3a]"
              >
                <span>{cleanName}</span>
                <ExternalLink
                  className="h-3 w-3 shrink-0 translate-y-[1px]"
                  aria-hidden="true"
                />
              </a>
            ) : isNomination ? (
              <span>{cleanName}</span>
            ) : (
              <CivicLink
                text={cleanName}
                destination={
                  mergedDestinations[group.counterpartId] ?? { kind: 'none' }
                }
                className="font-semibold text-[#1a211d] hover:text-[#245c3a]"
              />
            )}
          </div>
          {isMulti && (
            <button
              type="button"
              onClick={() => onToggle(group.groupKey)}
              aria-expanded={isExpanded}
              aria-controls={panelId}
              aria-label={`${isExpanded ? 'Hide' : 'Show'} ${group.totalRecords} underlying records for ${cleanName}`}
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#245c3a] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-xs cursor-pointer"
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="font-mono tabular-nums">
                {group.totalRecords} records on this page
              </span>
            </button>
          )}
        </td>
        <td className="px-4 py-3 align-top text-[#3a4a40]">
          <div className="space-y-1.5">
            {group.roles.map((role) => (
              <div key={role.roleKey}>
                <div className="flex items-baseline gap-x-1.5 whitespace-nowrap">
                  <span className="font-medium text-[#245c3a]">
                    {role.roleLabel}
                  </span>
                  {role.count > 1 && (
                    <span className="font-mono text-xs text-muted tabular-nums">
                      ×{role.count}
                    </span>
                  )}
                </div>
                {role.sourceLabel && (
                  <div
                    title={role.reason}
                    className="text-[11px] leading-snug text-[#64756a] whitespace-nowrap"
                  >
                    via {role.sourceLabel}
                  </div>
                )}
              </div>
            ))}
            {group.conflictCount > 0 && (
              <div className="text-xs font-semibold text-[#8c3b23] whitespace-nowrap">
                {group.conflictCount === 1
                  ? 'Data conflict flag'
                  : `${group.conflictCount} data conflict flags`}
              </div>
            )}
          </div>
        </td>
        <td className="px-4 py-3 align-top font-mono text-xs text-[#4f6055] tabular-nums whitespace-nowrap">
          {contextualDate || group.dateSummary || 'Date not listed'}
        </td>
        <td className="px-4 py-3 align-top text-xs text-[#4f6055]">
          <span>{group.detailSummary}</span>
          {group.extraDetailCount > 0 && (
            <span className="ml-1.5 font-mono text-muted">
              +{group.extraDetailCount} more
            </span>
          )}
        </td>
      </tr>
      {isMulti && isExpanded && (
        <tr id={panelId} className="bg-[#fcfcf7]">
          <td colSpan={4} className="px-4 sm:px-6 py-3">
            <div className="border-l-2 border-[#245c3a]/35 pl-3.5 space-y-2">
              <div className="text-xs font-medium text-[#4f6055]">
                Recorded history for{' '}
                <span className="font-semibold text-[#1a211d]">{cleanName}</span>{' '}
                ({group.totalRecords} underlying{' '}
                {group.totalRecords === 1 ? 'record' : 'records'})
              </div>
              <ul className="divide-y divide-[#edf1eb]">
                {group.entries.map((entry) => (
                  <li
                    key={entry.key}
                    className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 py-1.5 first:pt-0.5 last:pb-0 text-xs"
                  >
                    <span className="font-mono text-[#4f6055] tabular-nums sm:w-28 shrink-0">
                      {entry.dateLabel}
                    </span>
                    <span className="font-medium text-[#245c3a] sm:w-48 shrink-0">
                      {entry.roleLabel}
                      {entry.count > 1 && (
                        <span className="ml-1.5 font-mono text-muted tabular-nums">
                          ×{entry.count}
                        </span>
                      )}
                    </span>
                    <span className="text-[#3a4a40] flex-1 min-w-0">
                      {entry.detail}
                      {entry.conflictCount > 0 && (
                        <span className="ml-2 font-semibold text-[#8c3b23]">
                          · Data conflict flag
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
