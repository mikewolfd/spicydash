/** What each agency does, as the Federal Register's own list of agencies describes it. Read by the build only. */
import { FEDERAL_REGISTER_AGENCIES_URL } from '../../config/catalogUrls.ts';
import type { RecordPassage } from '../../types/entities.ts';
import { asString } from '../../utils/civicPrimitives.ts';
import { ddkFetchJson } from '../../utils/ddkFetch.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { readPassage } from '../dossiers/definedRecords/passages.ts';
import { logDegradedRead } from '../logger.ts';

type AgencyEntry = { slug?: unknown; description?: unknown };

const loaded = new TtlCache<Promise<Map<string, string>>>({ ttlMs: 60 * 60 * 1000, maxEntries: 1 });

export function readAgencyDescriptions(entries: readonly AgencyEntry[]): Map<string, string> {
  return new Map(
    entries.flatMap(({ slug, description }): [string, string][] => {
      const [key, text] = [asString(slug), asString(description)];
      return key && text ? [[key, text]] : [];
    })
  );
}

/** Pages still say everything else when this list can't be read. */
async function loadAgencyDescriptions(): Promise<Map<string, string>> {
  try {
    return readAgencyDescriptions(await ddkFetchJson<AgencyEntry[]>(FEDERAL_REGISTER_AGENCIES_URL));
  } catch (err) {
    logDegradedRead('agencyDescriptions', 'federal_register_agencies', err);
    return new Map();
  }
}

/** Outdated Federal Register blurbs carrying stale population figures (e.g., ~2000-era VA "25 million veterans"). */
const STALE_BLURB_PATTERNS: readonly RegExp[] = [
  /\b25\s+million\s+veterans\s+currently\s+alive\b/i,
];

export function agencyPassage(slug: string, description: string | undefined): RecordPassage | undefined {
  if (!description || STALE_BLURB_PATTERNS.some((re) => re.test(description))) return undefined;
  const text = readPassage(description);
  if (!text.paragraphs.length) return undefined;
  return {
    id: 'agency-description',
    title: 'What it does',
    credit: 'From the Federal Register’s list of agencies.',
    ...text,
    more: { label: 'See it on FederalRegister.gov', url: `https://www.federalregister.gov/agencies/${encodeURIComponent(slug)}` },
  };
}

export async function readAgencyPassage(slug: string): Promise<RecordPassage | undefined> {
  const descriptions = loaded.get('all') ?? loadAgencyDescriptions();
  loaded.set('all', descriptions);
  return agencyPassage(slug, (await descriptions).get(slug));
}
