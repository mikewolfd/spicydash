import type { CivicDestination } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asNumber, asString, formatIsoDate, truncateText } from '../../../utils/civicPrimitives.ts';
import type { AgencyLookupCandidate } from '../../../utils/federalAgencyMatching.ts';
import { findAgencyRecord } from '../../../utils/federalAgencyMatching.ts';
import { scanReleaseTable } from '../../core/parquetSlice.ts';
import type { CatalogManifestCache } from '../../manifestService.ts';
import { readTextList } from '../../topicRules.ts';
import type { DashboardSources } from '../../dashboardSources.ts';
import { countStat, rankedBars, type KeyedStat } from '../insightStats.ts';

type SourceRow = Record<string, unknown>;

export const OPEN_COMMENTS_TABLE_ID = 'open-comment-periods';
const ROWS_LISTED = 25;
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

/** Reads the dockets open today. Only dockets with a title on file are kept, so each row can be named. */
export async function readOpenDockets(
  manifest: CatalogManifestCache,
  sources: DashboardSources,
  today: string
): Promise<OpenDocket[]> {
  const collector = createOpenDocketCollector(today);
  await scanReleaseTable(manifest, 'comment_periods', ['docket_ids', 'open_date', 'close_date'], collector.addPeriods);
  await Promise.all([
    scanReleaseTable(manifest, 'dockets', ['docket_id', 'title', 'agency_code'], collector.addTitles),
    scanReleaseTable(manifest, 'docket_daily_comment_volume', ['docket_id', 'day', 'comment_count'], collector.addComments),
  ]);
  sources.add('comment_periods', 'When each public comment period opens and closes');
  sources.add('dockets', 'Titles of the rules open for comment');
  sources.add('docket_daily_comment_volume', 'Comments received each day');
  return [...collector.dockets.values()].filter((docket) => docket.title);
}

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
      scopeNote: 'Agencies that take comments only on their own websites are not counted.',
      stafferNote: 'comment_periods · open today, distinct dockets',
      targetSectionId: OPEN_COMMENTS_TABLE_ID,
    }),
  ];
}

export function openCommentsTable(dockets: OpenDocket[], agencies: AgencyLookupCandidate[]): DataTableSection[] {
  if (dockets.length === 0) return [];
  const ranked = [...dockets].sort((a, b) => b.comments - a.comments || a.closes.localeCompare(b.closes));
  const listed = ranked.slice(0, ROWS_LISTED);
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
      visual: charted.length
        ? rankedBars(
            'Comments since the period opened',
            charted.map((d) => ({
              id: d.id,
              label: truncateText(d.title, 70, '…'),
              value: d.comments,
              valueLabel: d.comments.toLocaleString('en-US'),
            }))
          )
        : undefined,
      columns: [
        { key: 'title', label: 'Rule or notice' },
        { key: 'agency', label: 'Agency' },
        { key: 'comments', label: 'Comments', align: 'right', mono: true },
        { key: 'closes', label: 'Comments close', align: 'right', mono: true },
      ],
      rows: listed.map((d) => {
        const agency = agencyOf(d.agencyCode);
        const title = truncateText(d.title, 140, '…');
        return {
          id: d.id,
          cells: {
            title,
            agency: agency.name,
            comments: d.comments.toLocaleString('en-US'),
            closes: d.closes,
          },
          cellHrefs: {
            title: {
              url: `https://www.regulations.gov/docket/${encodeURIComponent(d.id)}`,
              label: `Comment on “${truncateText(d.title, 60, '…')}” at Regulations.gov`,
              external: true,
            },
          },
          cellDestinations: { agency: agency.destination },
          sortValues: { comments: d.comments, closes: d.closes },
        };
      }),
    },
  ];
}
