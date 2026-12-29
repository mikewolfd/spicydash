/** Follows the work of an agency through every recorded merger, split and new name. */
import type { AgencyHistory, AgencyHistoryChange, HistoryAgency } from '../types/agencyHistory.ts';
import { withoutThe } from './civicPrimitives.ts';
import { groupBy } from './groupBy.ts';
import { joinNames } from './joinNames.ts';

export const AGENCY_CHANGES_NOTE = 'Each change is dated from a public record. Older or smaller changes may be missing.';

export const RECENT_CHANGE_NOTE =
  'The newest change is recent. An earlier agency can still be handing over its work, and can still publish under its own name.';

/** Agency names in a sentence: "the Customs Service and the Secret Service". */
export const listAgencies = (names: readonly string[]): string => joinNames(names.map((name) => `the ${withoutThe(name)}`));

/** One change in a sentence. Not "became", because some agencies took on only a part, or existed before. */
export function describeAgencyChange({ from, to }: { from: readonly string[]; to: readonly string[] }): string {
  return `The work of ${listAgencies(from)} passed to ${listAgencies(to)}`;
}

/**
 * Whether a change is less than two years old. The order that set up the Marine Minerals
 * Administration took effect the day it was signed, but gave the two older bureaus months to hand
 * over. The registry holds only the first date, so a change this new does not show that an agency closed.
 */
export function isRecentChange(date: string, now = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return false;
  const limit = new Date(now);
  limit.setUTCFullYear(limit.getUTCFullYear() - 2);
  return date > limit.toISOString().slice(0, 10);
}

/** An agency is only "historical" once its work has had time to move. */
export function agencyStanding(
  agency: { resource_iri: string; current_successors: readonly string[] },
  events: readonly Pick<RecordedEvent, 'effective_date' | 'originals'>[],
  now = new Date()
): 'current' | 'changing' | 'historical' {
  if (agency.current_successors.length === 0) return 'current';
  const isChanging = events.some((event) => event.originals.includes(agency.resource_iri) && isRecentChange(event.effective_date, now));
  return isChanging ? 'changing' : 'historical';
}

export interface RecordedEvent {
  event_id: string;
  effective_date: string;
  originals: string[];
  result: string;
  records: { citation: string; url: string }[];
}

/** One row for each change and the agency that it led to. The catalog repeats a merger's row for every former agency. */
export function oneRowPerSuccessor<T extends RecordedEvent>(events: readonly T[]): T[] {
  const rowsOf = groupBy(events, ({ event_id, effective_date, originals, result }) =>
    JSON.stringify([event_id || [effective_date, originals], result])
  );
  return [...rowsOf.values()].map((rows) => ({ ...rows[0], originals: [...new Set(rows.flatMap((row) => row.originals))] }));
}

/** One change. The table has a row for each agency that it led to. Agencies are given by ID. */
export interface RecordedChange {
  date: string;
  from: string[];
  to: string[];
  record?: { citation: string; url: string };
}

export interface ChangeIndex {
  /** Changes that took work away from an agency. */
  later: ReadonlyMap<string, RecordedChange[]>;
  /** Changes that gave work to an agency. */
  earlier: ReadonlyMap<string, RecordedChange[]>;
}

function byAgency(changes: readonly RecordedChange[], agenciesOf: (change: RecordedChange) => string[]) {
  return new Map(
    [...groupBy(changes.flatMap((change) => agenciesOf(change).map((iri) => ({ iri, change }))), ({ iri }) => iri)].map(
      ([iri, entries]) => [iri, entries.map(({ change }) => change)] as const
    )
  );
}

export function indexChanges(events: readonly RecordedEvent[]): ChangeIndex {
  const changes = [...groupBy(events, (event) => event.event_id).values()].map((rows): RecordedChange => ({
    date: rows[0].effective_date,
    from: [...new Set(rows.flatMap((row) => row.originals))],
    to: [...new Set(rows.map((row) => row.result))],
    record: rows[0].records[0],
  }));
  return { later: byAgency(changes, (change) => change.from), earlier: byAgency(changes, (change) => change.to) };
}

function follow(agency: string, next: ReadonlyMap<string, RecordedChange[]>, endsOf: (change: RecordedChange) => string[]) {
  const found = new Set<RecordedChange>();
  const seen = new Set([agency]);
  // A set also visits what is added to it on the way.
  for (const iri of seen) {
    for (const change of next.get(iri) ?? []) {
      found.add(change);
      for (const end of endsOf(change)) seen.add(end);
    }
  }
  return found;
}

/** Every change that led to this agency or that it led to, oldest first. */
export function changesAround(agency: string, { later, earlier }: ChangeIndex): RecordedChange[] {
  return [...new Set([...follow(agency, earlier, (c) => c.from), ...follow(agency, later, (c) => c.to)])]
    .filter(({ date }) => date)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Who did the work before the first change, and after each date on which it changed hands. */
function holdersOverTime(changes: readonly RecordedChange[]): { since?: string; agencies: string[] }[] {
  const received = new Set(changes.flatMap(({ to }) => to));
  let holders = [...new Set(changes.flatMap(({ from }) => from))].filter((iri) => !received.has(iri));
  const periods: { since?: string; agencies: string[] }[] = [{ agencies: holders }];
  for (const [date, sameDay] of groupBy(changes, (change) => change.date)) {
    const gone = new Set(sameDay.flatMap(({ from }) => from));
    holders = [...new Set([...holders.filter((iri) => !gone.has(iri)), ...sameDay.flatMap(({ to }) => to)])];
    periods.push({ since: date, agencies: holders });
  }
  return periods;
}

/** The history section of an agency page. Undefined for an agency without a recorded change. */
export function buildAgencyHistory(
  agency: string,
  events: readonly RecordedEvent[],
  agencyOf: (iri: string) => HistoryAgency
): AgencyHistory | undefined {
  const changes = changesAround(agency, indexChanges(events));
  if (changes.length === 0) return undefined;
  return {
    periods: holdersOverTime(changes).map(({ since, agencies }) => ({ ...(since ? { since } : {}), agencies: agencies.map(agencyOf) })),
    changes: changes.map(({ date, from, to, record }): AgencyHistoryChange => ({
      date,
      from: from.map((iri) => agencyOf(iri).name),
      to: to.map((iri) => agencyOf(iri).name),
      ...(record ? { record } : {}),
    })),
  };
}
