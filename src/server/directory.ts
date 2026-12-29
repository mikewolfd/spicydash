import { awaitsNewMemberList, congressOn } from '../utils/congressCalendar.ts';
import { formatOrdinal } from '../utils/civicPrimitives.ts';
import { formatReadableDate } from '../utils/homepageFormatting.ts';
import { creditsOf, isPublicRecord } from '../utils/entities/publicRecords.ts';
import givenNames from '../../third_party/congressional-tech/person-nicknames.json' with { type: 'json' };
import extraGivenNames from '../data/extraGivenNames.json' with { type: 'json' };
import { serviceSpans, yearsServed, type ServiceSpan } from '../utils/serviceSpans.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import type { DataTableSection } from '../types/visualizations.ts';
import type { RankableSearchMatch } from '../utils/searchRanking.ts';
import { normalizeSearchText } from '../utils/searchMatching.ts';

type Row = Record<string, unknown>;
export function isoDate(value: unknown) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '').slice(0, 10);
}

export type Name = { label: string; kind: string; through?: string };
const labelTypes: Record<string, string> = {
  former: 'Former name', short: 'Short name', alias: 'Also known as', dba: 'Doing business as',
};

/** Colleges list several other names in one field: "Pitzer|PZ|PTZ|". */
const splitOtherNames = (label: string): string[] => label.split('|').map((l) => l.trim()).filter(Boolean);

/**
 * Misspellings that a college registered to help searches, and that are another organization's
 * name. Shown as "Also known as", they are wrong.
 */
const MISLEADING_OTHER_NAMES: Readonly<Record<string, readonly string[]>> = {
  'org:1ed2c8de404fa5c7': ['Pfizer'], // Pitzer College
};

const isSearchHelper = (id: string, label: string): boolean =>
  Boolean(MISLEADING_OTHER_NAMES[id]?.some((name) => name.toLowerCase() === label.toLowerCase()));

// Keep duplicate names. A match is a search candidate, never evidence of identity.
export class DirectoryNames {
  readonly byId = new Map<string, Name[]>();
  private readonly possible = new Map<string, string[]>();
  private readonly entries: { id: string; text: string; alternative?: Name }[] = [];

  add(id: string, label: string, alternative?: Name) {
    const text = normalizeSearchText(label.normalize('NFKD').replace(/\p{M}/gu, ''));
    if (!text) return;
    this.entries.push({ id, text: ' ' + text + ' ', alternative });
  }

  addLabels(rows: Row[], asOf: string, known: (id: string) => boolean) {
    for (const row of rows) {
      const kind = String(row.label_kind);
      if (!Object.hasOwn(labelTypes, kind)) continue;
      const id = String(row.entity_id);
      if (!known(id) || !row.label || isoDate(row.valid_from) > asOf) continue;
      const through = isoDate(row.valid_through);
      if (kind !== 'former' && through && through < asOf) continue;
      const others = this.byId.get(id) ?? [];
      for (const label of splitOtherNames(String(row.label))) {
        if (isSearchHelper(id, label) || others.some((o) => o.label === label)) continue;
        const name = { label, kind: labelTypes[kind], through };
        this.add(id, label, name);
        others.push(name);
      }
      if (others.length > 0) this.byId.set(id, others);
    }
  }

  addMemberNames(person: Person, source: Row) {
    const add = (label: string, kind: string, through?: string) => {
      if (!label) return;
      const name = { label, kind, through };
      person.names.push(name);
      this.add(person.id, label, name);
    };
    if (source.name_official_full) this.add(person.id, String(source.name_official_full));
    const first = String(source.name_first ?? '');
    const last = String(source.name_last ?? '');
    if (!first || !last) return;
    this.add(person.id, first + ' ' + last);
    if (source.name_nickname) add(source.name_nickname + ' ' + last, 'Published nickname');
    if (Array.isArray(source.other_names)) {
      for (const n of source.other_names) {
        const label = [n.first || first, n.last || last].join(' ');
        if (label !== first + ' ' + last) add(label, 'Other member name', n.end ?? undefined);
      }
    }
    // One-way, exact given + family name suggestions only. Never persist these
    // as aliases, use them as identity keys, or imply this person uses that name.
    for (const [short, formal] of [...givenNames, ...extraGivenNames]) {
      if (formal !== first.toLowerCase()) continue;
      const key = normalizeSearchText(short + ' ' + last);
      const ids = this.possible.get(key) ?? [];
      if (!ids.includes(person.id)) ids.push(person.id);
      this.possible.set(key, ids);
    }
  }

  search(input: string) {
    const q = normalizeSearchText(input.normalize('NFKD').replace(/\p{M}/gu, ''));
    const hits = new Map<string, { score: number; alternative?: Name }>();
    if (q.length < 2) return hits;
    const full = ' ' + q + ' ';
    const words = q.split(' ').map(t => ' ' + t + (t.length < 4 ? ' ' : '')).sort((a, b) => b.length - a.length);
    for (const { id, text, alternative } of this.entries) {
      if (!text.includes(words[0])) continue;
      if (words.length > 1 && !words.every(w => text.includes(w))) continue;
      const score = (text === full ? 100 : text.includes(full) ? 45 : 20) - (alternative ? 5 : 0);
      if ((hits.get(id)?.score ?? 0) < score) hits.set(id, { score, alternative });
    }
    for (const id of this.possible.get(q) ?? []) {
      if (!hits.has(id)) hits.set(id, { score: 60, alternative: { kind: 'Possible nickname match for', label: input } });
    }
    return hits;
  }
}

const roles: Record<string, [EntityArchetypeId, string]> = {
  legislator: ['member-of-congress', 'Member of Congress'],
  judge: ['federal-judge', 'Federal judge'],
  non_article_iii_judge: ['federal-judge', 'Non-Article III judge'],
  federal_candidate: ['lobbyist-witness', 'Federal candidate'],
  hearing_witness: ['lobbyist-witness', 'Hearing witness'],
  executive_official: ['executive-official', 'Executive official'],
  lobbyist: ['lobbyist-witness', 'Lobbyist'],
  sec_insider: ['corporate-insider', 'Corporate insider'],
  state_legislator: ['lobbyist-witness', 'State legislator'],
};

export type Term = { chamber: string; state: string; district: number | null; party: string; start: string; end: string };
export type Person = {
  id: string; name: string; role: string; bioguide: string; candidate: string; asOf: string;
  terms: Term[]; names: Name[]; credits?: ReturnType<typeof creditsOf>;
};

export function personType(person: Person): { archetype: EntityArchetypeId; archetypeLabel: string } {
  const [archetype, archetypeLabel] = roles[person.role] ?? ['lobbyist-witness', 'Person'];
  return { archetype, archetypeLabel };
}

/**
 * The key of a person's one page. A member of Congress goes by the Bioguide ID, which every
 * other source uses too, so a lawmaker never has a second page under the directory ID.
 */
export function personPageKey(person: Pick<Person, 'id' | 'role' | 'bioguide'>): string {
  return roles[person.role]?.[0] === 'member-of-congress' && person.bioguide ? person.bioguide : person.id;
}

function latestTerm(person: Person): Term | undefined {
  return person.terms.find(t => t.start <= person.asOf);
}

/** With a chamber, only that chamber counts. */
export function isServingInCongress(person: Person, chamber?: string): boolean {
  const latest = latestTerm(person);
  return Boolean(latest && latest.end > person.asOf && (!chamber || latest.chamber === chamber));
}

/** The years in Congress, e.g. "In Congress 1801–1815" or "In Congress since 2023, after 2017–2019". */
export function describeServiceYears(terms: readonly ServiceSpan[], asOf: string): string {
  const spans = serviceSpans(terms);
  const last = spans.at(-1);
  if (!last) return '';
  // A list from before the new Congress can't say who came back.
  if (awaitsNewMemberList(last.end, asOf)) return `Term ended ${formatReadableDate(last.end)}`;
  const years = (list: readonly ServiceSpan[]) => list.map(({ start, end }) => yearsServed(start, end)).join(', ');
  const start = last.start.slice(0, 4);
  if (last.end && last.end <= asOf) return `In Congress ${years(spans)}`;
  const before = spans.length > 1 ? `, after ${years(spans.slice(0, -1))}` : '';
  return `In Congress ${last.end ? 'since' : 'from'} ${start}${before}`;
}

const serviceYears = (person: Person): string =>
  describeServiceYears(person.terms.filter((t) => t.start <= person.asOf), person.asOf);

/** Who the person is, in words. Their ID numbers are listed with the profile's identifiers. */
export function personSummary(person: Person) {
  const latest = latestTerm(person);
  if (!latest) return personType(person).archetypeLabel;
  const awaiting = awaitsNewMemberList(latest.end, person.asOf);
  const seat = awaiting
    ? `${formatOrdinal(congressOn(latest.end) - 1)} Congress · ${latest.chamber}`
    : (isServingInCongress(person) ? 'U.S. ' : 'Former ') + latest.chamber;
  return [seat, latest.state, latest.party, serviceYears(person)].filter(Boolean).join(' · ');
}

export function indexPeople(people: Row[], members: Row[], names: DirectoryNames, memberNames: Row[] = [], termsAsOf = '') {
  const sourceById = new Map(memberNames.map(m => [m.bioguide_id, m]));
  const membersById = new Map(members.map(m => [m.bioguide_id, m]));
  const byId = new Map<string, Person>();
  const byExternal = new Map<string, Person>();
  for (const p of people) {
    if (!isPublicRecord(p) || p.audience !== 'publishable' || p.status !== 'active' || !p.person_id || !p.canonical_name) continue;
    const member = p.bioguide_id ? membersById.get(p.bioguide_id) : undefined;
    const terms: Term[] = (Array.isArray(member?.terms) ? member.terms : []).map((t: Row) => ({
      chamber: t.chamber === 'house' ? 'House' : t.chamber === 'senate' ? 'Senate' : String(t.chamber),
      state: String(t.state ?? ''), district: t.district == null ? null : Number(t.district), party: String(t.party ?? ''),
      start: isoDate(t.start), end: isoDate(t.end),
    })).sort((a: Term, b: Term) => b.start.localeCompare(a.start));
    const credits = creditsOf(p);
    const person: Person = {
      ...(credits.length && { credits }),
      id: String(p.person_id), name: String(p.canonical_name), role: String(p.primary_role),
      bioguide: String(p.bioguide_id ?? ''), candidate: String(p.fec_candidate_id ?? ''),
      asOf: termsAsOf || isoDate(p.as_of), terms, names: [],
    };
    byId.set(person.id, person);
    names.add(person.id, person.name);
    const source = sourceById.get(person.bioguide);
    if (source) names.addMemberNames(person, source);
    if (member?.name && member.name !== person.name) names.add(person.id, String(member.name));
    for (const id of [person.bioguide, person.candidate]) if (id) byExternal.set(id.toLowerCase(), person);
  }
  return { byId, byExternal };
}

export function personMatch(person: Person): RankableSearchMatch {
  const latest = latestTerm(person);
  const { chamber, state, district } = latest ?? {};
  const isServing = isServingInCongress(person);
  const fromEndedCongress = latest && awaitsNewMemberList(latest.end, person.asOf) ? congressOn(latest.end) - 1 : undefined;
  return {
    ...(person.credits && { credits: person.credits }),
    key: personPageKey(person), ...personType(person), title: person.name, subtitle: personSummary(person),
    catalog: 'spicyentities', engineGroup: 'people',
    rank: {
      ...(person.bioguide ? { bioguide: person.bioguide } : {}),
      currentlyServing: isServing,
      ...(isServing && chamber && state
        ? { seat: { chamber, state, district: district ?? null, ...(fromEndedCongress ? { fromEndedCongress } : {}) } }
        : {}),
      ...(person.terms.length > 0 ? { serviceYears: serviceYears(person) } : {}),
    },
  };
}

export function termTable(person: Person): DataTableSection {
  return {
    id: 'congressional-service', title: 'Service in Congress',
    subtitle: 'Official congressional service terms recorded under Bioguide ID ' + person.bioguide + '.',
    sourceTable: 'congressional-tech.members',
    columns: [
      { key: 'seat', label: 'Chamber' }, { key: 'state', label: 'State or district' },
      { key: 'party', label: 'Party' }, { key: 'start', label: 'Start' }, { key: 'end', label: 'End' },
    ],
    rows: person.terms.map((t, index) => ({
      id: String(index), cells: {
        seat: t.chamber, state: t.state + (t.district == null ? '' : t.district === 0 ? ' at large' : ' ' + t.district),
        party: t.party, start: t.start, end: t.end,
      },
    })),
  };
}

export function namesTable(names: Name[], member = false): DataTableSection {
  return {
    id: member ? 'member-names' : 'directory-names', title: member ? 'Member names' : 'Other names on record',
    subtitle: member ? 'The legislator directory lists these names for this Bioguide ID.' : 'Alternate, former, and short names recorded for this same organization or person.',
    sourceTable: member ? 'spicygov.members' : 'spicyentities.entity_labels',
    columns: [{ key: 'name', label: 'Name' }, { key: 'kind', label: 'Use' }, { key: 'through', label: 'Through' }],
    rows: names.map((name, i) => ({
      id: String(i), cells: { name: name.label, kind: name.kind, through: name.through || '—' },
    })),
  };
}

// Committee codes identify directory entries even when an organization is
// inactive or has no relationship rows in SpicyEntities.
export interface CommitteeEntry {
  system_code: string;
  name: string;
  chamber: string;
  committee_type: string;
  website: string;
  is_current: boolean;
  parentCode: string;
  names: { name: string; start: string; end: string }[];
}

export function committeeIndex(entries: CommitteeEntry[], orgByCode: Map<string, string>) {
  const byCode = new Map(entries.map(c => [c.system_code.toLowerCase(), c]));
  const byOrg = new Map<string, CommitteeEntry | null>();
  for (const [code, org] of orgByCode) {
    const c = byCode.get(code);
    if (c) byOrg.set(org, byOrg.has(org) && byOrg.get(org) !== c ? null : c);
  }
  return {
    lookup(key: string) {
      const id = key.toLowerCase();
      return byCode.get(id) ?? byOrg.get(id) ?? undefined;
    },
    keyFor(c: CommitteeEntry) {
      const org = orgByCode.get(c.system_code.toLowerCase());
      return c.is_current && org && byOrg.get(org) === c ? org : c.system_code;
    },
  };
}

export function committeeNameHistory(c: CommitteeEntry): DataTableSection {
  return {
    id: 'committee-names', title: 'Committee names over time',
    subtitle: 'Official committee names and service dates recorded for committee code ' + c.system_code.toUpperCase() + '.',
    sourceTable: 'congressional-tech.committees',
    columns: [{ key: 'name', label: 'Name' }, { key: 'start', label: 'From' }, { key: 'end', label: 'Through' }],
    rows: c.names.map(({ name, start, end }, i) => ({
      id: String(i), cells: { name, start: start || 'Unspecified', end: end || 'No end listed' },
    })),
  };
}
