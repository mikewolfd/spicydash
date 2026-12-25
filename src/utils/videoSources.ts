import { strictBrowserFetch } from './api';

/**
 * Turns the key of a recording, such as `youtube:abc` or `senate:banking100126`, into the addresses
 * that play it. The Senate's own player (www.senate.gov/isvp) is the source of its stream addresses:
 * it tries the current store first and then the older archive.
 */
export type VideoSource =
  | { provider: 'youtube'; providerName: string; pageUrl: string; embedUrl: string }
  | { provider: 'senate'; providerName: string; pageUrl: string; embedUrl: string; streamUrls: string[] };

/** Each committee's number in the current store and folder in the archive, by its code in file names. */
const SENATE_STREAMS: Readonly<Record<string, readonly [store: string, archive: string]>> = {
  ag: ['2036803', 'agriculture'],
  aging: ['2036801', 'aging'],
  approps: ['2036802', 'appropriations'],
  armed: ['2036800', 'armedservices'],
  banking: ['2036799', 'banking'],
  budget: ['2036798', 'budget'],
  cecc: ['2036782', 'srs_cecc'],
  commerce: ['2036779', 'commerce'],
  csce: ['2036777', 'srs_srs'],
  energy: ['2036797', 'energy'],
  epw: ['2036783', 'environment'],
  ethics: ['2036796', 'ethics'],
  finance: ['2036795', 'finance_finance'],
  foreign: ['2036794', 'foreignrelations'],
  govtaff: ['2036792', 'hsgac'],
  help: ['2036793', 'help'],
  indian: ['2036791', 'indianaffairs'],
  intel: ['2036790', 'intelligence'],
  jec: ['2036789', 'jointeconomic'],
  judiciary: ['2036788', 'judiciary'],
  rules: ['2036787', 'rules'],
  smbiz: ['2036786', 'smallbusiness'],
  vetaff: ['2036785', 'veteransaffairs'],
};

const YOUTUBE_ID = /^[\w-]{11}$/;
/** A committee, a letter when it met more than once that day, the date, and sometimes a part. */
const SENATE_FILE = /^([a-z]+)[A-Z]?\d{6}\w*$/;

/** Undefined for a key that no player here can play. */
export function resolveVideoSource(key: string): VideoSource | undefined {
  const [provider, id = ''] = key.split(/:(.*)/s);
  if (provider === 'youtube' && YOUTUBE_ID.test(id)) {
    return {
      provider,
      providerName: 'YouTube',
      pageUrl: `https://www.youtube.com/watch?v=${id}`,
      // This address sets no tracking cookies until the video plays.
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`,
    };
  }
  const committee = id.match(SENATE_FILE)?.[1] ?? '';
  const stream = Object.hasOwn(SENATE_STREAMS, committee) ? SENATE_STREAMS[committee] : undefined;
  if (provider !== 'senate' || !stream) return undefined;
  const [store, archive] = stream;
  const pageUrl = `https://www.senate.gov/isvp/?comm=${committee}&filename=${id}`;
  return {
    provider,
    providerName: 'Senate.gov',
    pageUrl,
    embedUrl: pageUrl,
    streamUrls: [
      `https://www-senate-gov-media-srs.akamaized.net/hls/live/${store}/${committee}/${id}/master.m3u8`,
      `https://www-senate-gov-msl3archive.akamaized.net/${archive}/${id}_1/master.m3u8`,
    ],
  };
}

/** The key of a recording from the address of its page. */
export function videoKeyOfUrl(address: string): string | undefined {
  if (!URL.canParse(address)) return undefined;
  const { hostname, pathname, searchParams } = new URL(address);
  const host = hostname.replace(/^www\./, '');
  const file = (host === 'senate.gov' && pathname.startsWith('/isvp') && searchParams.get('filename')) || '';
  const archived = host === 'www-senate-gov-msl3archive.akamaized.net' ? pathname.match(/\/([^/]+)_1\/master\.m3u8$/)?.[1] : '';
  const senate = (file || archived || '').replace(/\.mp4$/, '');
  if (senate) return `senate:${senate}`;
  const youtube = host === 'youtube.com' ? searchParams.get('v') : host === 'youtu.be' ? pathname.slice(1) : '';
  return youtube ? `youtube:${youtube}` : undefined;
}

const firstAddress = (playlist: string): string | undefined =>
  playlist.split('\n').map((line) => line.trim()).find((line) => line && !line.startsWith('#'));

/** A store that has not answered by now is treated as unreachable. */
const PLAYLIST_TIMEOUT_MS = 10_000;

async function readPlaylist(address: string, signal: AbortSignal): Promise<string | undefined> {
  const response = await strictBrowserFetch(address, { signal: AbortSignal.any([signal, AbortSignal.timeout(PLAYLIST_TIMEOUT_MS)]) });
  return response.ok ? firstAddress(await response.text()) : undefined;
}

/**
 * The first stream that has video. The store can still list a recording whose video has moved to
 * the archive, so this also opens the list of its parts.
 */
export async function findSenateStream(streamUrls: readonly string[], signal: AbortSignal): Promise<string | undefined> {
  let failure: unknown;
  for (const address of streamUrls) {
    try {
      const parts = await readPlaylist(address, signal);
      if (parts && (await readPlaylist(new URL(parts, address).href, signal))) return address;
    } catch (err) {
      signal.throwIfAborted();
      failure = err;
    }
  }
  if (failure) throw failure;
  return undefined;
}

/** "2 hr 14 min" */
export function formatVideoLength(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  return [hours > 0 ? `${hours} hr` : '', minutes % 60 > 0 ? `${minutes % 60} min` : ''].filter(Boolean).join(' ');
}
