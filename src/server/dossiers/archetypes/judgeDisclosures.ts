import { countOf } from '../../../utils/joinNames.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import {
  asOptionalNumber,
  asString as s,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { reportedJudicialGifts, reportedJudicialTrips } from '../../judicialDisclosureRules.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

const MAX_TRIPS_SHOWN = 60;
const MAX_GIFTS_SHOWN = 40;
const MAX_REPORTS_SHOWN = 40;
/** Report kinds as numbered by CourtListener; -1 means the kind was not recorded. */
const REPORT_TYPES: Record<number, string | undefined> = {
  0: 'Nomination report',
  1: 'Initial report',
  2: 'Annual report',
  3: 'Final report',
};

export interface JudgeSliceCoverages {
  appts?: CoverageState;
  disc?: CoverageState;
  reimb?: CoverageState;
  gifts?: CoverageState;
}

export interface JudgeDisclosureRecords {
  /** Why this archive cannot answer for the judge; absent when its counts are meaningful. */
  gap?: { reason: string; coveredRange?: string };
  reports: RawDossierRow[];
  trips: RawDossierRow[];
  gifts: RawDossierRow[];
  yearByReportId: Map<string, string>;
}

export interface ArchiveYears {
  first: number;
  last: number;
}

export function findArchiveYears(disclosureRows: RawDossierRow[]): ArchiveYears | undefined {
  const years = disclosureRows.map((d) => asOptionalNumber(d.year) ?? 0).filter((y) => y > 0);
  if (years.length === 0) return undefined;
  return {
    first: years.reduce((min, y) => Math.min(min, y)),
    last: years.reduce((max, y) => Math.max(max, y)),
  };
}

function findArchiveGap(
  personId: string | undefined,
  archiveYears: ArchiveYears | undefined,
  lastServiceYear: number | undefined
): JudgeDisclosureRecords['gap'] {
  if (archiveYears && lastServiceYear !== undefined && lastServiceYear < archiveYears.first) {
    return {
      reason: 'This judge left the bench before the disclosure archive begins',
      coveredRange: `${archiveYears.first}–${archiveYears.last}`,
    };
  }
  return personId ? undefined : { reason: 'No financial disclosure record is linked to this judge.' };
}

export function collectJudgeDisclosures(
  personId: string | undefined,
  disclosureRows: RawDossierRow[],
  tripRows: RawDossierRow[],
  giftRows: RawDossierRow[],
  lastServiceYear?: number,
  archiveYears: ArchiveYears | undefined = findArchiveYears(disclosureRows)
): JudgeDisclosureRecords {
  const reports = personId
    ? disclosureRows
        .filter((d) => s(d.person_id) === personId)
        .sort((a, b) => s(b.year).localeCompare(s(a.year)))
    : [];
  const yearByReportId = new Map(
    reports.map((d) => [s(d.financial_disclosure_id), s(d.year)] as const)
  );
  const yearOf = (row: RawDossierRow) => yearByReportId.get(s(row.financial_disclosure_id)) ?? '';
  const ownNewestFirst = (rows: RawDossierRow[]) =>
    rows
      .filter((r) => yearByReportId.has(s(r.financial_disclosure_id)))
      .sort((a, b) => yearOf(b).localeCompare(yearOf(a)));
  return {
    ...(reports.length === 0 ? { gap: findArchiveGap(personId, archiveYears, lastServiceYear) } : {}),
    reports,
    trips: ownNewestFirst(reportedJudicialTrips(tripRows).entries),
    gifts: ownNewestFirst(reportedJudicialGifts(giftRows).entries),
    yearByReportId,
  };
}

function newestOf(total: number, limit: number, noun: string): string | undefined {
  return total > limit
    ? `Showing the ${limit} newest of ${total.toLocaleString('en-US')} ${noun}.`
    : undefined;
}

export function buildJudicialDisclosureTables(
  records: JudgeDisclosureRecords,
  coverages?: JudgeSliceCoverages
): DataTableSection[] {
  const { reports, trips, gifts, yearByReportId } = records;
  const reportYear = (row: RawDossierRow) =>
    yearByReportId.get(s(row.financial_disclosure_id)) || NOT_REPORTED;
  const tables: DataTableSection[] = [];
  if (trips.length > 0) {
    tables.push({
      id: 'judge-reimbursements',
      title: 'Travel reimbursements',
      subtitle: 'Travel, speaking, and seminar reimbursements disclosed on annual judicial financial reports.',
      sourceTable: 'court_financial_disclosure_reimbursements',
      totalMatches: trips.length,
      scopeNote: newestOf(trips.length, MAX_TRIPS_SHOWN, 'reimbursements'),
      ...(coverages?.reimb ? { coverage: coverages.reimb } : {}),
      columns: [
        { key: 'year', label: 'Report year', mono: true },
        { key: 'source', label: 'Sponsoring organization' },
        { key: 'location', label: 'Location' },
        { key: 'purpose', label: 'Purpose or event' },
      ],
      rows: trips.slice(0, MAX_TRIPS_SHOWN).map((r, idx) => ({
        id: `reimb-${idx}`,
        cells: {
          year: reportYear(r),
          source: normalizeDisplayName(s(r.source)) || NOT_REPORTED,
          location: s(r.location) || NOT_REPORTED,
          purpose: clip(s(r.purpose), 140) || NOT_REPORTED,
        },
      })),
    });
  }
  if (gifts.length > 0) {
    tables.push({
      id: 'judge-gifts',
      title: 'Disclosed judicial gifts',
      subtitle: 'Reportable gifts recorded in judicial financial disclosure filings.',
      sourceTable: 'court_financial_disclosure_gifts',
      totalMatches: gifts.length,
      scopeNote: newestOf(gifts.length, MAX_GIFTS_SHOWN, 'gifts'),
      ...(coverages?.gifts ? { coverage: coverages.gifts } : {}),
      columns: [
        { key: 'year', label: 'Report year', mono: true },
        { key: 'source', label: 'Gift source' },
        { key: 'description', label: 'Description' },
        { key: 'value', label: 'Reported value', align: 'right', mono: true },
      ],
      rows: gifts.slice(0, MAX_GIFTS_SHOWN).map((g, idx) => ({
        id: `gift-${idx}`,
        cells: {
          year: reportYear(g),
          source: normalizeDisplayName(s(g.source)) || NOT_REPORTED,
          description: clip(s(g.description), 120) || NOT_REPORTED,
          value: s(g.value) || NOT_REPORTED,
        },
      })),
    });
  }
  if (reports.length > 0) {
    tables.push({
      id: 'judge-disclosures',
      title: 'Judicial financial disclosure reports',
      subtitle: 'Reports archived by CourtListener. Open one to read the original filing.',
      sourceTable: 'court_financial_disclosures',
      totalMatches: reports.length,
      scopeNote: newestOf(reports.length, MAX_REPORTS_SHOWN, 'reports'),
      ...(coverages?.disc ? { coverage: coverages.disc } : {}),
      columns: [
        { key: 'year', label: 'Year', mono: true },
        { key: 'reportType', label: 'Report type' },
        { key: 'filing', label: 'Original filing' },
      ],
      rows: reports.slice(0, MAX_REPORTS_SHOWN).map((d, idx) => {
        const path = s(d.filepath);
        const year = s(d.year);
        return {
          id: `disc-${idx}`,
          cells: {
            year: year || NOT_REPORTED,
            reportType: REPORT_TYPES[asOptionalNumber(d.report_type) ?? -1] ?? NOT_REPORTED,
            filing: path ? 'Open report (PDF)' : 'Not available',
          },
          cellHrefs: path
            ? {
                filing: {
                  url: `https://storage.courtlistener.com/${encodeURI(path)}`,
                  label: `Open ${year ? `${year} ` : ''}disclosure report (PDF)`,
                  external: true,
                },
              }
            : undefined,
        };
      }),
    });
  }
  return tables;
}

/** Counts are totals only when the source was read whole and can answer for this judge. */
function judgeCountCoverage(
  gap: JudgeDisclosureRecords['gap'],
  count: number,
  source?: CoverageState
): CoverageState {
  if (source?.state === 'failed' || source?.state === 'not_loaded') return source;
  if (gap) return { state: 'not_covered', ...gap };
  if (source?.state === 'partial_sample') return { ...source, matchedInSample: count };
  return count > 0 ? { state: 'complete', count } : { state: 'confirmed_empty' };
}

export function buildJudicialDisclosureStats(
  records: JudgeDisclosureRecords,
  coverages: JudgeSliceCoverages | undefined,
  disclosureStafferNote: string
): KeyStat[] {
  const stat = (count: number, targetSectionId: string, source?: CoverageState) => {
    const coverage = judgeCountCoverage(records.gap, count, source);
    const { displayValue, scopeNote } = formatCoverageStatDisplay(coverage);
    return {
      value: displayValue,
      scopeNote,
      coverage,
      ...(count > 0 ? { targetSectionId } : {}),
    };
  };
  return [
    {
      label: 'Financial disclosures',
      unit: records.reports.length === 1 ? 'report' : 'reports',
      ...stat(records.reports.length, 'judge-disclosures', coverages?.disc),
      plainNote: 'Judicial financial disclosure reports in the CourtListener archive.',
      stafferNote: disclosureStafferNote,
    },
    {
      label: 'Travel reimbursements',
      unit: records.trips.length === 1 ? 'entry' : 'entries',
      ...stat(records.trips.length, 'judge-reimbursements', coverages?.reimb),
      plainNote: 'Reimbursed trips reported in financial disclosures.',
      stafferNote: 'court_financial_disclosure_reimbursements.',
    },
    {
      label: 'Disclosed gifts',
      unit: records.gifts.length === 1 ? 'entry' : 'entries',
      ...stat(records.gifts.length, 'judge-gifts', coverages?.gifts),
      plainNote: 'Reportable gifts recorded across disclosure filings.',
      stafferNote: 'court_financial_disclosure_gifts.',
    },
  ];
}

/** "18 financial disclosure reports, 4 travel reimbursements, and 1 gift", or nothing at all. */
export function describeJudgeDisclosures(records: JudgeDisclosureRecords): string {
  if (records.reports.length === 0) return '';
  return `${countOf(records.reports.length, 'financial disclosure report', 'financial disclosure reports')}, listing ${countOf(records.trips.length, 'travel reimbursement', 'travel reimbursements')} and ${countOf(records.gifts.length, 'gift', 'gifts')}`;
}
