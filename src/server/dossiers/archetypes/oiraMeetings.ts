import { asString as s } from '../../../utils/civicPrimitives.ts';
import { kindKey, type FiledTable } from '../../core/lookupFiles.ts';
import { dossierIsoDay, type RawDossierRow } from '../dossierHelpers.ts';
import { normalizeLegalName } from './legalNames.ts';

const DAY_MS = 86_400_000;

/** Whole days elapsed between two ISO dates when `endIso >= startIso`, else null. */
export function elapsedDaysBetween(startIso: string, endIso: string): number | null {
  if (!startIso || !endIso) return null;
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.floor((end - start) / DAY_MS);
}

/** First and last day that the meeting log covers. */
export interface MeetingLogSpan {
  first: string;
  last: string;
}

export function describeMeetingLogYears({ first, last }: MeetingLogSpan): string {
  const [firstYear, lastYear] = [first.slice(0, 4), last.slice(0, 4)];
  return firstYear === lastYear ? firstYear : `${firstYear}–${lastYear}`;
}

export function findMeetingLogSpan(meetingRows: RawDossierRow[]): MeetingLogSpan | null {
  const days = meetingRows.map((m) => dossierIsoDay(m.meeting_date)).filter(Boolean).sort();
  return days.length > 0 ? { first: days[0], last: days[days.length - 1] } : null;
}

/** Meetings at the White House regulatory office, by rule number and by the name of who asked for them. */
export const OIRA_MEETINGS: FiledTable<MeetingLogSpan | null> = {
  table: 'oira_meetings',
  keyColumn: 'rule-or-organization',
  columns: [
    'rin', 'meeting_date', 'meeting_status', 'requestor_name', 'requestor_organization', 'title', 'url',
  ],
  keysOf: (row) => [s(row.rin), kindKey('org', normalizeLegalName(s(row.requestor_organization)))],
  summarize: findMeetingLogSpan,
  rowsPerFile: 50,
};
