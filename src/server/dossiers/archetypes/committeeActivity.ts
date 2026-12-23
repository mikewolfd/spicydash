import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asString as s, formatOrdinal } from '../../../utils/civicPrimitives.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { dossierIsoDay, type DossierSliceResult, type RawDossierRow } from '../dossierHelpers.ts';
import { readCompleteDossierTable } from '../fullTableReads.ts';
import { countCoverage, isUnreadCoverage } from '../reportedValues.ts';

type CommitteeActivity = Pick<LiveArchetypeDossier, 'tables' | 'stats' | 'ddkTables'>;

const MAX_MEETINGS_SHOWN = 25;

function meetingUrl(row: RawDossierRow): string | null {
  const congress = Number(row.congress);
  const chamber = s(row.chamber).toLowerCase();
  const eventId = s(row.event_id);
  if (!Number.isInteger(congress) || !/^(?:house|senate)$/.test(chamber) || !/^\d+$/.test(eventId)) return null;
  return `https://www.congress.gov/event/${formatOrdinal(congress)}-congress/${chamber}-event/${eventId}`;
}

/** The source never says that a meeting took place: past ones stay "Scheduled". */
function meetingStatus(row: RawDossierRow, today: string): string {
  const status = s(row.meeting_status);
  if (/^(?:canceled|cancelled|postponed)$/i.test(status)) return status;
  const day = dossierIsoDay(row.meeting_date);
  if (!day) return status || 'Not reported';
  return day >= today ? 'Upcoming' : 'Date has passed';
}

function meetsHere(row: RawDossierRow, code: string): boolean {
  if (s(row.committee_system_code).toLowerCase() === code) return true;
  return (
    Array.isArray(row.committees) &&
    row.committees.some((c) => s((c as RawDossierRow | null)?.systemCode).toLowerCase() === code)
  );
}

function buildCommitteeMeetingsTable(meetings: RawDossierRow[], today: string): DataTableSection {
  const shown = meetings.slice(0, MAX_MEETINGS_SHOWN);
  return {
    id: 'committee-meetings',
    title: 'Meetings and hearings',
    subtitle: 'Hearings hear from witnesses. In markups, members change bills and vote on them. Newest first.',
    sourceTable: 'committee_meetings',
    totalMatches: meetings.length,
    coverage: { state: 'complete', count: meetings.length },
    scopeNote:
      meetings.length > shown.length
        ? `Showing the newest ${shown.length} of ${meetings.length.toLocaleString('en-US')}.`
        : undefined,
    columns: [
      { key: 'date', label: 'Date', mono: true },
      { key: 'title', label: 'Topic' },
      { key: 'type', label: 'Type' },
      { key: 'bills', label: 'Bills', align: 'right', mono: true },
      { key: 'status', label: 'Status' },
    ],
    rows: shown.map((row) => {
      const url = meetingUrl(row);
      const bills = Array.isArray(row.bill_ids) ? row.bill_ids.length : 0;
      return {
        id: `meeting-${s(row.event_id)}`,
        cells: {
          date: dossierIsoDay(row.meeting_date) || 'Not reported',
          title: s(row.title) || 'Untitled meeting',
          type: s(row.meeting_type) || 'Not reported',
          bills: bills > 0 ? bills.toLocaleString('en-US') : '—',
          status: meetingStatus(row, today),
        },
        cellHrefs: url ? { title: { url, label: 'Open the meeting on Congress.gov', external: true } } : undefined,
      };
    }),
  };
}

function buildSubcommitteesTable(subcommittees: RawDossierRow[]): DataTableSection {
  return {
    id: 'committee-subcommittees',
    title: 'Its subcommittees',
    subtitle: 'Smaller groups of its members that handle one subject each.',
    sourceTable: 'committees',
    coverage: { state: 'complete', count: subcommittees.length },
    columns: [{ key: 'name', label: 'Subcommittee', fullWidth: true }],
    rows: subcommittees.map((row) => ({
      id: `subcommittee-${s(row.system_code)}`,
      cells: { name: s(row.name) || s(row.system_code).toUpperCase() },
      cellDestinations: {
        name: { kind: 'archetype', archetype: 'congressional-committee', key: s(row.system_code) },
      },
    })),
  };
}

export function buildCommitteeActivity(
  committeeCode: string,
  committees: Pick<DossierSliceResult, 'rows'>,
  meetings: Pick<DossierSliceResult, 'rows' | 'coverage'>,
  today: string = new Date().toISOString().slice(0, 10)
): CommitteeActivity {
  const code = committeeCode.trim().toLowerCase();
  const held = meetings.rows
    .filter((row) => meetsHere(row, code))
    .sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)));
  const subcommittees = committees.rows
    .filter((row) => s(row.parent_system_code).toLowerCase() === code && row.is_current === true)
    .sort((a, b) => s(a.name).localeCompare(s(b.name)));
  const congresses = meetings.rows.map((r) => Number(r.congress)).filter(Number.isInteger).sort((a, b) => a - b);
  const span = congresses.length > 0 ? `${formatOrdinal(congresses[0])} and later Congresses` : undefined;
  const upcoming = held.filter((row) => meetingStatus(row, today) === 'Upcoming').length;

  return {
    tables: [
      ...(held.length > 0 ? [buildCommitteeMeetingsTable(held, today)] : []),
      ...(subcommittees.length > 0 ? [buildSubcommitteesTable(subcommittees)] : []),
    ],
    stats:
      held.length > 0 && !isUnreadCoverage(meetings.coverage)
        ? [
            {
              label: 'Meetings and hearings',
              value: held.length.toLocaleString('en-US'),
              coverage: countCoverage(meetings.coverage, held.length),
              scopeNote: span,
              targetSectionId: 'committee-meetings',
              plainNote:
                upcoming > 0
                  ? `${countOf(upcoming, 'is', 'are')} still to come. Subcommittee meetings are on their own pages.`
                  : 'Subcommittee meetings are on their own pages.',
              stafferNote: 'committee_meetings by committee code (full table read), canceled ones included.',
            },
          ]
        : [],
    ddkTables: [
      { tableName: 'committee_meetings', plainRole: 'Scheduled committee meetings and hearings' },
      { tableName: 'committees', plainRole: 'Committees and their subcommittees' },
    ],
  };
}

export async function loadCommitteeActivity(committeeCode: string): Promise<CommitteeActivity> {
  const [committees, meetings] = await Promise.all([
    readCompleteDossierTable('committees', ['system_code', 'name', 'parent_system_code', 'is_current']),
    readCompleteDossierTable('committee_meetings', [
      'congress', 'chamber', 'event_id', 'title', 'meeting_type', 'meeting_status', 'meeting_date',
      'committee_system_code', 'committees', 'bill_ids',
    ]),
  ]);
  return buildCommitteeActivity(committeeCode, committees, meetings);
}
