import type { CivicDestination } from '../../../types/navigation.ts';
import {
  asOptionalNumber,
  asString as s,
  formatOrdinal,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
  normalizeHearingTitle,
} from '../../../utils/displayNormalization.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  buildSearchBlob,
  NOT_REPORTED,
  readExplorerSliceRows,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

/** Returns the committee's name for an official committee code such as "hsag00". */
export type CommitteeNameLookup = (code: string) => string | undefined;

function describeCommittees(codes: unknown, nameOf: CommitteeNameLookup) {
  const known = (Array.isArray(codes) ? codes : [])
    .map((code) => ({ code: s(code), name: nameOf(s(code)) }))
    .filter((c): c is { code: string; name: string } => Boolean(c.code && c.name));
  const names = [...new Set(known.map((c) => c.name))];
  const destination: CivicDestination | undefined =
    names.length === 1
      ? { kind: 'archetype', archetype: 'congressional-committee', key: known[0].code }
      : undefined;
  return { text: names.join('; ') || NOT_REPORTED, destination };
}

export function transformHearingTranscriptRows(
  raw: Record<string, unknown>[],
  committeeName: CommitteeNameLookup = () => undefined
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.title))
    .sort((a, b) =>
      s(b.held_date || b.date_issued).localeCompare(s(a.held_date || a.date_issued))
    )
    .map((r, i) => {
      const pid = s(r.package_id);
      const chamber = s(r.chamber) ? normalizeDisplayName(s(r.chamber)) : NOT_REPORTED;
      const committee = describeCommittees(r.committee_system_codes, committeeName);
      const held = s(r.held_date).slice(0, 10);
      const issued = s(r.date_issued).slice(0, 10);
      const row: ExplorerRow = {
        id: `hear-${pid || i}`,
        _filterVal: chamber,
        cells: {
          title: normalizeHearingTitle(s(r.title)),
          committee: committee.text,
          chamber,
          congress: s(r.congress) ? formatOrdinal(s(r.congress)) : NOT_REPORTED,
          date: held || (issued ? `Published ${issued}` : NOT_REPORTED),
          jacket: pid ? 'Read transcript' : NOT_REPORTED,
        },
        cellDestinations: {
          ...(pid
            ? { title: { kind: 'archetype' as const, archetype: 'hearing-video' as const, key: pid } }
            : {}),
          ...(committee.destination ? { committee: committee.destination } : {}),
        },
        cellHrefs: pid
          ? {
              jacket: {
                url: `https://www.govinfo.gov/app/details/${encodeURIComponent(pid)}`,
                label: 'Open the transcript on GovInfo.gov',
                external: true,
              },
            }
          : undefined,
        sortValues: reportedSortValues({ date: held || issued, congress: asOptionalNumber(r.congress) }),
      };
      // The jacket number and package ID are searchable but are not shown.
      const ids = `${s(r.jacket_number)} ${pid}`.toLowerCase();
      return { ...row, _searchBlob: `${buildSearchBlob(row)} ${ids}` };
    });
}

export async function loadHearingIntelligenceExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const [raw, multi] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'hearing_transcripts',
      ['package_id', 'congress', 'chamber', 'title', 'held_date', 'date_issued', 'jacket_number', 'committee_system_codes'],
      2000,
      3000
    ),
    getMultiCatalogData(),
  ]);
  const rows = transformHearingTranscriptRows(raw, (code) => multi.committees.lookup(code)?.name);
  return {
    title: 'Explore congressional hearing transcripts',
    subtitle: 'Published transcripts of House, Senate, and joint committee hearings, newest first.',
    searchPlaceholder: 'Search hearing title, topic, or committee…',
    sourceTable: 'hearing_transcripts',
    activeTab: 'default',
    filterLabel: 'Chamber',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('hearing_transcripts'),
    scannedRows: raw.length,
    columns: [
      { key: 'title', label: 'Hearing title' },
      { key: 'committee', label: 'Committee' },
      { key: 'chamber', label: 'Chamber' },
      { key: 'congress', label: 'Congress', mono: true },
      { key: 'date', label: 'Held date', mono: true },
      { key: 'jacket', label: 'Transcript', sortable: false },
    ],
    rows,
  };
}
