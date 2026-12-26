/** Finds the answers for a name, a code or a citation, however the reader wrote it. */
import { cfrKeyOf } from '../data/cfrCitations.ts';
import type { EvidenceBasis, NameAnswer, NameAnswerFile } from '../types/nameLookup.ts';
import { normalizeAliasKey } from './searchQuery.ts';
import { loadSiteFile, shardOf } from './siteData.ts';

export const NAME_ANSWER_FILES = 256;

export const EVIDENCE_LABELS: Record<EvidenceBasis, string> = {
  publisher: 'Stated by the publisher',
  reviewed: 'Reviewed by a person',
};

/** The same key for "40 CFR Part 60" and "40 cfr 60", or for "Clean Air Act" and "clean air act". */
export const lookupKeyOf = (text: string): string => cfrKeyOf(text) ?? normalizeAliasKey(text.trim().replace(/^the\s+/i, ''));

export const answerFileOf = (key: string): string => `name-answers/${shardOf(key, NAME_ANSWER_FILES)}`;

export function readAnswers(file: NameAnswerFile, key: string): NameAnswer[] {
  const ids = Object.hasOwn(file.ids, key) ? file.ids[key] : [];
  return ids.map((id) => file.answers[id]);
}

/** The results below the answer do not need it, so a file that cannot be read leaves only the answer out. */
export async function findNameAnswers(query: string): Promise<NameAnswer[]> {
  const key = lookupKeyOf(query);
  if (!key) return [];
  try {
    return readAnswers(await loadSiteFile<NameAnswerFile>(answerFileOf(key)), key);
  } catch (err) {
    console.warn('[nameLookup] answers could not be read:', err);
    return [];
  }
}
