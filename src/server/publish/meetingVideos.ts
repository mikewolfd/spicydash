/** Finds the recordings of each committee meeting and each printed hearing, for the build to publish. */
import type { MeetingVideo } from '../../types/entities.ts';
import { asNumber as n, asString as s, formatIsoDate } from '../../utils/civicPrimitives.ts';
import { readHearingDate } from '../../utils/hearingDate.ts';
import { resolveVideoSource, videoKeyOfUrl } from '../../utils/videoSources.ts';
import { readFullTableColumns } from '../core/parquetSlice.ts';
import { HEARING_MEETING_FILES, type HearingMeeting, type HearingMeetingFile } from '../dossiers/archetypes/meetingVideos.ts';
import { listOf } from '../dossiers/dossierHelpers.ts';
import { foldName } from '../dossiers/sameNameChoices.ts';
import { readCongressionalTable } from '../graph/graphStore.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import { getLiveManifest } from '../manifestService.ts';
import { shardOf } from '../../utils/siteData.ts';
import type { SiteFiles } from './siteFiles.ts';

type Row = Record<string, unknown>;

export interface VideoTables {
  recordings: Row[];
  matches: Row[];
  videos: Row[];
  meetings: Row[];
}

export interface VideoIndex {
  byEvent: ReadonlyMap<string, MeetingVideo[]>;
  byPackage: ReadonlyMap<string, MeetingVideo[]>;
  /** The meeting of a printed hearing, by its package ID. */
  eventByPackage: ReadonlyMap<string, string>;
  /** By date and title, for a printed hearing that the source has not tied to its meeting. */
  eventByDateAndTitle: ReadonlyMap<string, string>;
}

const MOST_VIDEOS = 5;
const MOST_CLIPS = 3;

const dateAndTitle = (date: string, title: unknown): string => (date && foldName(s(title)) ? `${date} ${foldName(s(title))}` : '');

function addTo<K, V>(groups: Map<K, Set<V>>, key: K, value: V): void {
  const group = groups.get(key);
  if (group) group.add(value);
  else groups.set(key, new Set([value]));
}

/** The keys that lead to one value only. */
const onlyValues = (groups: ReadonlyMap<string, ReadonlySet<string>>): Map<string, string> =>
  new Map([...groups].flatMap(([key, [only, ...others]]) => (others.length === 0 ? [[key, only]] : [])));

/** Whole recordings first, then those of unknown length. Clips count only when there is nothing else. */
const RANK: Readonly<Record<string, number>> = { full: 0, unknown: 1, excerpt: 2 };

/** House committees put the number of the meeting in some titles, as in "Budget (EventID=119373)". */
const EVENT_NOTE = /\s*\(EventID=[^)]*\)?\s*$/i;
/** How committees begin a title, as in "Subcommittee Hearing on", once it is in plain lower case. */
const HEARING_LEAD_IN = /^(?:u s )?(?:house \w+ committee |full committee |full |subcommittee |field )?hearing (?:on |entitled )?/;
/** Words that set the parts of one long meeting apart. */
const PART_WORD = /\b(?:part|day|panel|session|continued|resumed|reconvened|morning|afternoon|evening|opening|closing|remarks|markup|votes?|ii|iii|iv|\d+)\b/;
const FEWEST_SHARED_WORDS = 3;
const MIN_DURATION_ADVANTAGE_SECONDS = 60;
const MIN_DURATION_ADVANTAGE_RATIO = 1.1;

const foldRecordingTitle = (title: string): string => foldName(title.replace(EVENT_NOTE, ''));

/**
 * Whether two titles name the same recording, posted twice. Committees often post a hearing once by
 * hand and once from the House system, and one title is then the other with a few words around it.
 */
export function isSameRecordingTitle(a: string, b: string): boolean {
  const [short, long] = [a, b].map((title) => foldRecordingTitle(title).replace(HEARING_LEAD_IN, '')).sort((x, y) => x.length - y.length);
  if (short === long) return short !== '';
  if (short.split(' ').length < FEWEST_SHARED_WORDS || !` ${long} `.includes(` ${short} `)) return false;
  return !PART_WORD.test(` ${long} `.replace(` ${short} `, ' '));
}

export function indexMeetingVideos({ recordings, matches, videos, meetings }: VideoTables): VideoIndex {
  const details = new Map(videos.map((row) => [s(row.video_key), row]));
  const scopes = new Map(recordings.map((row) => [s(row.video_key), s(row.recording_scope)]));
  const keysByEvent = new Map<string, Set<string>>();
  for (const row of recordings) for (const event of listOf(row.event_ids)) addTo(keysByEvent, s(event), s(row.video_key));
  const keysByPackage = new Map<string, Set<string>>();
  for (const row of matches) {
    const key = s(row.video_key) || videoKeyOfUrl(s(row.url));
    if (!key || !s(row.package_id) || s(row.status) !== 'decided') continue;
    addTo(keysByPackage, s(row.package_id), key);
    if ((scopes.get(key) ?? 'unknown') === 'unknown') scopes.set(key, s(row.recording_scope));
  }

  const rank = (key: string) => RANK[scopes.get(key) ?? ''] ?? RANK.unknown;
  const title = (key: string) => s(details.get(key)?.title).replace(/\s+/g, ' ').trim();
  const seconds = (key: string) => n(details.get(key)?.duration_seconds);
  const isMeaningfullyLonger = (candidate: string, existing: string): boolean => {
    const candSec = seconds(candidate);
    const existSec = seconds(existing);
    if (candSec <= 0) return false;
    if (existSec <= 0) return true;
    return candSec - existSec >= MIN_DURATION_ADVANTAGE_SECONDS && candSec > existSec * MIN_DURATION_ADVANTAGE_RATIO;
  };
  const dedupe = (keys: string[], isDuplicate: (a: string, b: string) => boolean): string[] => {
    const kept: string[] = [];
    for (const key of keys) {
      const dupIndex = kept.findIndex((prev) => isDuplicate(title(prev), title(key)));
      if (dupIndex === -1) kept.push(key);
      else if (isMeaningfullyLonger(key, kept[dupIndex])) kept[dupIndex] = key;
    }
    return kept;
  };
  const isExactSameTitle = (a: string, b: string): boolean => {
    const folded = foldRecordingTitle(a);
    return folded !== '' && folded === foldRecordingTitle(b);
  };
  const describe = (keys: Iterable<string>): MeetingVideo[] => {
    const byOrder = (a: string, b: string) =>
      rank(a) - rank(b) ||
      Number(EVENT_NOTE.test(title(a))) - Number(EVENT_NOTE.test(title(b))) ||
      title(a).localeCompare(title(b), 'en', { numeric: true });
    const playable = [...new Set(keys)]
      .filter((key) => resolveVideoSource(key) && details.get(key)?.available !== false)
      // The parts of a long meeting have titles that end in their number.
      // Of two equal copies, the one without a meeting number in its title comes first and is kept.
      .sort(byOrder);
    const whole = dedupe(playable.filter((key) => rank(key) !== RANK.excerpt), isSameRecordingTitle);
    const clips = whole.length > 0 ? [] : dedupe(playable.filter((key) => rank(key) === RANK.excerpt), isExactSameTitle);
    return (whole.length > 0 ? whole.slice(0, MOST_VIDEOS) : clips.slice(0, MOST_CLIPS)).map((key) => ({
      key,
      ...(title(key) ? { title: title(key).replace(EVENT_NOTE, '') } : {}),
      ...(seconds(key) > 0 ? { seconds: seconds(key) } : {}),
      ...(whole.length === 0 ? { isClip: true } : {}),
    }));
  };

  const byEvent = new Map([...keysByEvent].map(([event, keys]) => [event, describe(keys)]));
  const eventsByName = new Map<string, Set<string>>();
  const eventsByPackage = new Map<string, Set<string>>();
  for (const meeting of meetings) {
    const event = s(meeting.event_id);
    const name = dateAndTitle(formatIsoDate(meeting.meeting_date), meeting.title);
    if (name) addTo(eventsByName, name, event);
    for (const print of listOf<Row>(meeting.transcripts)) {
      const id = s(print.package_id);
      if (!id) continue;
      addTo(eventsByPackage, id, event);
      for (const key of keysByEvent.get(event) ?? []) addTo(keysByPackage, id, key);
    }
  }
  return {
    byEvent,
    byPackage: new Map([...keysByPackage].map(([id, keys]) => [id, describe(keys)])),
    eventByPackage: onlyValues(eventsByPackage),
    eventByDateAndTitle: onlyValues(eventsByName),
  };
}

/** The meeting and the recordings of each printed hearing, by its package ID. */
export function pickHearingMeetings(index: VideoIndex, hearings: readonly Row[]): Map<string, HearingMeeting> {
  const picked = new Map<string, HearingMeeting>();
  for (const row of hearings) {
    const id = s(row.package_id);
    const eventId =
      index.eventByPackage.get(id) ??
      index.eventByDateAndTitle.get(dateAndTitle(readHearingDate(row.held_date, row.congress), row.title));
    const tied = index.byPackage.get(id);
    const videos = (tied?.length ? tied : index.byEvent.get(eventId ?? '')) ?? [];
    if (eventId || videos.length > 0) picked.set(id, { ...(eventId ? { eventId } : {}), videos });
  }
  return picked;
}

export async function readMeetingVideos({ federationGraph }: Pick<MultiCatalogDataCache, 'federationGraph'>): Promise<VideoIndex> {
  const [recordings, matches, videos, meetings] = await Promise.all([
    readCongressionalTable(federationGraph, 'recordings', ['video_key', 'event_ids', 'recording_scope']),
    readCongressionalTable(federationGraph, 'recording-matches', ['package_id', 'video_key', 'url', 'recording_scope', 'status']),
    readCongressionalTable(federationGraph, 'videos', ['video_key', 'title', 'duration_seconds', 'available']),
    readCongressionalTable(federationGraph, 'meetings', ['event_id', 'title', 'meeting_date', 'transcripts']),
  ]);
  return indexMeetingVideos({ recordings, matches, videos, meetings });
}

export async function buildHearingMeetingFiles(index: VideoIndex, files: SiteFiles): Promise<void> {
  const { rows } = await readFullTableColumns<Row>(await getLiveManifest(), 'hearing_transcripts', ['package_id', 'title', 'held_date', 'congress']);
  const meetings = pickHearingMeetings(index, rows);
  const recorded = [...meetings.values()].filter(({ videos }) => videos.length > 0).length;
  // A changed column would otherwise make every hearing look as if it was never recorded.
  if (recorded === 0) throw new Error('No hearing could be matched to a recording');
  const contents = Array.from({ length: HEARING_MEETING_FILES }, (): HearingMeetingFile => ({}));
  for (const [id, meeting] of meetings) contents[parseInt(shardOf(id, HEARING_MEETING_FILES), 16)][id] = meeting;
  for (const [i, content] of contents.entries()) await files.addPage(`hearing-meetings/${i.toString(16).padStart(4, '0')}`, content);
  const hearings = new Set(rows.map((row) => s(row.package_id))).size;
  console.log(`[publish] hearing meetings: ${meetings.size} of ${hearings} hearings, ${recorded} with a recording`);
}
