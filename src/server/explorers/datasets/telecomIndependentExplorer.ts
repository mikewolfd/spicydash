import type { CivicDestination } from '../../../types/navigation.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import {
  FCC_FILINGS_BASE_COLUMNS,
  formatFccFilingBureau,
  formatFccLabelCase,
  parseFccFilingRow,
} from '../../core/fccFilings.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import {
  getExplorerEntityLookup,
  type ExplorerEntityLookup,
} from '../explorerEntityLinking.ts';

export function transformFccFilingExplorerRows(
  raw: Record<string, unknown>[],
  lookup?: Pick<ExplorerEntityLookup, 'resolveFilerOrg'>
): ExplorerRow[] {
  return raw
    .sort((a, b) => s(b.date_received).localeCompare(s(a.date_received)))
    .map((r, i) => {
      const filing = parseFccFilingRow(r);
      const subId = filing.submissionId;
      const procNum = filing.firstProceedingName || filing.firstProceedingId;
      const procDesc = filing.firstProceedingDescription;
      const bureau = formatFccFilingBureau(filing);
      const filer = formatFccLabelCase(normalizeDisplayName(filing.firstFilerName)) || 'Public filer';
      const cellDestinations: Record<string, CivicDestination> = {};
      if (lookup) {
        const filerDest = lookup.resolveFilerOrg(filer);
        if (filerDest) cellDestinations.filer = filerDest;
      }
      return {
        id: `fcc-f-${subId || i}`,
        _filterVal: bureau,
        cells: {
          proceeding: procDesc || (procNum ? `Proceeding ${procNum}` : 'FCC filing'),
          docket: procNum || '—',
          filer,
          bureau,
          received: s(r.date_received).slice(0, 10) || '—',
        },
        ...(Object.keys(cellDestinations).length > 0 ? { cellDestinations } : {}),
        cellHrefs: subId
          ? {
              docket: {
                url: `https://www.fcc.gov/ecfs/document/${encodeURIComponent(subId)}/1`,
                label: 'Open FCC ECFS filing',
                external: true,
              },
            }
          : undefined,
        sortValues: { received: s(r.date_received) },
      };
    });
}

export async function loadTelecomIndependentExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const [raw, multi] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'fcc_filings',
      [...FCC_FILINGS_BASE_COLUMNS],
      2000,
      3000
    ),
    getMultiCatalogData(),
  ]);
  const rows = transformFccFilingExplorerRows(raw, getExplorerEntityLookup(multi));
  return {
    title: 'Explore FCC ECFS proceedings and filings',
    subtitle: 'Public comments, orders, and ex parte submissions filed at the Federal Communications Commission.',
    searchPlaceholder: 'Search proceeding topic, docket number, filer, or bureau…',
    sourceTable: 'fcc_filings',
    activeTab: 'default',
    filterLabel: 'FCC bureau',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('fcc_filings'),
    scannedRows: raw.length,
    columns: [
      { key: 'proceeding', label: 'Proceeding subject' },
      { key: 'docket', label: 'Docket', mono: true },
      { key: 'filer', label: 'Filer' },
      { key: 'bureau', label: 'Bureau' },
      { key: 'received', label: 'Received', mono: true },
    ],
    rows,
  };
}
