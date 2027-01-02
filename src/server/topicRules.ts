import { asString, formatIsoDate, sanitizeExternalUrl } from '../utils/civicPrimitives.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { scanReleaseTable } from './core/parquetSlice.ts';
import type { CatalogManifestCache } from './manifestService.ts';

const RULES_TABLE = 'federal_register_documents';
/** Rules this many years back keep their title and link. Older ones are only counted. */
const DETAIL_YEARS = 3;

export type RuleKind = 'proposed' | 'final';

export interface RegisterRule {
  documentNumber: string;
  title: string;
  kind: RuleKind;
  date: string;
  commentsClose: string;
  url: string;
  rin: string;
  agencies: { id: string; name: string; parentId: string }[];
  subjects: string[];
}

export interface RegisterRuleIndex {
  /** Day of the newest rule on file. */
  newest: string;
  /** Rules from this day on are held with their details. */
  detailFrom: string;
  /** Newest first, tagged rules only. */
  recent: RegisterRule[];
  /** Of all rules since `detailFrom`, how many carry a subject tag. */
  recentCoverage: { tagged: number; total: number };
  /** Every tagged rule in compact form: rule `i` owns subjectIds[starts[i] .. starts[i + 1]]. */
  years: Uint16Array;
  starts: Uint32Array;
  subjectIds: Uint16Array;
  /** Lower-case subject to its number. */
  idBySubject: Map<string, number>;
  /** Subjects as published, by number. */
  subjectNames: string[];
}

export function readRuleKind(type: unknown): RuleKind | null {
  const text = asString(type).trim();
  if (text === 'Proposed Rule') return 'proposed';
  return text === 'Rule' ? 'final' : null;
}

/** The texts of a column that holds a list as JSON. */
export function readJsonTexts(json: unknown): string[] {
  try {
    return readTextList(JSON.parse(asString(json) || '[]'));
  } catch {
    // Expected: a cell that isn't a list says nothing.
    return [];
  }
}

/** Reads a list column whether the file stores plain values or `{ element }` items. */
export function readTextList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item: unknown) => {
    const value = item && typeof item === 'object' && 'element' in item ? item.element : item;
    const text = asString(value).trim();
    return text ? [text] : [];
  });
}

export function parseRegisterAgency(raw: string): RegisterRule['agencies'][number][] {
  try {
    const { id, name, parent_id: parentId } = JSON.parse(raw) as Record<string, unknown>;
    return asString(id) && asString(name)
      ? [{ id: asString(id), name: asString(name), parentId: asString(parentId) }]
      : [];
  } catch {
    // Expected: an agency the Register names only in print has no directory entry.
    return [];
  }
}

/** The most specific agency: the FAA rather than the Transportation Department. */
export function leadAgencyOf(agencies: RegisterRule['agencies']): RegisterRule['agencies'][number] | undefined {
  const parents = new Set(agencies.map((a) => a.parentId).filter(Boolean));
  return agencies.find((a) => !parents.has(a.id)) ?? agencies[0];
}

/** Collects rules as the file is read, so the million-row table is never held whole. */
export function createRuleIndexBuilder(detailFrom: string) {
  const idBySubject = new Map<string, number>();
  const subjectNames: string[] = [];
  const years: number[] = [];
  const starts: number[] = [0];
  const subjectIds: number[] = [];
  const recent: RegisterRule[] = [];
  const recentCoverage = { tagged: 0, total: 0 };
  let newest = '';

  function subjectId(name: string): number {
    const key = name.toLowerCase();
    let id = idBySubject.get(key);
    if (id === undefined) {
      id = subjectNames.length;
      idBySubject.set(key, id);
      subjectNames.push(name);
    }
    return id;
  }

  function add(row: Record<string, unknown>): void {
    const kind = readRuleKind(row.type);
    const date = formatIsoDate(row.publication_date);
    if (!kind || !date) return;
    if (date > newest) newest = date;
    const subjects = readTextList(row.topics);
    const isRecent = date >= detailFrom;
    if (isRecent) recentCoverage.total += 1;
    if (subjects.length === 0) return;
    years.push(Number(date.slice(0, 4)));
    for (const id of new Set(subjects.map(subjectId))) subjectIds.push(id);
    starts.push(subjectIds.length);
    if (!isRecent) return;
    recentCoverage.tagged += 1;
    recent.push({
      documentNumber: asString(row.document_number).trim(),
      title: asString(row.title).trim(),
      kind,
      date,
      commentsClose: formatIsoDate(row.comments_close_on),
      url: sanitizeExternalUrl(asString(row.html_url)) ?? '',
      rin: readTextList(row.regulation_id_numbers)[0] ?? '',
      agencies: readTextList(row.agencies).flatMap(parseRegisterAgency),
      subjects,
    });
  }

  function build(): RegisterRuleIndex {
    recent.sort((a, b) => b.date.localeCompare(a.date));
    return {
      newest,
      detailFrom,
      recent,
      recentCoverage,
      years: Uint16Array.from(years),
      starts: Uint32Array.from(starts),
      subjectIds: Uint16Array.from(subjectIds),
      idBySubject,
      subjectNames,
    };
  }

  return { add, build };
}

const COUNT_COLUMNS = ['type', 'publication_date', 'topics'];
const DETAIL_COLUMNS = [
  ...COUNT_COLUMNS,
  'document_number',
  'title',
  'comments_close_on',
  'html_url',
  'regulation_id_numbers',
  'agencies',
];

const RULE_INDEX_CACHE = new TtlCache<RegisterRuleIndex>({ ttlMs: 60 * 60 * 1000, maxEntries: 2 });

/** The table is sorted newest first, but only the dates decide which columns a part needs. */
async function readRuleIndex(manifest: CatalogManifestCache, today: string): Promise<RegisterRuleIndex> {
  const detailFrom = `${Number(today.slice(0, 4)) - DETAIL_YEARS}${today.slice(4)}`;
  const builder = createRuleIndexBuilder(detailFrom);
  await scanReleaseTable(
    manifest,
    RULES_TABLE,
    DETAIL_COLUMNS,
    (rows) => rows.forEach(builder.add),
    { dateColumn: 'publication_date', before: detailFrom, columns: COUNT_COLUMNS }
  );
  return builder.build();
}

export async function loadRegisterRules(manifest: CatalogManifestCache, today: string): Promise<RegisterRuleIndex> {
  return RULE_INDEX_CACHE.getOrLoad(manifest.releaseId, () => readRuleIndex(manifest, today));
}

export interface TopicRules {
  openForComment: RegisterRule[];
  proposed: RegisterRule[];
  final: RegisterRule[];
  /** Every tagged rule by year, from the first year with tags. */
  byYear: { year: number; count: number }[];
  total: number;
  agencies: { id: string; name: string; count: number }[];
}

/** Counts a rule under its most specific agency: the FAA, not also the Transportation Department. */
function countAgencies(rules: readonly RegisterRule[]): TopicRules['agencies'] {
  const counts = new Map<string, { id: string; name: string; count: number }>();
  for (const { agencies } of rules) {
    const parents = new Set(agencies.map((a) => a.parentId).filter(Boolean));
    for (const { id, name } of agencies) {
      if (parents.has(id)) continue;
      const entry = counts.get(id) ?? { id, name, count: 0 };
      entry.count += 1;
      counts.set(id, entry);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/**
 * Every rule that carries at least one of the subjects. A rule with several counts once.
 * `minShare` leaves out rules that name the subjects only among many others: a telephone
 * subsidy rule with eleven tags is not a health rule because one of them is "Health facilities".
 */
export function selectTopicRules(
  index: RegisterRuleIndex,
  subjects: Iterable<string>,
  today: string,
  minShare = 0
): TopicRules {
  const wanted = new Set<string>();
  const wantedIds = new Set<number>();
  for (const subject of subjects) {
    const key = subject.toLowerCase();
    const id = index.idBySubject.get(key);
    if (id === undefined) continue;
    wanted.add(key);
    wantedIds.add(id);
  }
  const perYear = new Map<number, number>();
  let total = 0;
  for (let i = 0; wantedIds.size > 0 && i < index.years.length; i += 1) {
    const [start, end] = [index.starts[i], index.starts[i + 1]];
    let hits = 0;
    for (let s = start; s < end; s += 1) if (wantedIds.has(index.subjectIds[s])) hits += 1;
    if (hits === 0 || hits < (end - start) * minShare) continue;
    total += 1;
    perYear.set(index.years[i], (perYear.get(index.years[i]) ?? 0) + 1);
  }
  const matched = index.recent.filter((r) => {
    const tags = new Set(r.subjects.map((s) => s.toLowerCase()));
    const hits = [...tags].filter((s) => wanted.has(s)).length;
    return hits > 0 && hits >= tags.size * minShare;
  });
  // Do not drop currently open comment periods just because a rule carries many secondary subject tags.
  const openMatched =
    minShare > 0
      ? index.recent.filter((r) => {
          if (r.commentsClose < today) return false;
          return r.subjects.some((s) => wanted.has(s.toLowerCase()));
        })
      : matched.filter((r) => r.commentsClose >= today);
  const firstYear = index.years.reduce((first, year) => Math.min(first, year), Infinity);
  const lastYear = Number(index.newest.slice(0, 4));
  const byYear: TopicRules['byYear'] = [];
  for (let year = firstYear; total > 0 && year <= lastYear; year += 1) {
    byYear.push({ year, count: perYear.get(year) ?? 0 });
  }
  return {
    openForComment: openMatched.sort((a, b) => a.commentsClose.localeCompare(b.commentsClose)),
    proposed: matched.filter((r) => r.kind === 'proposed'),
    final: matched.filter((r) => r.kind === 'final'),
    byYear,
    total,
    agencies: countAgencies(matched),
  };
}
