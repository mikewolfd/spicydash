import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import { formatFecMatterLabel, summarizeFecMatters } from '../../fecMatters.ts';
import {
  makeBars,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { partOf, takeawayList } from '../findings.ts';

export function transformFecFaraEnforcement(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  matters: ExtendedTableSlice,
  convictions: ExtendedTableSlice
): InsightDashboard {
  const filings = new Set(
    convictions.rows.map((r) => str(r.filing_uuid)).filter(Boolean)
  ).size;
  const summary = summarizeFecMatters(matters.rows);
  const countLabel = summary.matters.length.toLocaleString('en-US');
  const usd = (amount: number) =>
    amount.toLocaleString('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  const total = summary.determinations.length
    ? usd(summary.total)
    : 'Unavailable';
  const byType = topCounts(summary.matters, 'type');
  const topType = byType[0];
  const topFine = summary.determinations[0];
  const rows: DataTableRow[] = summary.determinations.map((fine) => ({
    id: fine.number,
    cells: {
      matter: fine.number,
      title: fine.title || 'Not listed',
      year: fine.year || 'Not stated',
      determination: usd(fine.amount),
    },
    sortValues: { determination: fine.amount },
    cellHrefs: /^https:\/\/www\.fec\.gov\/data\/legal\/administrative-fine\/\d+\/?$/.test(
      fine.url
    )
      ? {
          matter: {
            url: fine.url,
            label: `Read administrative fine ${fine.number} at the FEC`,
          },
        }
      : undefined,
  }));

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${countLabel} distinct FEC legal matters`,
    cardSummary: `${countLabel} Federal Election Commission matters include ${rows.length} administrative fine determinations totaling ${total}. Lobbying filings report convictions separately.`,
    takeaways: takeawayList(
      topType &&
        `${formatFecMatterLabel(topType.key)} is the most common FEC matter type: ${partOf(topType.count, summary.matters.length, 'matters')}.`,
      topFine &&
        `The largest administrative fine in our data is ${usd(topFine.amount)}, in matter ${topFine.number}.`
    ),
    stats: [
      {
        label: 'FEC legal matters',
        value: countLabel,
        numericValue: summary.matters.length,
        unitKind: 'count',
        plainNote: `Counted once per matter across ${matters.totalRows.toLocaleString('en-US')} source rows`,
        stafferNote: 'Distinct matter_id',
      },
      {
        label: 'Final determinations',
        value: total,
        numericValue: summary.determinations.length ? summary.total : undefined,
        unitKind: 'usd',
        plainNote: `${rows.length} administrative fines with a reported amount. Payment amounts are separate.`,
        stafferNote: 'Sum of final_determination_amount once per matter',
      },
      {
        label: 'Lobbying filings',
        value: filings.toLocaleString('en-US'),
        numericValue: filings,
        unitKind: 'count',
        plainNote: 'Distinct filings with a conviction disclosure',
        stafferNote: 'Distinct filing_uuid',
      },
      {
        label: 'Conviction disclosures',
        value: convictions.totalRows.toLocaleString('en-US'),
        numericValue: convictions.totalRows,
        unitKind: 'count',
        plainNote:
          'A filing can list several entries. A person can appear more than once.',
        stafferNote: 'Total rows in lobbying_conviction_disclosures',
      },
    ],
    comparisonChart: {
      id: 'fec-enforcement-by-type',
      title: 'FEC legal matters by type',
      subtitle:
        'Counts cover the matters in our data. The FEC may have additional cases.',
      sourceTable: 'fec_legal_matters',
      primarySeriesName: 'Matters',
      unit: 'count',
      points: makeBars(
        byType.map((t) => {
          const label = formatFecMatterLabel(t.key);
          return {
            label,
            value: t.count,
            explorerFilter: { tab: 'fec', filter: label },
          };
        })
      ),
    },
    tables: [
      {
        id: 'fec-legal-matters-table',
        title: 'Administrative fines by matter',
        subtitle:
          'Final amounts determined by the FEC. Open a matter number for details, including payment status when available.',
        scopeNote: summary.missingOrConflicting
          ? `${summary.missingOrConflicting} fines excluded because amounts are missing or disagree.`
          : undefined,
        sourceTable: 'fec_legal_matters',
        columns: [
          { key: 'matter', label: 'Matter' },
          { key: 'title', label: 'Case title' },
          { key: 'year', label: 'Report year', mono: true },
          {
            key: 'determination',
            label: 'Final determination',
            align: 'right',
            mono: true,
          },
        ],
        rows,
      },
    ],
  };
}

export async function buildFecFaraEnforcementInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [matters, convictions] = await Promise.all([
    ctx.read(
      'fec_legal_matters',
      [
        'matter_id',
        'native_matter_id',
        'matter_type',
        'title',
        'report_year',
        'final_determination_amount',
        'source_url',
      ],
      5_000
    ),
    ctx.read('lobbying_conviction_disclosures', ['filing_uuid'], 10_000),
  ]);
  return transformFecFaraEnforcement(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    matters,
    convictions
  );
}
