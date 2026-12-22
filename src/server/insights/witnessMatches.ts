import type { DataTableRow, DataTableSection } from '../../types/visualizations.ts';
import { formatCongressFilter } from '../../utils/civicPrimitives.ts';

/** The fields a witness-to-lobbyist match needs to be shown, from either loader. */
export interface WitnessMatchRow {
  witness_name?: string | null;
  witness_org?: string | null;
  witness_position?: string | null;
  witness_package_id?: string | null;
  stated_name?: string | null;
  stated_org?: string | null;
  chamber?: string | null;
  occasion?: string | null;
}

const GOVINFO_HEARING_RE = /CHRG-(\d+)[a-z]+\d+/i;

/** The published transcript for a hearing, with the Congress that its ID states. */
function hearingTranscript(row: WitnessMatchRow): { packageId: string; congress: number } | null {
  const match = `${row.witness_package_id ?? ''} ${row.occasion ?? ''}`.match(GOVINFO_HEARING_RE);
  return match ? { packageId: match[0], congress: Number(match[1]) } : null;
}

function witnessName(row: WitnessMatchRow): string {
  return String(row.witness_name ?? row.stated_name ?? '').trim();
}

function toMatchRow(row: WitnessMatchRow, idx: number): DataTableRow {
  const transcript = hearingTranscript(row);
  const chamber = String(row.chamber ?? '').trim();
  return {
    id: `witness-match-${idx}`,
    cells: {
      witness: witnessName(row),
      org: String(row.witness_org ?? row.stated_org ?? '').trim() || 'Not reported',
      position: String(row.witness_position ?? '').trim() || 'Not reported',
      chamber: chamber
        ? chamber.charAt(0).toUpperCase() + chamber.slice(1).toLowerCase()
        : 'Not reported',
      congress: transcript ? formatCongressFilter(transcript.congress) : 'Not reported',
    },
    sortValues: { congress: transcript?.congress ?? 0 },
    cellHrefs: transcript
      ? {
          witness: {
            url: `https://www.govinfo.gov/app/details/${encodeURIComponent(transcript.packageId)}`,
            label: `Read the hearing transcript with ${witnessName(row)} on GovInfo`,
            external: true,
          },
        }
      : undefined,
  };
}

/**
 * Newest matches first. The records carry no hearing date, only the Congress in a
 * transcript ID, so matches without a transcript cannot be dated and come last.
 */
export function witnessMatchTable(
  id: string,
  accepted: WitnessMatchRow[],
  limit: number,
  sourceTable: string
): DataTableSection | null {
  const named = accepted
    .filter((row) => witnessName(row))
    .map((row) => ({ row, transcript: hearingTranscript(row) }))
    .sort(
      (a, b) =>
        (b.transcript?.congress ?? 0) - (a.transcript?.congress ?? 0) ||
        (b.transcript?.packageId ?? '').localeCompare(a.transcript?.packageId ?? '') ||
        witnessName(a.row).localeCompare(witnessName(b.row))
    )
    .slice(0, limit);
  if (named.length === 0) return null;
  return {
    id,
    title: 'Hearing witnesses who are registered lobbyists',
    subtitle: `Shows ${named.length} of ${accepted.length.toLocaleString('en-US')} confirmed matches, starting with the most recent Congress that has a published transcript.`,
    sourceTable,
    totalMatches: accepted.length,
    columns: [
      { key: 'witness', label: 'Hearing witness' },
      { key: 'org', label: 'Organization represented' },
      { key: 'position', label: 'Position' },
      { key: 'chamber', label: 'Chamber' },
      { key: 'congress', label: 'Congress', align: 'right', mono: true },
    ],
    rows: named.map(({ row }, idx) => toMatchRow(row, idx)),
  };
}
