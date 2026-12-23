import type { DataTableSection } from '../../../types/visualizations.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { dossierIsoDay, type RawDossierRow } from '../dossierHelpers.ts';

export const PLACE_MEMBER_COLUMNS = [
  'bioguide_id', 'name_official_full', 'name_first', 'name_last', 'roster', 'current_term_type',
  'current_term_state', 'current_term_party', 'current_term_district', 'last_term_end',
];

export function memberName(row: RawDossierRow): string {
  return s(row.name_official_full) || [s(row.name_first), s(row.name_last)].filter(Boolean).join(' ') || s(row.bioguide_id);
}

const isSenator = (row: RawDossierRow) => /^sen/i.test(s(row.current_term_type));

/** The members who serve this place now: both senators, and the representatives of its districts. */
export function selectPlaceMembers(
  members: RawDossierRow[],
  stateAbbr: string,
  servesDistrict: (district: string) => boolean
): RawDossierRow[] {
  return members
    // Past members keep the details of their last term, so only the roster says who serves now
    .filter((m) => s(m.roster) === 'current' && s(m.current_term_state).toUpperCase() === stateAbbr)
    .filter((m) => isSenator(m) || servesDistrict(s(m.current_term_district)))
    .sort(
      (a, b) =>
        Number(isSenator(b)) - Number(isSenator(a)) ||
        Number(s(a.current_term_district)) - Number(s(b.current_term_district)) ||
        memberName(a).localeCompare(memberName(b))
    );
}

/** The one House member of a district. None when the seat is empty or the list names several. */
export function findRepresentative(members: RawDossierRow[]): RawDossierRow | null {
  const representatives = members.filter((m) => !isSenator(m));
  return representatives.length === 1 ? representatives[0] : null;
}

export function buildPlaceMembersTable(members: RawDossierRow[]): DataTableSection[] {
  if (members.length === 0) return [];
  return [
    {
      id: 'place-members',
      title: 'Who represents it in Congress now',
      subtitle: 'Every state has two senators. Each House member serves one district.',
      sourceTable: 'members',
      coverage: { state: 'complete', count: members.length },
      columns: [
        { key: 'name', label: 'Member' },
        { key: 'seat', label: 'Seat' },
        { key: 'party', label: 'Party' },
        { key: 'until', label: 'Term ends', mono: true },
      ],
      rows: members.map((m) => {
        const district = Number(s(m.current_term_district));
        return {
          id: `member-${s(m.bioguide_id)}`,
          cells: {
            name: memberName(m),
            seat: isSenator(m) ? 'Senate' : district > 0 ? `House, District ${district}` : 'House, whole state',
            party: s(m.current_term_party) || 'Not reported',
            until: dossierIsoDay(m.last_term_end) || 'Not reported',
          },
          cellDestinations: {
            name: { kind: 'archetype', archetype: 'member-of-congress', key: s(m.bioguide_id) },
          },
        };
      }),
    },
  ];
}
