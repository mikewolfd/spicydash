import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { formatRowCount } from '../../../utils/formatters.ts';
import {
  formatDateOrFallback,
  makeBars,
  spanOf,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { partOf, takeawayList } from '../findings.ts';

export function transformLoperBrightRisk(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  cfrRefs: ExtendedTableSlice,
  cfrSectionsTotal: number,
  dockets: ExtendedTableSlice
): InsightDashboard {
  const byCfrTitle = topCounts(cfrRefs.rows, 'title', '').slice(0, 7);
  const dates = spanOf(
    cfrRefs.rows.map((r) => formatIsoDate(r.publication_date))
  );
  const reviewDockets = dockets.rows.filter((r) =>
    /\b(?:APA|administrative procedures? act|review (?:or appeal )?of agency)\b/i.test(
      str(r.nature_of_suit)
    )
  );
  const tableSource = [...reviewDockets]
    .sort((a, b) =>
      formatIsoDate(b.date_filed).localeCompare(formatIsoDate(a.date_filed))
    )
    .slice(0, 12);

  const rows: DataTableRow[] = tableSource.map((r, idx) => ({
    id: `loper-${idx}`,
    cells: {
      caseName: str(r.case_name, 'Federal court case'),
      court: str(r.court, 'Federal court'),
      docket: str(r.docket_number, 'N/A'),
      filed: formatDateOrFallback(r.date_filed),
      suit: str(r.nature_of_suit),
    },
  }));

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${formatRowCount(cfrSectionsTotal)} CFR sections and ${formatRowCount(cfrRefs.totalRows)} Federal Register citations`,
    cardSummary: `Federal Register documents cited the Code of Federal Regulations ${cfrRefs.totalRows.toLocaleString('en-US')} times from ${dates}. The court records below form a separate collection.`,
    takeaways: takeawayList(
      byCfrTitle[0] &&
        `CFR Title ${byCfrTitle[0].key} is cited most often: ${partOf(byCfrTitle[0].count, cfrRefs.totalRows, 'references')}.`,
      reviewDockets.length > 0 &&
        `${partOf(reviewDockets.length, dockets.totalRows, 'selected court dockets')} are classified as review of agency action.`
    ),
    stats: [
      {
        label: 'CFR section records',
        value: cfrSectionsTotal.toLocaleString('en-US'),
        plainNote:
          'Section entries in the published Code of Federal Regulations editions',
        stafferNote: 'Total rows in cfr_sections',
      },
      {
        label: 'Federal Register citations',
        value: cfrRefs.totalRows.toLocaleString('en-US'),
        plainNote: 'References to CFR titles',
        stafferNote: 'Total rows in federal_register_cfr_references',
      },
      {
        label: 'Court dockets',
        value: dockets.totalRows.toLocaleString('en-US'),
        plainNote: 'Selected federal cases in catalog',
        scopeNote: 'Subset indexed in court_dockets',
        stafferNote: 'Total rows in court_dockets',
      },
      {
        label: 'Most cited title',
        value: byCfrTitle.length ? `Title ${byCfrTitle[0].key}` : 'Unavailable',
        plainNote: `${(byCfrTitle[0]?.count ?? 0).toLocaleString('en-US')} references`,
        stafferNote: 'Top CFR title across federal_register_cfr_references',
      },
    ],
    comparisonChart: {
      id: 'loper-cfr-titles',
      title: 'Most frequently cited Code of Federal Regulations titles',
      subtitle: `The seven most cited titles across ${cfrRefs.totalRows.toLocaleString('en-US')} references, ${dates}. One document can cite several titles or parts.`,
      sourceTable: 'federal_register_cfr_references',
      primarySeriesName: 'FR citations',
      unit: 'count',
      points: makeBars(
        byCfrTitle.map((t) => ({
          label: `CFR Title ${t.key}`,
          value: t.count,
          valueLabel: `${t.count.toLocaleString('en-US')} citations`,
        }))
      ),
    },
    tables: [
      {
        id: 'loper-admin-dockets',
        title: 'Recent dockets classified as administrative review',
        subtitle: `The court’s nature-of-suit field mentions administrative procedure or agency review. Sorted by filing date within ${dockets.totalRows.toLocaleString('en-US')} selected dockets.`,
        scopeNote:
          'The docket classification alone does not identify a challenged regulation or the outcome.',
        sourceTable: 'court_dockets',
        columns: [
          { key: 'caseName', label: 'Case name' },
          { key: 'court', label: 'Court', mono: true },
          { key: 'docket', label: 'Docket number', mono: true },
          { key: 'filed', label: 'Date filed', mono: true },
          { key: 'suit', label: 'Nature of suit' },
        ],
        rows,
      },
    ],
  };
}

export async function buildLoperBrightRiskInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [cfrRefs, cfrSections, dockets] = await Promise.all([
    ctx.read(
      'federal_register_cfr_references',
      ['title', 'publication_date'],
      400_000
    ),
    ctx.count('cfr_sections'),
    ctx.read(
      'court_dockets',
      ['case_name', 'court', 'docket_number', 'date_filed', 'nature_of_suit'],
      30_000
    ),
  ]);
  return transformLoperBrightRisk(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    cfrRefs,
    cfrSections.totalRows,
    dockets
  );
}
