import type { DashboardExploreResponse } from '../../types/entities';
import { formatRecordDate } from '../../utils/recordDates';
import { isHeuristic, providerLane } from '../../utils/providerOwnership';
import { safeRecordTree } from '../../utils/entities/publicRecords';
import { ProvenanceBadge } from '../ui/RecordEvidence';
import { StatusBadge } from '../ui/StatusBadge';
import { EntityLink } from './EntityLink';

/** Group the current page by owner. Every sale reads from the buyer down to the seller. */
export function ProviderOwnershipTree({ data }: { data: DashboardExploreResponse }) {
  const hasFilter = Boolean(data.query?.trim() || (data.activeFilter && data.activeFilter !== 'all'));
  const groups = new Map<string, typeof data.rows>();
  for (const row of data.rows) {
    const link = row.providerLink;
    if (!link || providerLane(link) !== data.activeTab || !safeRecordTree(row)) continue;
    const group = groups.get(link.from) ?? [];
    group.push(row);
    groups.set(link.from, group);
  }
  return (
    <div className="space-y-4 text-sm">
      <p className="text-ink-secondary">
        {data.activeTab.startsWith('filings')
          ? 'Each facility reported these names to Medicare. We have not matched them to other records, so the same owner can appear under several names.'
          : 'We matched these names to other public records. Weaker matches, and roles that may have ended, have lists of their own.'}
      </p>
      {!groups.size && (
        <p>
          {hasFilter
            ? 'No records matched this filter. Try clearing the search or choosing another role.'
            : 'No links to show here. We leave out records that still need to be checked, and they could change this.'}
        </p>
      )}
      <ul aria-label="Owners, managers and buyers on this page" className="space-y-4">
        {[...groups].map(([id, rows]) => (
          <li key={id} className="rounded-lg border border-line px-4 py-2 wrap-anywhere">
            <EntityLink entityId={id} name={rows[0].cells.owner} className="inline-flex min-h-11 items-center font-semibold" />
            <ul className="ml-2 border-l border-line-strong pl-4 divide-y divide-line">
              {rows.map(({ id: key, cells, providerLink: link, cellSubtext }) => link && (
                <li key={key} className="py-2">
                  <p className="text-xs text-ink-secondary">{link.role}{link.date && ' · ' + formatRecordDate(link.date)}</p>
                  <EntityLink entityId={link.to} name={cells.provider} className="inline-flex min-h-11 items-center font-medium" />
                  <div className="flex flex-wrap gap-2">
                    {isHeuristic(link) && <ProvenanceBadge tier="HYPOTHESIS_SIGNAL" />}
                    {link.assumedOpen && <StatusBadge tone="warn">May have ended</StatusBadge>}
                  </div>
                  {link.excluded && <p className="font-semibold text-warn-ink">Subsidiary listed as excluded by an agency</p>}
                  {cellSubtext?.owner && <p className="text-xs text-ink-secondary">{cellSubtext.owner}</p>}
                  <details>
                    <summary className="min-h-11 cursor-pointer py-3 text-link">Search related records by name</summary>
                    <p className="text-xs text-ink-secondary">Check each result. Different providers can share a name.</p>
                    <div className="flex flex-wrap gap-x-5 text-link underline">
                      <a className="inline-flex min-h-11 items-center"
                        href={`#/dashboard/clinician-industry-payments?tab=payments&q=${encodeURIComponent(cells.provider)}`}>
                        Search clinician payments
                      </a>
                      <a className="inline-flex min-h-11 items-center"
                        href={`#/dashboard/awards-and-leases?tab=exclusions&q=${encodeURIComponent(cells.provider)}`}>
                        Search exclusions
                      </a>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <p className="flex flex-wrap gap-x-5 text-link underline">
        <a className="inline-flex min-h-11 items-center" href="#/dashboard/clinician-industry-payments?tab=payments">Check payments to clinicians</a>
        <a className="inline-flex min-h-11 items-center" href="#/entity/federal-agency/urn%3Aref%3Afederal-register-agency%3A45">Check CMS rules and dockets</a>
        <a className="inline-flex min-h-11 items-center" href="#/dashboard/awards-and-leases?tab=exclusions">Look up excluded companies</a>
      </p>
    </div>
  );
}
