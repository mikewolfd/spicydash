import type { DataTableSection } from '../../../types/visualizations.ts';
import { asString as s, formatBillIdLabel } from '../../../utils/civicPrimitives.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';

/** The committees that held a hearing and the bills it covered, from the codes on its record. */
export interface HearingLinks {
  committees: Array<{ code: string; name: string }>;
  billIds: string[];
}

export function resolveHearingLinks(
  hearing: RawDossierRow,
  committeeRows: RawDossierRow[],
  billLinkRows: RawDossierRow[]
): HearingLinks {
  const codes = Array.isArray(hearing.committee_system_codes)
    ? [...new Set(hearing.committee_system_codes.map((c) => s(c).toLowerCase()).filter(Boolean))]
    : [];
  const byCode = new Map(committeeRows.map((r) => [s(r.system_code).toLowerCase(), r]));
  return {
    committees: codes.flatMap((code) => {
      const row = byCode.get(code);
      if (!row || !s(row.name)) return [];
      const parent = s(row.parent_name);
      return [{ code, name: parent ? `${s(row.name)}, part of the ${parent}` : s(row.name) }];
    }),
    billIds: [
      ...new Set(
        billLinkRows.filter((r) => s(r.package_id) === s(hearing.package_id)).map((r) => s(r.bill_id)).filter(Boolean)
      ),
    ],
  };
}

export function buildHearingLinkTables({ committees, billIds }: HearingLinks): DataTableSection[] {
  return [
    ...(committees.length > 0
      ? [
          {
            id: 'hearing-committees',
            title: 'Who held it',
            subtitle: 'As named on the hearing record. A subcommittee may have run it for the full committee.',
            sourceTable: 'committees',
            coverage: { state: 'complete' as const, count: committees.length },
            columns: [{ key: 'committee', label: 'Committee', fullWidth: true }],
            rows: committees.map(({ code, name }) => ({
              id: `hearing-committee-${code}`,
              cells: { committee: name },
              cellDestinations: {
                committee: { kind: 'archetype' as const, archetype: 'congressional-committee' as const, key: code },
              },
            })),
          },
        ]
      : []),
    ...(billIds.length > 0
      ? [
          {
            id: 'hearing-bills',
            title: 'Bills it covered',
            subtitle: 'Bills that the hearing record names as its subject.',
            sourceTable: 'hearing_bill_links',
            coverage: { state: 'complete' as const, count: billIds.length },
            columns: [{ key: 'bill', label: 'Bill', fullWidth: true }],
            rows: billIds.map((id) => ({
              id: `hearing-bill-${id}`,
              cells: { bill: formatBillIdLabel(id) },
              cellDestinations: {
                bill: { kind: 'archetype' as const, archetype: 'bill-diff' as const, key: id },
              },
            })),
          },
        ]
      : []),
  ];
}
