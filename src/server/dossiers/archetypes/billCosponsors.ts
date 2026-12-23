import type { CoverageState } from '../../../types/coverage.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { asNumber as n, asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { dossierIsoDay, type RawDossierRow } from '../dossierHelpers.ts';

export const BILL_COSPONSOR_COLUMNS = [
  'bill_id',
  'cosponsor_index',
  'bioguide_id',
  'full_name',
  'sponsorship_date',
  'is_original',
  'sponsorship_withdrawn_date',
  'party',
  'state',
  'district',
];

export interface BillCosponsors {
  stat: KeyStat;
  table?: DataTableSection;
}

const PARTIES: Record<string, { name: string; one: string; many: string }> = {
  D: { name: 'Democrat', one: 'Democrat', many: 'Democrats' },
  R: { name: 'Republican', one: 'Republican', many: 'Republicans' },
  I: { name: 'Independent', one: 'independent', many: 'independents' },
  ID: { name: 'Independent', one: 'independent', many: 'independents' },
  L: { name: 'Libertarian', one: 'Libertarian', many: 'Libertarians' },
};

/** "Rep. Comer, James [R-KY-1]" becomes "Comer, James": the other columns hold the rest. */
export function cosponsorName(fullName: string): string {
  return fullName
    .replace(/^(?:Rep|Sen|Del|Resident Commissioner|Resident Comm|Rescom|Commish|Com)\.?\s+/i, '')
    .replace(/\s*\[[^\]]*\]\s*$/, '')
    .trim();
}

/** "212 Democrats, 118 Republicans", largest first. */
export function countParties(rows: RawDossierRow[]): string {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const code = s(row.party).toUpperCase();
    const key = code === 'ID' ? 'I' : code;
    if (PARTIES[key]) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => `${count.toLocaleString('en-US')} ${count === 1 ? PARTIES[key].one : PARTIES[key].many}`)
    .join(', ');
}

function describeSeat(row: RawDossierRow): string {
  const state = s(row.state).toUpperCase();
  const district = asOptionalNumber(row.district);
  if (!state) return 'Not reported';
  return district ? `${state}-${String(district).padStart(2, '0')}` : state;
}

const hasWithdrawn = (row: RawDossierRow) => Boolean(s(row.sponsorship_withdrawn_date));

/**
 * The names come from one table and an older plain count from the bill itself. The bill's
 * count fills in where there are no names, so a bill that has cosponsors never shows none.
 */
function buildCosponsorStat(
  rows: RawDossierRow[],
  read: CoverageState | undefined,
  countOnBill: number | null
): KeyStat {
  const base = {
    label: 'Cosponsors',
    plainNote: 'Lawmakers signed on as cosponsors.',
    stafferNote: 'bill_cosponsors by bill_id, or congress_bills.cosponsor_count where no names are listed.',
  };
  if (rows.length > 0) {
    const active = rows.filter((r) => !hasWithdrawn(r));
    const withdrawn = rows.length - active.length;
    const parties = countParties(active);
    return {
      ...base,
      value: active.length.toLocaleString('en-US'),
      coverage: { state: 'complete', count: active.length },
      scopeNote:
        [parties, withdrawn > 0 ? `${withdrawn.toLocaleString('en-US')} withdrew` : ''].filter(Boolean).join('. ') ||
        undefined,
      targetSectionId: 'bill-cosponsors',
    };
  }
  if (countOnBill !== null) {
    return {
      ...base,
      value: countOnBill.toLocaleString('en-US'),
      coverage: { state: 'complete', count: countOnBill },
      scopeNote: countOnBill > 0 ? 'The names could not be listed for this bill.' : undefined,
    };
  }
  if (!read || read.state === 'confirmed_empty' || read.state === 'complete') {
    return { ...base, value: 'Not reported' };
  }
  const { displayValue, scopeNote } = formatCoverageStatDisplay(read);
  return { ...base, value: displayValue, scopeNote, coverage: read };
}

export function buildBillCosponsors(
  cosponsorRows: RawDossierRow[],
  read: CoverageState | undefined,
  countOnBill: number | null
): BillCosponsors {
  const rows = [...cosponsorRows].sort((a, b) => n(a.cosponsor_index) - n(b.cosponsor_index));
  const stat = buildCosponsorStat(rows, read, countOnBill);
  if (rows.length === 0) return { stat };
  return {
    stat,
    table: {
      id: 'bill-cosponsors',
      title: 'Cosponsors',
      subtitle: 'Members who signed on in support of the bill, in the order they joined.',
      sourceTable: 'bill_cosponsors',
      coverage: { state: 'complete', count: rows.length },
      columns: [
        { key: 'name', label: 'Member' },
        { key: 'party', label: 'Party' },
        { key: 'seat', label: 'State or district' },
        { key: 'joined', label: 'Joined', mono: true },
      ],
      rows: rows.map((r, idx) => {
        const bioguideId = s(r.bioguide_id);
        const name = cosponsorName(s(r.full_name)) || bioguideId || 'Name not reported';
        const note = hasWithdrawn(r)
          ? `Withdrew ${dossierIsoDay(r.sponsorship_withdrawn_date)}`.trim()
          : r.is_original === true
            ? 'From the start'
            : '';
        return {
          id: `cosponsor-${idx}`,
          cells: {
            name,
            party: PARTIES[s(r.party).toUpperCase()]?.name ?? (s(r.party) || 'Not reported'),
            seat: describeSeat(r),
            joined: dossierIsoDay(r.sponsorship_date) || 'Not reported',
          },
          cellSubtext: note ? { joined: note } : undefined,
          cellDestinations: bioguideId
            ? { name: { kind: 'archetype', archetype: 'member-of-congress', key: bioguideId } }
            : undefined,
        };
      }),
    },
  };
}
