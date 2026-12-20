import { asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
  normalizeHearingTitle,
} from '../../../utils/displayNormalization.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

export function transformHearingTranscriptRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.title))
    .sort((a, b) =>
      s(b.held_date || b.date_issued).localeCompare(s(a.held_date || a.date_issued))
    )
    .map((r, i) => {
      const pid = s(r.package_id);
      const chamber = normalizeDisplayName(s(r.chamber, 'Congress'));
      const date = s(r.held_date || r.date_issued).slice(0, 10);
      return {
        id: `hear-${pid || i}`,
        _filterVal: chamber,
        cells: {
          title: normalizeHearingTitle(s(r.title)),
          chamber,
          congress: s(r.congress) ? `${s(r.congress)}th` : '—',
          date: date || '—',
          jacket: s(r.jacket_number) || pid || '—',
        },
        cellDestinations: pid
          ? { title: { kind: 'archetype', archetype: 'hearing-video', key: pid } }
          : undefined,
        cellHrefs: pid
          ? {
              jacket: {
                url: `https://www.govinfo.gov/app/details/${encodeURIComponent(pid)}`,
                label: `Open ${pid} on GovInfo.gov`,
                external: true,
              },
            }
          : undefined,
        sortValues: { date },
      };
    });
}

export async function loadHearingIntelligenceExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'hearing_transcripts',
    ['package_id', 'congress', 'chamber', 'title', 'held_date', 'date_issued', 'jacket_number', 'detail_source_url'],
    2000,
    3000
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformHearingTranscriptRows(raw);
  return {
    title: 'Explore Congressional Hearing Transcripts',
    subtitle: 'Searchable House, Senate, and Joint committee hearing transcripts with GovInfo links.',
    searchPlaceholder: 'Search hearing title, topic, committee, or package ID...',
    sourceTable: 'hearing_transcripts',
    activeTab: 'default',
    filterLabel: 'Chamber',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('hearing_transcripts'),
    scannedRows: raw.length,
    columns: [
      { key: 'title', label: 'Hearing Title' },
      { key: 'chamber', label: 'Chamber' },
      { key: 'congress', label: 'Congress', mono: true },
      { key: 'date', label: 'Held Date', mono: true },
      { key: 'jacket', label: 'GovInfo / Jacket', mono: true },
    ],
    rows,
  };
}
