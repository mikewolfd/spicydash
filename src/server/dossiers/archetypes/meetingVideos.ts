/** The recordings that a page can play. The build matches them (src/server/publish/meetingVideos.ts). */
import type { MeetingVideo, RecordVideos } from '../../../types/entities.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { formatReadableDate } from '../../../utils/homepageFormatting.ts';
import { loadSiteFile, shardOf } from '../../../utils/siteData.ts';
import { formatVideoLength, resolveVideoSource } from '../../../utils/videoSources.ts';
import { logDegradedRead } from '../../logger.ts';
import { dossierIsoDay, type RawDossierRow } from '../dossierHelpers.ts';

/** The committee meeting that a printed hearing records. */
export interface HearingMeeting {
  /** Its number on Congress.gov. */
  eventId?: string;
  videos: MeetingVideo[];
}

/** The meeting of each hearing, by its package ID. */
export type HearingMeetingFile = Record<string, HearingMeeting>;
export const HEARING_MEETING_FILES = 128;

const SOURCE_TABLE = 'congressional-tech.recordings';

const detailOf = (parts: (string | undefined)[]): string => parts.filter(Boolean).join(' · ');
const lengthOf = ({ seconds }: MeetingVideo): string => (seconds ? formatVideoLength(seconds) : '');

export async function loadHearingMeeting(packageId: string): Promise<HearingMeeting> {
  try {
    const file = await loadSiteFile<HearingMeetingFile>(`hearing-meetings/${shardOf(packageId, HEARING_MEETING_FILES)}`);
    return file[packageId] ?? { videos: [] };
  } catch (err) {
    logDegradedRead('meetingVideos', 'hearing-meetings', err);
    return { videos: [] };
  }
}

export function buildHearingVideos(videos: readonly MeetingVideo[]): RecordVideos | undefined {
  if (videos.length === 0) return undefined;
  const isClips = videos.every((video) => video.isClip);
  return {
    id: 'hearing-video',
    title: isClips ? 'Watch clips of the hearing' : 'Watch the hearing',
    subtitle: isClips
      ? 'We found only short clips, which the committee or its members chose to post.'
      : 'The official recording. It can start before the hearing does.',
    sourceTable: SOURCE_TABLE,
    items: videos.map((video) => ({
      key: video.key,
      label: video.title || 'Recording of the hearing',
      detail: detailOf([resolveVideoSource(video.key)?.providerName, lengthOf(video)]),
    })),
  };
}

/** The meetings of a committee that have a recording, one recording each. */
export function buildCommitteeVideos(meetings: readonly RawDossierRow[], today: string): RecordVideos | undefined {
  const items = meetings.flatMap((row) => {
    const video = (row.videos as MeetingVideo[] | undefined)?.find(({ isClip }) => !isClip);
    const day = dossierIsoDay(row.meeting_date);
    if (!video || !day || day > today) return [];
    return [{ key: video.key, label: s(row.title) || 'Untitled meeting', detail: detailOf([formatReadableDate(day), lengthOf(video)]) }];
  });
  if (items.length === 0) return undefined;
  return {
    id: 'committee-videos',
    title: 'Watch recent meetings',
    subtitle: 'Official recordings of its hearings and markups, newest first. Some start before the meeting does.',
    sourceTable: SOURCE_TABLE,
    items,
  };
}
