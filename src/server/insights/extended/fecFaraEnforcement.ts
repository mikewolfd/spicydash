import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import { titleCaseOrg } from '../core/coreTypes.ts';
import { optionalSortValue } from '../../dashboardSources.ts';
import { countStat } from '../insightStats.ts';
import { formatFecMatterLabel, summarizeFecMatters } from '../../fecMatters.ts';
import {
  makeBars,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

/**
 * The table holds a few recent cases, so no total of its fines is shown: 16 fines of $94,311 stood on
 * the page as if they were all. The FEC counts 4,593 closed fine cases and $11.0 million for 2001 to
 * 2025: https://www.fec.gov/documents/3471/enforcementstats1977to2025.pdf
 */
const SAMPLE_NOTE = 'Only a small part of all FEC cases. The FEC closed more than 4,500 fine cases from 2001 to 2025.';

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
    cardHeadline: `This data holds ${countLabel} FEC legal matters, a small part of the FEC’s cases`,
    cardSummary: `The data holds ${countLabel} Federal Election Commission cases. ${SAMPLE_NOTE}`,
    stats: [
      countStat({
        key: 'fec-matters',
        label: 'FEC legal matters in this data',
        value: summary.matters.length,
        plainNote: SAMPLE_NOTE,
        stafferNote: 'fec_legal_matters · distinct matters',
      }),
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
        `Shows which cases this data holds, not how common each type is. ${SAMPLE_NOTE}`,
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
        title: 'FEC fines in this data, largest first',
        subtitle:
          `Final amounts determined by the FEC. ${SAMPLE_NOTE} Open a matter number for details, including payment status when available.`,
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
