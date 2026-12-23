import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import { titleCaseOrg } from '../core/coreTypes.ts';
import { optionalSortValue } from '../../dashboardSources.ts';
import { countStat, usdStat } from '../insightStats.ts';
import { formatFecMatterLabel, summarizeFecMatters } from '../../fecMatters.ts';
import {
  makeBars,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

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
    : 'Couldn’t load';
  const rows: DataTableRow[] = summary.determinations.map((fine) => ({
    id: fine.number,
    cells: {
      matter: fine.number,
      title: fine.title ? titleCaseOrg(fine.title) : 'Not reported',
      year: fine.year || 'Not stated',
      determination: usd(fine.amount),
    },
    sortValues: { determination: fine.amount, ...optionalSortValue('year', fine.year) },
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
    cardHeadline: summary.determinations.length
      ? `The FEC set ${total} in fines across ${rows.length} cases in this data`
      : `${countLabel} FEC legal matters are on record`,
    cardSummary: `The data holds ${countLabel} Federal Election Commission cases, including ${rows.length} fines that total ${total}. The FEC may have more cases.`,
    stats: [
      countStat({
        key: 'fec-matters',
        label: 'FEC legal matters',
        value: summary.matters.length,
        plainNote: 'Enforcement cases, fines and other matters. Each is counted once.',
        stafferNote: 'fec_legal_matters · distinct matters',
      }),
      ...(summary.determinations.length > 0
        ? [
            {
              ...usdStat({
                key: 'fec-fines',
                label: 'Administrative fines set by the FEC',
                value: summary.total,
                plainNote: `Total of ${rows.length} fines. What was actually paid can differ.`,
                stafferNote: 'fec_legal_matters · final amounts, once per matter',
              }),
              value: total,
            },
          ]
        : []),
      countStat({
        key: 'conviction-filings',
        label: 'Lobbying filings',
        value: filings,
        plainNote: 'Lobbying reports that disclose a conviction',
        stafferNote: 'lobbying_conviction_disclosures · distinct filings',
      }),
      countStat({
        key: 'convictions',
        label: 'Conviction disclosures',
        value: convictions.totalRows,
        plainNote: 'A report can list several entries. A person can appear more than once.',
        stafferNote: 'lobbying_conviction_disclosures · rows',
      }),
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
        topCounts(summary.matters.map((m) => ({ type: formatFecMatterLabel(m.type) })), 'type').map((t) => ({
          label: t.key,
          value: t.count,
          tableFilter: { tab: 'fec', filter: t.key },
        }))
      ),
    },
    tables: [
      {
        id: 'fec-legal-matters-table',
        title: 'Fines set by the FEC, largest first',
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
