import type { CivicDestination } from '../types/navigation.ts';
import type { DataTableRow, DataTableSection } from '../types/visualizations.ts';
import { asNumber, asString, formatIsoDate, truncateText } from '../utils/civicPrimitives.ts';
import type { AgencyLookupCandidate } from '../utils/federalAgencyMatching.ts';
import { findAgencyRecord } from '../utils/federalAgencyMatching.ts';
import { loadSiteFile } from '../utils/siteData.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { scanReleaseTable } from './core/parquetSlice.ts';
import { sourceTables } from './dashboardSources.ts';
import { countStat, rankedBars, type KeyedStat } from './insights/insightStats.ts';
import type { CatalogManifestCache } from './manifestService.ts';
import { readTextList } from './topicRules.ts';

type SourceRow = Record<string, unknown>;

export const OPEN_COMMENTS_TABLE_ID = 'open-comment-periods';
const ROWS_LISTED = 12;
/** The page opens with a few rows and shows more on request. */
const AGENCY_ROWS_LISTED = 200;
const BARS = 6;
/** Agencies set comment windows in weeks or months, so a later end is a typing mistake. */
const LONGEST_WAIT_DAYS = 366;
const DAY_MS = 86_400_000;

const addDays = (day: string, days: number): string =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

export interface OpenDocket {
  id: string;
  title: string;
  agencyCode: string;
  /** Rule numbers of the documents open for comment. */
  rins: string[];
  opened: string;
  closes: string;
  /** Comments counted from the day the period opened. */
  comments: number;
}

/** Collects dockets that take comments today from a table too large to hold as rows. */
export function createOpenDocketCollector(today: string) {
  const dockets = new Map<string, OpenDocket>();
  const latestClose = addDays(today, LONGEST_WAIT_DAYS);
  return {
    dockets,
    addPeriods(rows: SourceRow[]): void {
      for (const row of rows) {
        const closes = formatIsoDate(row.close_date);
        const opened = formatIsoDate(row.open_date);
        if (!opened || opened > today || closes < today || closes > latestClose) continue;
        for (const id of new Set(readTextList(row.docket_ids).map((d) => d.toUpperCase()))) {
          const known = dockets.get(id);
          // A docket can hold several documents. Any of them takes comments until the last closes.
          dockets.set(id, {
            id,
            title: '',
            agencyCode: '',
            comments: 0,
            rins: [...new Set([...(known?.rins ?? []), ...readTextList(row.rins).map((rin) => rin.toUpperCase())])],
            opened: known && known.opened < opened ? known.opened : opened,
            closes: known && known.closes > closes ? known.closes : closes,
          });
        }
      }
    },
    addTitles(rows: SourceRow[]): void {
      for (const row of rows) {
        const docket = dockets.get(asString(row.docket_id).toUpperCase());
        if (!docket) continue;
        docket.title = asString(row.title).trim();
        docket.agencyCode = asString(row.agency_code).trim();
      }
    },
    addComments(rows: SourceRow[]): void {
      for (const row of rows) {
        const docket = dockets.get(asString(row.docket_id).toUpperCase());
        const day = formatIsoDate(row.day);
        if (docket && day >= docket.opened && day <= today) docket.comments += asNumber(row.comment_count);
      }
    },
  };
}

async function readOpenDockets(manifest: CatalogManifestCache, today: string): Promise<OpenDocket[]> {
  const collector = createOpenDocketCollector(today);
  await scanReleaseTable(manifest, 'comment_periods', ['docket_ids', 'rins', 'open_date', 'close_date'], collector.addPeriods);
  await Promise.all([
    scanReleaseTable(manifest, 'dockets', ['docket_id', 'title', 'agency_code'], collector.addTitles),
    scanReleaseTable(manifest, 'docket_daily_comment_volume', ['docket_id', 'day', 'comment_count'], collector.addComments),
  ]);
  return [...collector.dockets.values()].filter((docket) => docket.title);
}

const OPEN_DOCKETS_CACHE = new TtlCache<OpenDocket[]>({ ttlMs: 60 * 60 * 1000, maxEntries: 1 });

/** Every docket open for comment today. Only dockets with a title are kept, so each can be named. */
export async function loadOpenDockets(
  manifest: CatalogManifestCache,
  today: string = new Date().toISOString().slice(0, 10)
): Promise<OpenDocket[]> {
  return OPEN_DOCKETS_CACHE.getOrLoad(`${manifest.releaseId}|${today}`, () => readOpenDockets(manifest, today));
}

/** Record pages read the list that the last build published, and leave out what has closed since. */
export async function loadPublishedOpenDockets(
  today: string = new Date().toISOString().slice(0, 10)
): Promise<OpenDocket[]> {
  const dockets = await loadSiteFile<OpenDocket[]>('open-dockets');
  return dockets.filter((docket) => docket.closes >= today);
}

export const OPEN_COMMENT_SOURCES = sourceTables({
  comment_periods: 'When each public comment period opens and closes',
  dockets: 'Titles of the rules open for comment',
  docket_daily_comment_volume: 'Comments received each day',
});

export const docketUrl = (docketId: string): string =>
  `https://www.regulations.gov/docket/${encodeURIComponent(docketId)}`;

export function openCommentStats(dockets: OpenDocket[], today: string): KeyedStat[] {
  if (dockets.length === 0) return [];
  const week = addDays(today, 7);
  const closing = dockets.filter((d) => d.closes <= week).length;
  return [
    countStat({
      key: 'open-comments',
      label: 'Open for public comment',
      value: dockets.length,
      asOfDate: today,
      plainNote: `Rules and notices that anyone can comment on now. ${closing === 1 ? 'One closes' : `${closing.toLocaleString('en-US')} close`} within a week.`,
      scopeNote: 'At least this many. Notices without a page on Regulations.gov are not counted.',
      stafferNote: 'comment_periods · open today, distinct dockets',
      targetSectionId: OPEN_COMMENTS_TABLE_ID,
    }),
  ];
}

const byComments = (a: OpenDocket, b: OpenDocket): number =>
  b.comments - a.comments || a.closes.localeCompare(b.closes);

const COMMENT_COLUMNS: DataTableSection['columns'] = [
  { key: 'comments', label: 'Comments', align: 'right', mono: true },
  { key: 'closes', label: 'Comments close', align: 'right', mono: true },
];

function docketRow(d: OpenDocket): DataTableRow & { sortValues: Record<string, string | number> } {
  return {
    id: d.id,
    cells: {
      title: truncateText(d.title, 140, '…'),
      comments: d.comments.toLocaleString('en-US'),
      closes: d.closes,
    },
    cellHrefs: {
      title: {
        url: docketUrl(d.id),
        label: `Comment on “${truncateText(d.title, 60, '…')}” at Regulations.gov`,
        external: true,
        isAction: true,
      },
    },
    sortValues: { comments: d.comments, closes: d.closes },
  };
}

export function openCommentsTable(dockets: OpenDocket[], agencies: AgencyLookupCandidate[]): DataTableSection[] {
  if (dockets.length === 0) return [];
  const listed = [...dockets].sort(byComments).slice(0, ROWS_LISTED);
  const charted = listed.slice(0, BARS).filter((d) => d.comments > 0);
  const agencyOf = (code: string): { name: string; destination: CivicDestination } => {
    const agency = code ? findAgencyRecord(agencies, code) : undefined;
    return agency
      ? { name: agency.name, destination: { kind: 'archetype', archetype: 'federal-agency', key: agency.resource_iri } }
      : { name: code || 'Not reported', destination: { kind: 'none' } };
  };
  return [
    {
      id: OPEN_COMMENTS_TABLE_ID,
      title: 'Rules you can comment on now',
      subtitle: `The ${listed.length} with the most comments since they opened, out of ${dockets.length.toLocaleString('en-US')}. Each title opens the page on Regulations.gov where comments are sent. Many comments can come from one campaign.`,
      sourceTable: 'comment_periods',
      totalMatches: dockets.length,
      startAsTable: true,
      visual: rankedBars(
        'Comments since the period opened',
        charted.map((d) => ({
          id: d.id,
          label: truncateText(d.title, 70, '…'),
          value: d.comments,
          valueLabel: d.comments.toLocaleString('en-US'),
        }))
      ),
      columns: [{ key: 'title', label: 'Rule or notice' }, { key: 'agency', label: 'Agency' }, ...COMMENT_COLUMNS],
      rows: listed.map((d) => {
        const agency = agencyOf(d.agencyCode);
        const row = docketRow(d);
        return {
          ...row,
          cells: { ...row.cells, agency: agency.name },
          cellDestinations: { agency: agency.destination },
        };
      }),
    },
  ];
}

/** The dockets of one agency that take comments now, those that close first at the top. */
export function agencyOpenComments(dockets: OpenDocket[], regulationsGovCodes: readonly string[]): DataTableSection | null {
  const codes = new Set(regulationsGovCodes.map((code) => code.toUpperCase()));
  const own = dockets
    .filter((d) => codes.has(d.agencyCode.toUpperCase()))
    .sort((a, b) => a.closes.localeCompare(b.closes) || byComments(a, b));
  if (own.length === 0) return null;
  const listed = own.slice(0, AGENCY_ROWS_LISTED);
  return {
    id: OPEN_COMMENTS_TABLE_ID,
    title: 'Rules you can comment on now',
    subtitle: `${own.length > listed.length ? `The ${listed.length} that close first, out of ${own.length.toLocaleString('en-US')}` : 'Those that close first are at the top'}. Each title opens the page on Regulations.gov where comments are sent.`,
    sourceTable: 'comment_periods',
    totalMatches: own.length,
    columns: [{ key: 'title', label: 'Rule or notice' }, ...COMMENT_COLUMNS],
    rows: listed.map(docketRow),
  };
}

/** The docket of a rule number that takes comments now. The one that closes last decides. */
export function openDocketOfRule(dockets: OpenDocket[], rin: string): OpenDocket | undefined {
  return dockets
    .filter((d) => d.rins.includes(rin.toUpperCase()))
    .sort((a, b) => b.closes.localeCompare(a.closes) || byComments(a, b))[0];
}
