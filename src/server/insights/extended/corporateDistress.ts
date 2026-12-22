import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { openReleaseTable } from '../../core/parquetSlice.ts';
import { docketCoverage } from '../../publishedSummaries.ts';
import {
  makeBars,
  spanOf,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

export const BANKRUPTCY_DATE_CHART_ID = 'bankruptcy-filing-date-coverage';
export const BANKRUPTCY_UNDATED_LABEL = 'No filing date';

export function transformCorporateDistress(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  filings: ExtendedTableSlice,
  bankruptcy: {
    docketsCount: number;
    date: string;
    missing: number;
    laterDate: boolean;
  },
  secFactsTotal: number
): InsightDashboard {
  const dockets = bankruptcy.docketsCount.toLocaleString('en-US');
  const facts = secFactsTotal.toLocaleString('en-US');
  const coverage = spanOf(
    filings.rows.map((r) => formatIsoDate(r.filing_date))
  );
  const issuers = new Set(
    filings.rows.map((r) => str(r.cik)).filter(Boolean)
  ).size;
  const byForm = topCounts(filings.rows, 'form');
  const filingCount = filings.totalRows.toLocaleString('en-US');
  const scope = `${filingCount} filings for ${issuers} SEC registrant identifiers, ${coverage}.`;
  const undated = Math.min(bankruptcy.missing, bankruptcy.docketsCount);
  const dated = bankruptcy.docketsCount - undated;
  const stats = [
    {
      label: 'Bankruptcy dockets',
      value: dockets,
      numericValue: bankruptcy.docketsCount,
      unitKind: 'count' as const,
      plainNote: `CourtListener snapshot of ${bankruptcy.date}. ${bankruptcy.missing.toLocaleString('en-US')} rows lack a filing date.`,
      stafferNote: 'Archive row count',
    },
    {
      label: 'Snapshot date',
      value: bankruptcy.date,
      plainNote: bankruptcy.laterDate
        ? 'The archive includes some filing dates later than this snapshot.'
        : 'CourtListener archive date',
      stafferNote: 'dump_date across all row groups',
    },
    {
      label: 'SEC filings',
      value: filingCount,
      numericValue: filings.totalRows,
      unitKind: 'count' as const,
      plainNote: scope,
      stafferNote: 'sec_filings',
    },
    {
      label: 'SEC financial facts',
      value: facts,
      numericValue: secFactsTotal,
      unitKind: 'count' as const,
      plainNote:
        'Individual reported values in a separate extract. Several can come from one filing.',
      stafferNote: 'sec_reported_facts',
    },
  ];

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    stats,
    cardHeadline: `${dockets} bankruptcy dockets in the ${bankruptcy.date} snapshot`,
    cardSummary: `Check coverage of the ${bankruptcy.date} bankruptcy archive and the separate SEC filing extract. The data does not link registrants to bankruptcy cases.`,
    comparisonChart: {
      id: 'distress-sec-forms',
      title: 'Most frequent forms in the SEC extract',
      subtitle: scope,
      sourceTable: 'sec_filings',
      primarySeriesName: 'SEC filings',
      unit: 'count',
      points: makeBars(
        byForm.map((f) => ({
          label: `Form ${f.key}`,
          value: f.count,
          explorerFilter: { tab: 'sec', filter: f.key },
        }))
      ),
    },
    supportingCharts: [
      {
        id: BANKRUPTCY_DATE_CHART_ID,
        title: 'Bankruptcy dockets with and without a filing date',
        subtitle: `All ${dockets} dockets in the ${bankruptcy.date} snapshot. Searches by filing date miss the undated ones.`,
        sourceTable: 'courtlistener_bankruptcy_dockets',
        primarySeriesName: 'Dockets',
        unit: 'count',
        points: makeBars([
          { label: 'Filing date recorded', value: dated },
          { label: BANKRUPTCY_UNDATED_LABEL, value: undated },
        ]),
      },
    ],
    tables: [
      {
        id: 'sec-filing-coverage',
        sourceTable: 'sec_filings',
        title: 'Filing dates and amendments by SEC form',
        subtitle: `${scope} Amendments are included in the filing count. These filings are independent of the bankruptcy archive.`,
        columns: [
          { key: 'form', label: 'Form' },
          { key: 'count', label: 'Filings', align: 'right' },
          { key: 'amendments', label: 'Amendments', align: 'right' },
          { key: 'dates', label: 'Filing dates' },
        ],
        rows: byForm.map(({ key, count }) => {
          const rows = filings.rows.filter(
            (r) => str(r.form, 'Unspecified') === key
          );
          const amendments = rows.filter(
            (r) => r.is_amendment === true
          ).length;
          return {
            id: key,
            cells: {
              form: key,
              count: String(count),
              amendments: String(amendments),
              dates: spanOf(rows.map((r) => formatIsoDate(r.filing_date))),
            },
            sortValues: { count, amendments },
          };
        }),
      },
    ],
  };
}

export async function buildCorporateDistressInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const archive = 'courtlistener_bankruptcy_dockets';
  const [filings, { meta }] = await Promise.all([
    ctx.read(
      'sec_filings',
      ['form', 'filing_date', 'cik', 'is_amendment'],
      10_000
    ),
    openReleaseTable(ctx.manifest, archive),
  ]);
  const { date, missing, laterDate } = docketCoverage(meta);
  ctx.sources.add(
    archive,
    'Snapshot date and filing date coverage across all Parquet row groups'
  );
  const facts = ctx.count('sec_reported_facts').totalRows;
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
    },
    facts
  );
}
