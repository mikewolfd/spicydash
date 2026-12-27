import { countOf } from '../../../utils/joinNames.ts';
import type { FileMetaData } from 'hyparquet';
import type { InsightDashboard } from '../../../types/entities.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import {
  asString as str,
  formatIsoDate,
  formatUtcShortDate,
} from '../../../utils/civicPrimitives.ts';
import { titleCaseOrg } from '../core/coreTypes.ts';
import { openReleaseTable } from '../../core/parquetSlice.ts';
import { INSIDER_TRADES, readNewestYearOfTrades, type YearOfTrades } from '../../insiderTrades.ts';
import { docketCoverage } from '../../publishedSummaries.ts';
import { countStat, shareOf } from '../insightStats.ts';
import {
  makeBars,
  readableSpan,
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
  '20-F': 'Annual report of a foreign company',
  '40-F': 'Annual report of a Canadian company',
  '6-K': 'Major events of a foreign company',
  '11-K': 'Employee stock plan report',
  'DEF 14A': 'Shareholder meeting notice',
};

const NO_FORM = 'Unspecified';
/** With this many companies or fewer, the page names each one, because the data is a sample. */
const FEW_COMPANIES = 5;
/** Far more than the source holds. Reading all of it is what makes the counts true. */
const MOST_FILINGS = 3_000_000;
const MOST_ISSUER_FILES = 200_000;

function secFormLabel(form: string): string {
  const name = SEC_FORM_NAMES[form];
  return name ? `${name} (Form ${form})` : `Form ${form}`;
}

interface FormCount {
  form: string;
  reports: number;
  /** Later versions that correct a report. The SEC gives them a form of their own: "10-K/A" corrects a "10-K". */
  corrections: number;
  dates: string[];
}

/** Every form with its corrections, the most common first. */
function countForms(rows: Record<string, unknown>[]): FormCount[] {
  const byForm = new Map<string, FormCount>();
  for (const row of rows) {
    const filed = str(row.form, NO_FORM);
    const form = filed.replace(/\/A$/, '');
    const known = byForm.get(form) ?? { form, reports: 0, corrections: 0, dates: [] };
    byForm.set(form, known);
    if (filed === form) known.reports += 1;
    else known.corrections += 1;
    known.dates.push(formatIsoDate(row.filing_date));
  }
  return [...byForm.values()].sort((a, b) => b.reports - a.reports || a.form.localeCompare(b.form));
}

function secFormTable(forms: FormCount[], scope: string): DataTableSection {
  return {
    id: 'sec-filing-coverage',
    sourceTable: 'sec_filings',
    title: 'SEC filings by form',
    subtitle: scope,
    columns: [
      { key: 'form', label: 'Form' },
      { key: 'count', label: 'Reports', align: 'right' },
      { key: 'amendments', label: 'Corrections filed later', align: 'right' },
      { key: 'dates', label: 'Filing dates' },
    ],
    rows: forms.map(({ form, reports, corrections, dates }) => ({
      id: `sec-form-${form}`,
      cells: {
        form: secFormLabel(form),
        count: reports.toLocaleString('en-US'),
        amendments: corrections.toLocaleString('en-US'),
        dates: readableSpan(dates),
      },
      sortValues: { count: reports, amendments: corrections },
    })),
  };
}

/** How many reports have a purchase or a sale. One report can have both, and dozens of trades. */
function insiderStats({ rows, from, to }: YearOfTrades): KeyStat[] {
  const reportsWith = (code: string) => new Set(rows.filter((r) => r.trade_code === code).map((r) => str(r.accession))).size;
  const period = `Filed ${formatUtcShortDate(from)} to ${formatUtcShortDate(to)}`;
  const kinds = [
    { key: 'insider-purchases', label: 'Reports of insiders buying', code: 'P', verb: 'bought' },
    { key: 'insider-sales', label: 'Reports of insiders selling', code: 'S', verb: 'sold' },
  ];
  return kinds.map(({ key, label, code, verb }) =>
    countStat({
      key,
      label,
      value: reportsWith(code),
      asOfDate: to,
      plainNote: `Reports in which a director, an officer or a 10% owner ${verb} shares of their own company`,
      scopeNote: period,
      stafferNote: `${INSIDER_TRADES.table} · distinct accession, code ${code}, without restated rows`,
    })
  );
}

/** The SEC half and the bankruptcy half are separate pages. Merging picks each by key. */
export function transformCorporateDistress(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  filings: ExtendedTableSlice,
  bankruptcy: BankruptcyArchive,
  secFactsTotal: number,
  companyNames: string[] = [],
  insiders?: YearOfTrades
): InsightDashboard {
  const copied = formatUtcShortDate(bankruptcy.date, bankruptcy.date);
  const issuers = new Set(filings.rows.map((r) => str(r.cik)).filter(Boolean)).size;
  const isSample = issuers <= FEW_COMPANIES;
  const companies =
    isSample && companyNames.length === issuers && issuers > 0
      ? companyNames.map(titleCaseOrg).join(' and ')
      : countOf(issuers, 'company', 'companies');
  const dates = readableSpan(filings.rows.map((r) => formatIsoDate(r.filing_date)));
  const secScope = isSample
    ? `Covers ${companies} only, ${dates}. Other public companies are not in this data.`
    : `Covers ${companies} that file annual or quarterly reports, ${dates}. Most other forms are not in this data.`;
  const byForm = countForms(filings.rows);
  const topForm = byForm[0];
  const filingsCount = filings.totalRows.toLocaleString('en-US');
  const commonForm =
    topForm && topForm.reports > 1
      ? `. ${topForm.reports.toLocaleString('en-US')} of them are ${secFormLabel(topForm.form).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`
      : '';
  const years = yearSpan(filings.rows.map((r) => formatIsoDate(r.filing_date)));
  const headline = !topForm
    ? `${filingsCount} SEC filings are on record for ${companies}`
    : isSample
    ? `Only ${companies} ${issuers === 1 ? 'is' : 'are'} covered so far: ${countOf(filings.totalRows, 'report', 'reports')} filed with the SEC, ${years}${commonForm}`
    : `${companies} filed ${countOf(filings.totalRows, 'report', 'reports')} with the SEC, ${years}${commonForm}`;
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
        scopeNote: isSample ? `From ${companies} only` : 'Revenue, net income, assets and earnings per share',
        stafferNote: 'sec_reported_facts · rows',
      }),
      ...(insiders ? insiderStats(insiders) : []),
    ],
    // The SEC finding. The bankruptcy page writes its own from the figures above.
    cardHeadline: headline,
    cardSummary: `Bankruptcy cases as of ${copied}, and SEC filings by ${companies}. The two are not linked.`,
    takeaways: [],
    comparisonChart: {
      id: 'distress-sec-forms',
      title: `What ${companies} filed with the SEC`,
      subtitle: `${secScope} Corrections filed later are not in the bars.`,
      sourceTable: 'sec_filings',
      primarySeriesName: 'SEC filings',
      unit: 'count',
      points: makeBars(
        byForm.map((f) => ({
          label: secFormLabel(f.form),
          value: f.reports,
          tableFilter: f.form === NO_FORM ? undefined : { tab: 'sec', filter: f.form },
        }))
      ),
    },
    tables: [secFormTable(byForm, secScope)],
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

/** The names that companies give the SEC, by SEC number. */
export function secCompanyNames(rows: Record<string, unknown>[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const row of rows) {
    if (str(row.kind) !== 'submissions') continue;
    const metadata = JSON.parse(str(row.metadata_json, '{}')) as { name?: string };
    if (metadata.name) names.set(str(row.cik), metadata.name);
  }
  return names;
}

export async function buildCorporateDistressInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const archive = 'courtlistener_bankruptcy_dockets';
  const facts = ctx.count('sec_reported_facts');
  const [filings, issuers, { meta }, insiders] = await Promise.all([
    ctx.read('sec_filings', ['form', 'filing_date', 'cik'], MOST_FILINGS),
    ctx.read('sec_issuer_sources', ['cik', 'kind', 'metadata_json'], MOST_ISSUER_FILES),
    openReleaseTable(ctx.manifest, archive),
    readNewestYearOfTrades(ctx.manifest, ['accession', 'filing_date', 'trade_code', 'is_restated']),
  ]);
  const { date, missing, laterDate } = docketCoverage(meta);
  ctx.sources.add(archive, 'Case counts, copy date and missing dates for the whole archive');
  ctx.sources.add(INSIDER_TRADES.table, 'Stock trades that company insiders reported in the newest 12 months');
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
    [...secCompanyNames(issuers.rows).values()].sort((a, b) => a.localeCompare(b)),
    insiders
  );
}
