import { countOf } from '../../../utils/joinNames.ts';
import type { FileMetaData } from 'hyparquet';
import type { InsightDashboard } from '../../../types/entities.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import {
  asString as str,
  formatIsoDate,
  formatUtcShortDate,
} from '../../../utils/civicPrimitives.ts';
import { titleCaseOrg } from '../core/coreTypes.ts';
import { openReleaseTable } from '../../core/parquetSlice.ts';
import { docketCoverage } from '../../publishedSummaries.ts';
import { countStat, shareOf } from '../insightStats.ts';
import {
  makeBars,
  readableSpan,
  topCounts,
  yearSpan,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

export interface BankruptcyArchive {
  docketsCount: number;
  /** Date the archive was copied. */
  date: string;
  /** Cases without a filing date. */
  missing: number;
  /** Some filing dates are later than the copy date. */
  laterDate: boolean;
  /** Cases without a closing date, or null when the file does not say. */
  withoutClosingDate?: number | null;
}

/** What the most common SEC forms are for. Other forms keep their official number alone. */
const SEC_FORM_NAMES: Readonly<Record<string, string>> = {
  '3': 'First report of insider holdings',
  '4': 'Insider trades',
  '5': 'Yearly insider summary',
  '144': 'Planned insider sales',
  '8-K': 'Major events',
  '10-K': 'Annual report',
  '10-Q': 'Quarterly report',
  '11-K': 'Employee stock plan report',
  'DEF 14A': 'Shareholder meeting notice',
};

const NO_FORM = 'Unspecified';

function secFormLabel(form: string): string {
  const name = SEC_FORM_NAMES[form];
  return name ? `${name} (Form ${form})` : `Form ${form}`;
}

function secFormTable(filings: ExtendedTableSlice, scope: string): DataTableSection {
  return {
    id: 'sec-filing-coverage',
    sourceTable: 'sec_filings',
    title: 'SEC filings by form',
    subtitle: scope,
    columns: [
      { key: 'form', label: 'Form' },
      { key: 'count', label: 'Filings', align: 'right' },
      { key: 'amendments', label: 'Corrections', align: 'right' },
      { key: 'dates', label: 'Filing dates' },
    ],
    rows: topCounts(filings.rows, 'form', NO_FORM).map(({ key, count }) => {
      const rows = filings.rows.filter((r) => str(r.form, NO_FORM) === key);
      const amendments = rows.filter((r) => r.is_amendment === true).length;
      return {
        id: `sec-form-${key}`,
        cells: {
          form: secFormLabel(key),
          count: count.toLocaleString('en-US'),
          amendments: amendments.toLocaleString('en-US'),
          dates: readableSpan(rows.map((r) => formatIsoDate(r.filing_date))),
        },
        sortValues: { count, amendments },
      };
    }),
  };
}

/** The SEC half and the bankruptcy half are separate pages. Merging picks each by key. */
export function transformCorporateDistress(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  filings: ExtendedTableSlice,
  bankruptcy: BankruptcyArchive,
  secFactsTotal: number,
  companyNames: string[] = []
): InsightDashboard {
  const copied = formatUtcShortDate(bankruptcy.date, bankruptcy.date);
  const issuers = new Set(filings.rows.map((r) => str(r.cik)).filter(Boolean)).size;
  const companies =
    companyNames.length === issuers && issuers > 0
      ? companyNames.map(titleCaseOrg).join(' and ')
      : `${issuers} ${issuers === 1 ? 'company' : 'companies'}`;
  const dates = readableSpan(filings.rows.map((r) => formatIsoDate(r.filing_date)));
  const secScope = `Covers ${companies} only, ${dates}. Other public companies are not in this data.`;
  const byForm = topCounts(filings.rows, 'form', NO_FORM);
  const topForm = byForm[0];
  const filingsCount = filings.totalRows.toLocaleString('en-US');
  const commonForm =
    topForm && topForm.count > 1
      ? `. ${topForm.count.toLocaleString('en-US')} of them are ${secFormLabel(topForm.key).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`
      : '';
  const headline = topForm
    ? `Only ${companies} ${issuers === 1 ? 'is' : 'are'} covered so far: ${countOf(filings.totalRows, 'report', 'reports')} filed with the SEC, ${yearSpan(filings.rows.map((r) => formatIsoDate(r.filing_date)))}${commonForm}`
    : `${filingsCount} SEC filings are on record for ${companies}`;
  const open = bankruptcy.withoutClosingDate;
  const openShare = open == null ? null : shareOf(open, bankruptcy.docketsCount);

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    stats: [
      countStat({
        key: 'bankruptcy-dockets',
        label: 'Bankruptcy dockets',
        value: bankruptcy.docketsCount,
        asOfDate: bankruptcy.date,
        plainNote: `Federal bankruptcy cases in a copy of court records made on ${copied}`,
        scopeNote: `${bankruptcy.missing.toLocaleString('en-US')} have no filing date`,
        stafferNote: 'courtlistener_bankruptcy_dockets · rows',
      }),
      ...(open == null || openShare == null
        ? []
        : [
            countStat({
              key: 'bankruptcy-open',
              label: 'Cases without a closing date',
              value: open,
              asOfDate: bankruptcy.date,
              plainNote: `${openShare.toFixed(openShare < 10 ? 1 : 0)}% of cases were still open on ${copied}, or their closing date is missing`,
              stafferNote: 'courtlistener_bankruptcy_dockets · blank date_terminated',
            }),
          ]),
      {
        key: 'bankruptcy-snapshot',
        label: 'Date copied',
        value: copied,
        unitKind: 'date' as const,
        asOfDate: bankruptcy.date,
        plainNote: bankruptcy.laterDate
          ? 'Cases filed after this date are not included. A few carry later dates, which look like mistakes in the court records.'
          : 'Cases filed after this date are not included.',
        stafferNote: 'courtlistener_bankruptcy_dockets · copy date',
      },
      countStat({
        key: 'sec-filings',
        label: 'SEC filings',
        value: filings.totalRows,
        plainNote: secScope,
        stafferNote: 'sec_filings · rows',
        targetSectionId: 'sec-filing-coverage',
      }),
      countStat({
        key: 'sec-facts',
        label: 'SEC financial facts',
        value: secFactsTotal,
        plainNote: 'Single reported numbers, such as total assets on one date',
        scopeNote: `From ${companies} only`,
        stafferNote: 'sec_reported_facts · rows',
      }),
    ],
    // The SEC finding. The bankruptcy page writes its own from the figures above.
    cardHeadline: headline,
    cardSummary: `Bankruptcy cases as of ${copied}, and SEC filings by ${companies}. The two are not linked.`,
    takeaways: [],
    comparisonChart: {
      id: 'distress-sec-forms',
      title: `What ${companies} filed with the SEC`,
      subtitle: secScope,
      sourceTable: 'sec_filings',
      primarySeriesName: 'SEC filings',
      unit: 'count',
      points: makeBars(
        byForm.map((f) => ({
          label: secFormLabel(f.key),
          value: f.count,
          tableFilter: f.key === NO_FORM ? undefined : { tab: 'sec', filter: f.key },
        }))
      ),
    },
    tables: [secFormTable(filings, secScope)],
  };
}

/** Blank values in one column, from the file footer. Null when any part lacks the count. */
export function countBlanks(meta: FileMetaData, column: string): number | null {
  let blanks = 0;
  for (const group of meta.row_groups) {
    const stats = group.columns.find((c) => c.meta_data?.path_in_schema.join('.') === column)
      ?.meta_data?.statistics;
    if (stats?.null_count == null) return null;
    blanks += Number(stats.null_count);
  }
  return blanks;
}

function companyNamesFrom(rows: Record<string, unknown>[]): string[] {
  const names = new Map<string, string>();
  for (const row of rows) {
    if (str(row.kind) !== 'submissions') continue;
    const metadata = JSON.parse(str(row.metadata_json, '{}')) as { name?: string };
    if (metadata.name) names.set(str(row.cik), metadata.name);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

export async function buildCorporateDistressInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const archive = 'courtlistener_bankruptcy_dockets';
  const facts = ctx.count('sec_reported_facts');
  const [filings, issuers, { meta }] = await Promise.all([
    ctx.read('sec_filings', ['form', 'filing_date', 'cik', 'is_amendment'], 10_000),
    ctx.read('sec_issuer_sources', ['cik', 'kind', 'metadata_json'], 10_000),
    openReleaseTable(ctx.manifest, archive),
  ]);
  const { date, missing, laterDate } = docketCoverage(meta);
  ctx.sources.add(archive, 'Case counts, copy date and missing dates for the whole archive');
  return transformCorporateDistress(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    filings,
    {
      docketsCount: Number(meta.num_rows),
      date,
      missing,
      laterDate,
      withoutClosingDate: countBlanks(meta, 'date_terminated'),
    },
    facts.totalRows,
    companyNamesFrom(issuers.rows)
  );
}
