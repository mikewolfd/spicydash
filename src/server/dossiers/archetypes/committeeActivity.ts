import type { LiveArchetypeDossier, MeetingVideo } from '../../../types/entities.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asString as s, formatOrdinal } from '../../../utils/civicPrimitives.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { dossierIsoDay, groupRows, type RawDossierRow } from '../dossierHelpers.ts';
import { loadSiteFile } from '../../../utils/siteData.ts';
import { logDegradedRead } from '../../logger.ts';
import { buildRelatedTable } from '../definedRecords/buildDefinedRecord.ts';
import { readRequiredDossierTable } from '../fullTableReads.ts';

import { buildCommitteeVideos } from './meetingVideos.ts';
import { COMMITTEE_LETTERS_TABLE, isAgencyReport } from './reportsToCongress.ts';

type CommitteeActivity = Pick<LiveArchetypeDossier, 'tables' | 'stats' | 'ddkTables' | 'videos'>;

const MAX_MEETINGS_SHOWN = 25;
const MAX_LETTERS_SHOWN = 25;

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

/** Every committee that holds a meeting or gets a letter. */
function committeesOf(row: RawDossierRow): Set<string> {
  const others = Array.isArray(row.committees) ? row.committees.map((c) => (c as RawDossierRow | null)?.systemCode) : [];
  return new Set([row.committee_system_code, row.referral_system_code, ...others].map((code) => s(code).toLowerCase()).filter(Boolean));
}

/** What a committee's page needs, picked in the build from every committee's meetings. */
export interface CommitteeRecord {
  /** Newest first: those the page lists, and all that were still to come when the site was built. `videos` are their recordings. */
  meetings: RawDossierRow[];
  totalMeetings: number;
  /** The first Congress in the source. */
  firstCongress: number | null;
  subcommittees: { code: string; name: string }[];
  /** The newest reports from agencies. */
  letters: RawDossierRow[];
  totalLetters: number;
}

export function pickCommitteeRecords(
  codes: string[],
  committees: RawDossierRow[],
  meetings: RawDossierRow[],
  letters: RawDossierRow[],
  today: string = new Date().toISOString().slice(0, 10)
): Map<string, CommitteeRecord> {
  const meetingsByCommittee = groupRows(meetings, committeesOf);
  const lettersByCommittee = groupRows(letters.filter(isAgencyReport), committeesOf);
  const current = committees.filter((row) => row.is_current === true);
  const subcommittees = groupRows(current, (row) => [s(row.parent_system_code).toLowerCase()]);
  const congresses = meetings.map((row) => Number(row.congress)).filter(Number.isInteger);
  const firstCongress = congresses.length > 0 ? congresses.reduce((a, b) => Math.min(a, b)) : null;
  return new Map(
    codes.map((code) => {
      const held = [...(meetingsByCommittee.get(code) ?? [])].sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)));
      const sent = [...(lettersByCommittee.get(code) ?? [])].sort((a, b) => s(b.congressional_record_date).localeCompare(s(a.congressional_record_date)));
      return [
        code,
        {
          letters: sent.slice(0, MAX_LETTERS_SHOWN).map(({ committees: _, ...row }) => ({ ...row, congress: Number(row.congress) })),
          totalLetters: sent.length,
          meetings: held
            .filter((row, i) => i < MAX_MEETINGS_SHOWN || dossierIsoDay(row.meeting_date) >= today)
            .map(({ committees: _, committee_system_code: __, ...row }) => ({ ...row, congress: Number(row.congress) })),
          totalMeetings: held.length,
          firstCongress,
          subcommittees: (subcommittees.get(code) ?? [])
            .map((row) => ({ code: s(row.system_code), name: s(row.name) }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        },
      ];
    })
  );
}

function formatBillChip(billId: string): string {
  const m = billId.trim().match(/^(\d+)-([a-z]+)-(\d+)$/i);
  if (!m) return billId.toUpperCase();
  const typeMap: Record<string, string> = {
    hr: 'H.R.',
    s: 'S.',
    hjres: 'H.J.Res.',
    sjres: 'S.J.Res.',
    hconres: 'H.Con.Res.',
    sconres: 'S.Con.Res.',
    hres: 'H.Res.',
    sres: 'S.Res.',
  };
  return `${typeMap[m[2].toLowerCase()] ?? m[2].toUpperCase()} ${m[3]}`;
}

function buildCommitteeMeetingsTable({ meetings, totalMeetings }: CommitteeRecord, today: string): DataTableSection {
  const shown = meetings.slice(0, MAX_MEETINGS_SHOWN);
  return {
    id: 'committee-meetings',
    title: 'Meetings and hearings',
    subtitle: 'Hearings hear from witnesses. In markups, members change bills and vote on them. Newest first.',
    sourceTable: 'committee_meetings',
    totalMatches: totalMeetings,
    coverage: { state: 'complete', count: totalMeetings },
    scopeNote:
      totalMeetings > shown.length
        ? `Showing the newest ${shown.length} of ${totalMeetings.toLocaleString('en-US')}.`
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
      const billIds = Array.isArray(row.bill_ids)
        ? row.bill_ids.map((b) => s(b).trim()).filter(Boolean)
        : [];
      const firstBillId = billIds[0];
      const billsCell =
        billIds.length === 0
          ? '—'
          : billIds.length === 1
            ? formatBillChip(firstBillId)
            : `${formatBillChip(firstBillId)} (+${billIds.length - 1})`;
      return {
        id: `meeting-${s(row.event_id)}`,
        cells: {
          date: dossierIsoDay(row.meeting_date) || 'Not reported',
          title: s(row.title) || 'Untitled meeting',
          type: s(row.meeting_type) || 'Not reported',
          bills: billsCell,
          status: meetingStatus(row, today),
        },
        cellDestinations: firstBillId
          ? {
              bills: {
                kind: 'archetype' as const,
                archetype: 'bill-diff' as const,
                key: firstBillId,
                label: `Open ${formatBillChip(firstBillId)}`,
              },
            }
          : undefined,
        cellHrefs: url ? { title: { url, label: 'Open the meeting on Congress.gov', external: true } } : undefined,
      };
    }),
  };
}

function buildSubcommitteesTable(subcommittees: CommitteeRecord['subcommittees']): DataTableSection {
  return {
    id: 'committee-subcommittees',
    title: 'Its subcommittees',
    subtitle: 'Smaller groups of its members that handle one subject each.',
    sourceTable: 'committees',
    coverage: { state: 'complete', count: subcommittees.length },
    columns: [{ key: 'name', label: 'Subcommittee', fullWidth: true }],
    rows: subcommittees.map(({ code, name }) => ({
      id: `subcommittee-${code}`,
      cells: { name: name || code.toUpperCase() },
      cellDestinations: {
        name: { kind: 'archetype', archetype: 'congressional-committee', key: code },
      },
    })),
  };
}

export function buildCommitteeActivity(
  record: CommitteeRecord,
  today: string = new Date().toISOString().slice(0, 10)
): CommitteeActivity {
  const { meetings, totalMeetings, firstCongress, subcommittees, letters, totalLetters } = record;
  const upcoming = meetings.filter((row) => meetingStatus(row, today) === 'Upcoming').length;

  return {
    videos: buildCommitteeVideos(meetings, today),
    tables: [
      ...(totalMeetings > 0 ? [buildCommitteeMeetingsTable(record, today)] : []),
      ...(subcommittees.length > 0 ? [buildSubcommitteesTable(subcommittees)] : []),
      ...buildRelatedTable(
        {
          ...COMMITTEE_LETTERS_TABLE,
          scopeNote: () => (totalLetters > letters.length ? `Showing the newest ${letters.length} of ${totalLetters.toLocaleString('en-US')}.` : undefined),
        },
        'house_communications',
        { rows: letters, coverage: { state: 'complete', count: totalLetters } }
      ),
    ],
    stats:
      totalMeetings > 0
        ? [
            {
              label: 'Meetings and hearings',
              value: totalMeetings.toLocaleString('en-US'),
              coverage: { state: 'complete', count: totalMeetings },
              scopeNote: firstCongress === null ? undefined : `${formatOrdinal(firstCongress)} and later Congresses`,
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
      ...(totalLetters > 0 ? [{ tableName: 'house_communications', plainRole: 'Reports that agencies sent to House committees' }] : []),
    ],
  };
}

/** The record of each committee, for the build to publish. The list of all meetings is 3 MB in a browser. */
export async function buildCommitteeRecords(
  codes: string[],
  videosByEvent: ReadonlyMap<string, MeetingVideo[]>
): Promise<Map<string, CommitteeRecord>> {
  const [committees, meetings, letters] = await Promise.all([
    readRequiredDossierTable('Committees', 'committees', ['system_code', 'name', 'parent_system_code', 'is_current']),
    readRequiredDossierTable('Committee meetings', 'committee_meetings', [
      'congress', 'chamber', 'event_id', 'title', 'meeting_type', 'meeting_status', 'meeting_date',
      'committee_system_code', 'committees', 'bill_ids',
    ]),
    readRequiredDossierTable('Letters to the House', 'house_communications', [
      'congress', 'communication_type', 'number', 'submitting_agency', 'report_nature', 'abstract', 'is_rulemaking',
      'congressional_record_date', 'referral_date', 'referral_system_code', 'committees',
    ]),
  ]);
  const recorded = meetings.rows.map((row) => ({ ...row, videos: videosByEvent.get(s(row.event_id)) }));
  return pickCommitteeRecords(codes.map((code) => code.trim().toLowerCase()), committees.rows, recorded, letters.rows);
}

export const committeeFileOf = (code: string): string => `committees/${code.trim().toLowerCase()}`;

export async function loadCommitteeActivity(committeeCode: string): Promise<CommitteeActivity | null> {
  try {
    return buildCommitteeActivity(await loadSiteFile<CommitteeRecord>(committeeFileOf(committeeCode)));
  } catch (err) {
    logDegradedRead('committeeActivity', 'committee_meetings', err);
    return null;
  }
}
