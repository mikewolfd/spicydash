import type { DataTableRow, DataTableSection } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asOptionalNumber,
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { committeeReports, REPORT_COLUMNS } from '../../committeeReports.ts';
import { countStat, rankedBars, usdStat, type KeyedStat } from '../insightStats.ts';
import {
  makeBars,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { postalAreaName } from './placeNames.ts';

interface SeatAllowance {
  seat: string;
  member: string;
  amount: number;
}

interface AllowanceYear {
  year: number;
  seats: SeatAllowance[];
  median: number;
}

function median(sortedValues: number[]): number {
  const last = sortedValues.length - 1;
  return (sortedValues[Math.floor(last / 2)] + sortedValues[Math.ceil(last / 2)]) / 2;
}

/** The state and district of an office. The reports write one seat in several ways. */
function seatKey(row: Record<string, unknown>): string {
  const state = str(row.state_literal).toUpperCase().replace(/[^A-Z]/g, '');
  const district = Number(str(row.district_literal).replace(/\D/g, '') || 0);
  return state ? `${state === 'NMI' ? 'MP' : state}-${district}` : '';
}

/**
 * Yearly allowance of each House seat. The House prints the same yearly amount again
 * every quarter, so only the newest report of a seat's allowance counts.
 */
function allowancesByYear(rows: Record<string, unknown>[]): AllowanceYear[] {
  const newest = new Map<string, { row: Record<string, unknown>; reported: string }>();
  for (const row of rows) {
    const seat = seatKey(row);
    const year = num(row.allowance_year);
    if (!seat || !year || asOptionalNumber(row.value_decimal) == null) continue;
    const reported = formatIsoDate(row.report_period_start);
    const key = `${year}|${seat}`;
    const known = newest.get(key);
    if (!known || reported > known.reported) newest.set(key, { row, reported });
  }
  const byYear = new Map<number, SeatAllowance[]>();
  for (const [key, { row }] of newest) {
    const [year, seat] = key.split('|');
    const seats = byYear.get(Number(year)) ?? [];
    seats.push({ seat, member: str(row.label, 'Member not named'), amount: num(row.value_decimal) });
    byYear.set(Number(year), seats);
  }
  return [...byYear.entries()]
    .map(([year, seats]) => ({
      year,
      seats: seats.sort((a, b) => b.amount - a.amount || a.seat.localeCompare(b.seat)),
      median: median(seats.map((s) => s.amount).sort((a, b) => a - b)),
    }))
    .sort((a, b) => a.year - b.year);
}

function seatName(seat: string): string {
  const [state, district] = seat.split('-');
  return Number(district) > 0
    ? `${postalAreaName(state)}, district ${district}`
    : `${postalAreaName(state)}, at large`;
}

const EXPECTED_PAGE_STATUS = 'allowance_summary_read';
const PAGE_STATUS_NOTES: Readonly<Record<string, string>> = {
  allowance_formula_unparsed: 'explain how allowances are calculated and list no office',
};

/** What the pages without office amounts contain, by the status the reader recorded. */
function otherPagesNote(pages: Record<string, unknown>[]): string {
  const other = topCounts(
    pages.filter((row) => row.page_status !== EXPECTED_PAGE_STATUS),
    'page_status',
    'not recorded'
  );
  if (other.length === 0) return 'Every page lists office allowances';
  return other
    .map(({ key, count }) =>
      PAGE_STATUS_NOTES[key]
        ? `${count.toLocaleString('en-US')} pages ${PAGE_STATUS_NOTES[key]}`
        : `${count.toLocaleString('en-US')} pages could not be read`
    )
    .join('; ');
}

function allowanceTable(latest: AllowanceYear): DataTableSection {
  const top = latest.seats.slice(0, 10);
  return {
    id: 'office-largest-allowances',
    title: `Largest House office allowances in ${latest.year}`,
    subtitle:
      'The most each office may spend in the year on staff, travel, mail and rent. It is not what the office spent.',
    sourceTable: 'house_allowance_summary_values',
    totalMatches: latest.seats.length,
    columns: [
      { key: 'member', label: 'Member' },
      { key: 'seat', label: 'Seat' },
      { key: 'amount', label: `${latest.year} allowance`, align: 'right', mono: true },
    ],
    rows: top.map((s) => ({
      id: `allowance-${s.seat}`,
      cells: { member: s.member, seat: seatName(s.seat), amount: formatUsdCompact(s.amount) },
      sortValues: { amount: s.amount },
    })),
    visual: rankedBars(
      `${latest.year} allowance`,
      top.map((s) => ({
        id: `allowance-${s.seat}`,
        label: s.member,
        sublabel: seatName(s.seat),
        value: s.amount,
        valueLabel: formatUsdCompact(s.amount),
      }))
    ),
  };
}

function allowanceStats(years: AllowanceYear[]): KeyedStat[] {
  const latest = years.at(-1);
  if (!latest) return [];
  const highest = latest.seats[0];
  return [
    usdStat({
      key: 'median-allowance',
      label: `Typical office allowance, ${latest.year}`,
      value: latest.median,
      periodLabel: String(latest.year),
      plainNote: `Half of the ${latest.seats.length.toLocaleString('en-US')} House offices may spend more than this in the year`,
      scopeNote: 'A spending limit, not money spent',
      stafferNote: 'house_allowance_summary_values · median by seat',
      targetSectionId: 'office-largest-allowances',
    }),
    usdStat({
      key: 'total-allowance',
      label: `All House offices, ${latest.year}`,
      value: latest.seats.reduce((sum, s) => sum + s.amount, 0),
      periodLabel: String(latest.year),
      plainNote: `Allowances of ${latest.seats.length.toLocaleString('en-US')} offices, including delegates`,
      stafferNote: 'house_allowance_summary_values · sum by seat',
    }),
    usdStat({
      key: 'highest-allowance',
      label: `Largest allowance, ${latest.year}`,
      value: highest.amount,
      periodLabel: String(latest.year),
      plainNote: `${highest.member}, ${seatName(highest.seat)}`,
      stafferNote: 'house_allowance_summary_values · largest seat',
      targetSectionId: 'office-largest-allowances',
    }),
  ];
}

export function transformOfficeSpending(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  allowancePages: ExtendedTableSlice,
  activityReports: ExtendedTableSlice,
  houseDisclosureCount: number,
  allowanceAmounts: Record<string, unknown>[] = []
): InsightDashboard {
  const years = allowancesByYear(allowanceAmounts);
  const latest = years.at(-1);
  const lowest = [...years].sort((a, b) => a.median - b.median)[0];
  const pagesNote = otherPagesNote(allowancePages.rows);
  const reports = committeeReports(activityReports.rows);
  const differing = reports.filter((report) => report.differingCounts).length;
  const rows: DataTableRow[] = reports.map(
    ({ packageId, meta, committee, rawTitle, date, bills }) => ({
      id: packageId,
      cells: {
        report: meta.reportCitation || packageId,
        committee:
          [meta.chamber, committee || rawTitle].filter(Boolean).join(' ') ||
          'Committee not named',
        congress: meta.periodLabel || 'Not stated',
        bills: bills || 'Not stated',
        issued: date || 'Undated',
      },
      sortValues: { issued: date || '' },
      cellHrefs: meta.govInfoUrl
        ? {
            report: {
              url: meta.govInfoUrl,
              label: `Read ${meta.reportCitation || packageId} on GovInfo`,
            },
          }
        : undefined,
    })
  );

  const headline = latest
    ? `A typical House office may spend ${formatUsdCompact(latest.median)} in ${latest.year}${lowest && lowest.year < latest.year ? `, up from a low of ${formatUsdCompact(lowest.median)} in ${lowest.year}` : ''}`
    : 'House office allowances are not available';

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. The allowance is the yearly limit for staff, travel, mail and rent, not what each office spent. Amounts are not adjusted for inflation.`,
    takeaways: [
      ...(latest
        ? [
            `${latest.seats[0].member} has the largest ${latest.year} allowance, ${formatUsdCompact(latest.seats[0].amount)}.`,
          ]
        : []),
      `The data also lists ${reports.length} reports in which House and Senate committees describe their own work.`,
    ],
    stats: [
      ...allowanceStats(years),
      countStat({
        key: 'committee-reports',
        label: 'Activity reports',
        value: reports.length,
        plainNote: 'Reports in which House and Senate committees describe their own work',
        stafferNote: 'house_activity_reports · distinct reports',
        targetSectionId: 'office-committee-activity',
      }),
      countStat({
        key: 'allowance-pages',
        label: 'Allowance pages',
        value: allowancePages.totalRows,
        plainNote: `Pages of the House spending reports behind these figures. ${pagesNote}.`,
        stafferNote: 'house_allowance_summary_pages · rows',
      }),
      countStat({
        key: 'house-disclosures',
        label: 'House disclosures',
        value: houseDisclosureCount,
        plainNote: 'Personal financial filings by House members, candidates and staff',
        stafferNote: 'house_disclosure_filings · rows',
      }),
    ],
    comparisonChart: {
      id: 'office-allowance-by-year',
      sourceTable: 'house_allowance_summary_values',
      title: 'Typical House office allowance, by year',
      subtitle:
        'The middle yearly spending limit across all House offices. Not adjusted for inflation, and not what offices spent.',
      primarySeriesName: 'Median allowance',
      unit: 'usd',
      points: makeBars(
        years.map((y) => ({
          label: String(y.year),
          value: y.median,
          valueLabel: formatUsdCompact(y.median),
          meta: `${y.seats.length.toLocaleString('en-US')} offices`,
        })),
        years.length
      ),
    },
    tables: [
      ...(latest ? [allowanceTable(latest)] : []),
      {
        id: 'office-committee-activity',
        title: 'House and Senate committee reports',
        subtitle:
          'Each report appears once, newest first. A report can cover an earlier Congress than the one that issued it.',
        scopeNote: `Bill counts differ across text versions for ${differing} reports. Ranges show the lowest and highest counts of distinct bills cited.`,
        sourceTable: 'house_activity_reports',
        columns: [
          { key: 'report', label: 'Report' },
          { key: 'committee', label: 'Committee' },
          { key: 'congress', label: 'Period covered' },
          {
            key: 'bills',
            label: 'Bills cited',
            align: 'right',
            mono: true,
            sortable: false,
          },
          { key: 'issued', label: 'Date issued', mono: true },
        ],
        rows,
      },
    ],
  };
}

export async function buildOfficeSpendingInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const houseDisclosures = ctx.count('house_disclosure_filings');
  const [allowancePages, activityReports, allowanceAmounts] = await Promise.all([
    ctx.read(
      'house_allowance_summary_pages',
      ['page_status'],
      5_000
    ),
    ctx.read('house_activity_reports', REPORT_COLUMNS, 1_000),
    ctx.read(
      'house_allowance_summary_values',
      [
        'allowance_year',
        'report_period_start',
        'state_literal',
        'district_literal',
        'label',
        'value_decimal',
      ],
      60_000
    ),
  ]);
  return transformOfficeSpending(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    allowancePages,
    activityReports,
    houseDisclosures.totalRows,
    allowanceAmounts.rows
  );
}
