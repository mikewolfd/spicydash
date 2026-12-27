/** Works out, for every name, code and citation in the federal names catalog, what it stands for. */
import { NAME_LOOKUP_GROUPS } from '../../config/nameLookup.ts';
import { LAWS_BY_ACRONYM } from '../../data/lawAcronyms.ts';
import type { AgencyChange, CodeAnswer, NameAnswer, NameAnswerFile } from '../../types/nameLookup.ts';
import { AGENCY_CHANGES_NOTE, changesAround, indexChanges } from '../../utils/agencyChanges.ts';
import { groupBy } from '../../utils/groupBy.ts';
import { answerFileOf, lookupKeyOf, NAME_ANSWER_FILES } from '../../utils/nameLookup.ts';
import { citeUsCode, formatStatutesAtLarge } from '../graph/graphIndexBuilders.ts';
import type {
  MultiCatalogDataCache,
  RefspecAgencyEventRow,
  RefspecAgencyRow,
  RefspecPopularActRow,
} from '../graph/graphTypes.ts';

const PUBLIC_LAW_NUMBER = /^\d{2,3}-\d+$/;
const REGULATION_SCHEME = 'urn:ref:atlas-resource-scheme:cfr-subject-index';
const INDEXED_SUBJECT = 'https://refspec.org/ns/atlas/v3#hasIndexedSubject';

/** An answer, and every way to write what it is about. */
export interface WrittenAnswer {
  id: string;
  writtenAs: string[];
  answer: NameAnswer;
}

const unique = <T>(values: readonly T[]): T[] => [...new Set(values)];

// ---- Laws

const yearIn = (name: string): string | undefined => /\b(?:1[789]|20)\d\d\b/.exec(name)?.[0];

/**
 * Where a "see ..." entry leads. An entry can point to another such entry, or to a name that is not listed.
 * The index also sends the name of an act to a later act: "Atomic Energy Act of 1946" to that of 1954. Some
 * were renamed and some replaced, and the index does not say which, so names of two years are not called one law.
 */
function followPointers(
  byKey: ReadonlyMap<string, RefspecPopularActRow[]>,
  start: string
): { key: string; sameLaw: boolean } | undefined {
  const seen = new Set<string>();
  const years = new Set<string>();
  for (let key = start; !seen.has(key); ) {
    seen.add(key);
    const rows = byKey.get(key);
    if (!rows) return undefined;
    const year = yearIn(rows[0].name);
    if (year) years.add(year);
    const next = rows.find((row) => row.see_also_key)?.see_also_key;
    if (!next || rows.some((row) => row.table3_key || row.usc_title)) return { key, sameLaw: years.size < 2 };
    key = next;
  }
  return undefined;
}

export function answerLaws(acts: readonly RefspecPopularActRow[]): WrittenAnswer[] {
  const byKey = groupBy(acts, (act) => act.name_key);
  const otherNames = new Map<string, string[]>();
  const listedUnder = new Map<string, string[]>();
  for (const [key, rows] of byKey) {
    const target = followPointers(byKey, key);
    if (!target || target.key === key) continue;
    const names = target.sameLaw ? otherNames : listedUnder;
    names.set(target.key, [...(names.get(target.key) ?? []), rows[0].name]);
  }
  return [...byKey].flatMap(([key, rows]) => {
    const laws = unique(rows.map((row) => row.table3_key).filter(Boolean));
    const usCode = unique(rows.map(citeUsCode).filter(Boolean));
    if (laws.length + usCode.length === 0) return [];
    const name = rows[0].name;
    const others = otherNames.get(key) ?? [];
    const listed = listedUnder.get(key) ?? [];
    const acronyms = Object.entries(LAWS_BY_ACRONYM).flatMap(([acronym, names]) =>
      names.some((n) => [name, ...others].includes(n)) ? [acronym] : []
    );
    const releasePoint = rows.find((row) => row.release_point)?.release_point;
    // One name can stand for several laws, and then each gets an answer of its own.
    return (laws.length > 0 ? laws : ['']).map((law): WrittenAnswer => {
      const statutesAtLarge = unique(rows.filter((row) => row.table3_key === law).map(formatStatutesAtLarge).filter(Boolean));
      const publicLaw = PUBLIC_LAW_NUMBER.test(law) ? law : undefined;
      return {
        id: `law:${key}:${law}`,
        writtenAs: [name, ...others, ...listed, ...acronyms],
        answer: {
          kind: 'law',
          name,
          otherNames: others,
          ...(listed.length > 0 ? { listedUnder: listed } : {}),
          ...(publicLaw ? { publicLaw } : {}),
          // The index does not say which of several laws, or which of several places, is meant.
          ...(usCode.length === 1 && laws.length <= 1 ? { usCode: usCode[0] } : {}),
          ...(statutesAtLarge.length === 1 ? { statutesAtLarge: statutesAtLarge[0] } : {}),
          evidence: {
            basis: 'publisher',
            detail: `The House office that maintains the U.S. Code lists these names.${releasePoint ? ` Current through Public Law ${releasePoint}.` : ''}`,
            sourceTable: 'refspec.usc-popular-names',
          },
          page: { kind: 'archetype', archetype: 'popular-act', key: name },
        },
      };
    });
  });
}

// ---- Agencies

export function answerAgencies(
  agencies: readonly RefspecAgencyRow[],
  events: readonly RefspecAgencyEventRow[]
): WrittenAnswer[] {
  const byIri = new Map(agencies.map((agency) => [agency.resource_iri, agency]));
  const nameOf = (iri: string): string | undefined => byIri.get(iri)?.name;
  const byShortName = groupBy(agencies.filter((a) => a.short_name), (a) => lookupKeyOf(a.short_name));
  const index = indexChanges(events);
  return agencies.flatMap((agency): WrittenAnswer[] => {
    const iri = agency.resource_iri;
    // An agency that only took on work still goes by its own name.
    if (!index.later.has(iri)) return [];
    const changes = changesAround(iri, index)
      .map(({ date, from, to }): AgencyChange => ({
        date,
        from: from.flatMap((id) => nameOf(id) ?? []),
        to: to.flatMap((id) => nameOf(id) ?? []),
      }))
      .filter(({ from, to }) => from.length > 0 && to.length > 0);
    if (changes.length === 0) return [];
    const shortName = agency.short_name;
    // Initials that several agencies use do not say which one is meant.
    const isOwnShortName = shortName && byShortName.get(lookupKeyOf(shortName))?.length === 1;
    return [{
      id: `agency:${iri}`,
      writtenAs: [agency.name, ...(isOwnShortName ? [shortName] : [])],
      answer: {
        kind: 'agency',
        name: agency.name,
        ...(shortName ? { shortName } : {}),
        changes,
        evidence: {
          basis: 'reviewed',
          detail: AGENCY_CHANGES_NOTE,
          sourceTable: 'refspec.agency-registry-events',
        },
        page: { kind: 'archetype', archetype: 'federal-agency', key: iri },
      },
    }];
  });
}

// ---- Regulations

type SubjectData = Pick<MultiCatalogDataCache, 'atlasConcepts' | 'atlasRelations' | 'topicSlugFor'>;

/** Empty until the catalog publishes which subjects each part of the federal rule book is filed under. */
export function answerRegulations({ atlasConcepts, atlasRelations, topicSlugFor }: SubjectData): WrittenAnswer[] {
  const byPart = groupBy(atlasRelations.filter(({ predicate }) => predicate === INDEXED_SUBJECT), ({ subject }) => subject);
  const partsWith = new Map<string, number>();
  for (const links of byPart.values()) {
    for (const subject of unique(links.map(({ object }) => object))) partsWith.set(subject, (partsWith.get(subject) ?? 0) + 1);
  }
  const labels = new Map(atlasConcepts.map(({ resource, pref_label }) => [resource, pref_label]));
  return atlasConcepts.flatMap((part): WrittenAnswer[] => {
    const links = byPart.get(part.resource);
    const [, title, number] = part.resource.match(/^urn:ref:cfr-part:(\d+):(.+)$/) ?? [];
    if (part.scheme !== REGULATION_SCHEME || !links || !title) return [];
    const citation = `${title} CFR Part ${number}`;
    const key = lookupKeyOf(citation);
    return [{
      id: `regulation:${key}`,
      writtenAs: [citation],
      answer: {
        kind: 'regulation',
        name: part.pref_label,
        citation,
        subjects: unique(links.map(({ object }) => object))
          .flatMap((subject) => {
            const label = labels.get(subject);
            const topicId = topicSlugFor(subject);
            return label ? [{ label, ...(topicId ? { topicId } : {}), parts: partsWith.get(subject) ?? 0 }] : [];
          })
          // The rarest subject says the most about a part. Nearly every part has "Reporting and recordkeeping".
          .sort((a, b) => a.parts - b.parts || a.label.localeCompare(b.label)),
        evidence: {
          basis: 'publisher',
          detail: 'The Office of the Federal Register lists the subjects of each part.',
          sourceTable: 'refspec.atlas-relations',
        },
        page: { kind: 'archetype', archetype: 'cfr-part', key },
      },
    }];
  });
}

// ---- Codes

/** What the official ID formats call the codes that look alike. A format without words here gives no answer. */
const CODE_MEANINGS: Record<string, { title: string; detail: string }> = {
  'county-fips-2020': { title: 'A county, 2020 Census', detail: 'Two digits for the state, then three for the county' },
  'county-fips-2022': { title: 'A county, 2022 onward', detail: 'The same format, from the newer list of counties' },
  zcta5: { title: 'A ZIP Code area', detail: 'The Census version of a ZIP Code. Its digits do not name a state.' },
  sldl: { title: 'A lower-chamber state district', detail: 'Two digits for the state, then the district, 2026 list' },
  sldu: { title: 'An upper-chamber state district', detail: 'Two digits for the state, then the district, 2026 list' },
  'cd-118': { title: 'A U.S. House district, 118th Congress', detail: 'Two digits for the state, then the district' },
  'cd-119': { title: 'A U.S. House district, 119th Congress', detail: 'Two digits for the state, then the district' },
  'cd-120': { title: 'A U.S. House district, 120th Congress', detail: 'Two digits for the state, then the district' },
};

/**
 * Codes that official definitions name as an example of several things. A code that merely fits a
 * format gets no answer, because most codes fit many formats.
 */
export function answerCodes(definitions: MultiCatalogDataCache['identifierDefinitions']): WrittenAnswer[] {
  const examplesOf = new Map(definitions.map(({ name, examples }) => [name, examples]));
  const meanings = new Map<string, CodeAnswer['meanings']>();
  for (const [name, meaning] of Object.entries(CODE_MEANINGS)) {
    for (const code of unique(examplesOf.get(name) ?? [])) meanings.set(code, [...(meanings.get(code) ?? []), meaning]);
  }
  return [...meanings].filter(([, found]) => found.length > 1).map(([code, found]) => ({
    id: `code:${code}`,
    writtenAs: [code],
    answer: {
      kind: 'code',
      name: code,
      meanings: found,
      evidence: {
        basis: 'publisher',
        detail: `The official definition of each one gives ${code} as an example. It may stand for other things too.`,
        sourceTable: 'refspec.identifier-definitions',
      },
    },
  }));
}

// ---- Files

export function listNameAnswers(data: MultiCatalogDataCache): WrittenAnswer[] {
  return [
    ...(NAME_LOOKUP_GROUPS.laws ? answerLaws(data.popularActs) : []),
    ...(NAME_LOOKUP_GROUPS.agencies ? answerAgencies(data.agencies, data.agencyEvents) : []),
    ...(NAME_LOOKUP_GROUPS.subjects ? answerRegulations(data) : []),
    ...(NAME_LOOKUP_GROUPS.idNumbers ? answerCodes(data.identifierDefinitions) : []),
  ];
}

/** Every file is written, because a missing one would be an error on the page. */
export function fileNameAnswers(all: readonly WrittenAnswer[]): Map<string, NameAnswerFile> {
  const files = new Map<string, NameAnswerFile>(
    Array.from({ length: NAME_ANSWER_FILES }, (_, n) => [`name-answers/${n.toString(16).padStart(4, '0')}`, { answers: {}, ids: {} }])
  );
  for (const { id, writtenAs, answer } of all) {
    for (const key of unique(writtenAs.map(lookupKeyOf)).filter(Boolean)) {
      const file = files.get(answerFileOf(key))!;
      file.answers[id] = answer;
      file.ids[key] = [...(Object.hasOwn(file.ids, key) ? file.ids[key] : []), id];
    }
  }
  return files;
}
