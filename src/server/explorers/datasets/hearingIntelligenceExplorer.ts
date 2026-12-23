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
  readExplorerSliceRows,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { latestCopyPerHearing } from '../../../utils/hearingCopies.ts';
import { readHearingDate } from '../../../utils/hearingDate.ts';
import { NOT_REPORTED, unnamedRecord } from '../../reportedText.ts';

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

const hearingDay = (r: Record<string, unknown>): string =>
  readHearingDate(r.held_date, r.congress) || readHearingDate(r.date_issued, r.congress);

/** One row per hearing, newest first. */
export function transformHearingTranscriptRows(
  raw: Record<string, unknown>[],
  committeeName: CommitteeNameLookup = () => undefined
): ExplorerRow[] {
  return latestCopyPerHearing(raw)
    .sort((a, b) => hearingDay(b).localeCompare(hearingDay(a)))
    .map((r) => {
      const pid = s(r.package_id);
      const chamber = s(r.chamber) ? normalizeDisplayName(s(r.chamber)) : NOT_REPORTED;
      const committee = describeCommittees(r.committee_system_codes, committeeName);
      const held = readHearingDate(r.held_date, r.congress);
      const issued = readHearingDate(r.date_issued, r.congress);
      const row: ExplorerRow = {
        id: `hear-${pid}`,
        _filterVal: chamber,
        cells: {
          title: normalizeHearingTitle(s(r.title)) || unnamedRecord('hearing', pid),
          committee: committee.text,
          chamber,
          congress: s(r.congress) ? formatOrdinal(s(r.congress)) : NOT_REPORTED,
          date: held || (issued ? `Published ${issued}` : NOT_REPORTED),
          jacket: 'Read transcript',
        },
        cellDestinations: {
          title: { kind: 'archetype', archetype: 'hearing-video', key: pid },
          ...(committee.destination ? { committee: committee.destination } : {}),
        },
        cellHrefs: {
          jacket: {
            url: `https://www.govinfo.gov/app/details/${encodeURIComponent(pid)}`,
            label: 'Open the transcript on GovInfo.gov',
            external: true,
          },
        },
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
      ['package_id', 'congress', 'chamber', 'title', 'held_date', 'date_issued', 'jacket_number', 'committee_system_codes', 'last_modified'],
      2000,
      3000,
      { requireComplete: true }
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
    // Counted in hearings, like the rows; the whole table was read.
    sourceTotalRows: rows.length,
    scannedRows: rows.length,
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
