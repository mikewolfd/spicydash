import type { CivicDestination } from '../../../types/navigation.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import { warnEmpty } from '../../logger.ts';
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

function formatFccLabelCase(raw: string): string {
  const cleaned = raw
    .replace(/\s+&\s+/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.replace(/\b(And|Of|The|For|In|On|To|At|By)\b/g, (word, _g, offset: number) =>
    offset === 0 ? word : word.toLowerCase()
  );
}

export function transformFccFilingExplorerRows(
  raw: Record<string, unknown>[],
  lookup?: Pick<ExplorerEntityLookup, 'resolveFilerOrg'>
): ExplorerRow[] {
  return raw
    .sort((a, b) => s(b.date_received).localeCompare(s(a.date_received)))
    .map((r, i) => {
      const procs = Array.isArray(r.proceedings) ? (r.proceedings as Record<string, unknown>[]) : [];
      const filers = Array.isArray(r.filers) ? (r.filers as Record<string, unknown>[]) : [];
      const bureaus = Array.isArray(r.bureaus) ? (r.bureaus as Record<string, unknown>[]) : [];
      const p0 = procs[0] ?? {};
      const f0 = filers[0] ?? {};
      const b0 = bureaus[0] ?? {};
      const subId = s(r.id_submission);
      const procNum = s(p0.name || p0.id_proceeding);
      const procDesc = s(p0.description_display || p0.description);
      const bureau = formatFccLabelCase(s(b0.name || p0.bureau_name, 'FCC')) || 'FCC';
      const filer = formatFccLabelCase(normalizeDisplayName(s(f0.name, 'Public filer'))) || 'Public filer';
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
      ['id_submission', 'bureaus', 'date_received', 'submission_type', 'proceedings', 'filers'],
      2000,
      3000
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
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
