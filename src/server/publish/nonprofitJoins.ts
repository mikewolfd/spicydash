/**
 * Puts together what a nonprofit's page shows. Its yearly returns, the grants it reported and the
 * grants that others reported to it lie scattered over millions of rows, so the build adds them up.
 */
import { asNumber as n, asString as s, formatIsoDate } from '../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../utils/displayNormalization.ts';
import { scanReleaseTable } from '../core/parquetSlice.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import type { CatalogManifestCache } from '../manifestService.ts';
import { GRANTS_LISTED, SMALLEST_REVENUE } from '../dossiers/definedRecords/nonprofit.ts';

type Row = Record<string, unknown>;

interface Return {
  id: string;
  /** The filer marked it as a correction of an earlier return. */
  isAmended: boolean;
  name: string;
  /** The last day of the year that it covers. */
  end: string;
  /** Fewer than 12 when a nonprofit starts, closes or moves its accounting year. */
  months: number;
  revenue: number;
  expenses: number;
  grants: number;
  /** Cash grants summed from Schedule I (irs990_grants) for this filing, reconciling $0 Part IX rows. */
  schedI: number;
}

/** All grants from one nonprofit to one recipient. */
interface GrantPair {
  giver: string;
  taker: string;
  takerName: string;
  total: number;
  last: string;
}

export type NonprofitSource = Pick<MultiCatalogDataCache, 'externalEntityIdMap'>;

/** Some filers write zeros or nines for a number that they do not know. */
export const isRealEin = (ein: string): boolean => /^\d{9}$/.test(ein) && !/^(\d)\1{8}$/.test(ein);

const DAYS_IN_A_MONTH = 30.44;
/** A year when the return does not say when it starts. */
const monthsBetween = (begin: string, end: string): number =>
  begin ? Math.max(1, Math.min(12, Math.round((Date.parse(end) - Date.parse(begin)) / 86_400_000 / DAYS_IN_A_MONTH))) : 12;

/** The newest return for a whole year, or the newest of all. */
export const headlineOf = (own: Return[]): Return => own.find(({ months }) => months === 12) ?? own[0];

/**
 * When the IRS took a return in, for comparing. The number of a filing is the year, one digit that
 * says nothing about time, the day of the year, and a number within the day.
 */
const receivedOrder = (id: string): string => id.slice(0, 4) + id.slice(5);

const AMENDED = /^(?:x|1|true)$/i;

/** Whether a return takes the place of another for the same year. A correction outranks what it corrects. */
const replaces = (one: Return, other: Return): boolean =>
  one.isAmended === other.isAmended ? receivedOrder(one.id) > receivedOrder(other.id) : one.isAmended;

/** The returns of each filer, newest first. An amended return takes the place of the one it corrects. */
export function newestReturns(rows: Iterable<Row>, byEin = new Map<string, Return[]>()): Map<string, Return[]> {
  for (const row of rows) {
    const [ein, id, end] = [s(row.ein), s(row.filing_id), formatIsoDate(row.tax_period_end)];
    if (!isRealEin(ein) || !end) continue;
    const own = byEin.get(ein) ?? [];
    const filed: Return = { id, isAmended: AMENDED.test(s(row.amended_raw)), name: s(row.organization_name), end, months: monthsBetween(formatIsoDate(row.tax_period_begin), end), revenue: n(row.revenue_usd), expenses: n(row.expenses_usd), grants: n(row.grants_paid_usd), schedI: 0 };
    const same = own.findIndex((known) => known.end === end);
    if (same < 0) own.push(filed);
    else if (replaces(filed, own[same])) own[same] = filed;
    byEin.set(ein, own.sort((a, b) => b.end.localeCompare(a.end)));
  }
  return byEin;
}

async function readReturns(manifest: CatalogManifestCache): Promise<Map<string, Return[]>> {
  const byEin = new Map<string, Return[]>();
  await scanReleaseTable(
    manifest,
    'irs990_filings',
    ['ein', 'filing_id', 'amended_raw', 'organization_name', 'tax_period_begin', 'tax_period_end', 'revenue_usd', 'expenses_usd', 'grants_paid_usd'],
    (rows) => void newestReturns(rows, byEin)
  );
  return byEin;
}

/** Canonical recipient key without EIN so casing/spacing variants ("Techfreedom" / "Tech Freedom") collapse. */
export const normalizeGrantRecipientKey = (name: string): string =>
  name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Prefer spaced/mixed-case spelling ("Tech Freedom") over jammed all-caps or single-word variants. */
function pickBetterGrantName(existing: string, candidate: string): string {
  const existingSpaces = (existing.match(/\s+/g) ?? []).length;
  const candidateSpaces = (candidate.match(/\s+/g) ?? []).length;
  if (candidateSpaces > existingSpaces) return candidate;
  if (existingSpaces > candidateSpaces) return existing;
  const existingMixed = existing !== existing.toUpperCase() && existing !== existing.toLowerCase();
  const candidateMixed = candidate !== candidate.toUpperCase() && candidate !== candidate.toLowerCase();
  return candidateMixed && !existingMixed ? candidate : existing;
}

/** Adds each grant that involves one of the nonprofits in `kept` to its pair of giver and recipient. */
export function joinGrantPairs(pairs: Map<string, GrantPair>, returns: ReadonlyMap<string, Return[]>, kept: ReadonlySet<string>, rows: Iterable<Row>): void {
  for (const row of rows) {
    const [giver, id, amount, takerName] = [s(row.ein), s(row.filing_id), n(row.cash_usd), s(row.recipient_name).trim()];
    const taker = isRealEin(s(row.recipient_ein)) && s(row.recipient_ein) !== giver ? s(row.recipient_ein) : '';
    if (amount <= 0 || !takerName || !(kept.has(giver) || kept.has(taker))) continue;
    const source = returns.get(giver)?.find((own) => own.id === id);
    if (!source) continue;
    source.schedI += amount;
    const key = `${giver}|${taker || normalizeGrantRecipientKey(takerName) || takerName.toUpperCase()}`;
    const known = pairs.get(key);
    if (!known) pairs.set(key, { giver, taker, takerName, total: amount, last: source.end });
    else {
      known.total += amount;
      known.takerName = pickBetterGrantName(known.takerName, takerName);
      if (source.end > known.last) known.last = source.end;
    }
  }
}

async function readGrants(manifest: CatalogManifestCache, returns: ReadonlyMap<string, Return[]>, kept: ReadonlySet<string>): Promise<GrantPair[]> {
  const pairs = new Map<string, GrantPair>();
  await scanReleaseTable(manifest, 'irs990_grants', ['ein', 'filing_id', 'recipient_ein', 'recipient_name', 'cash_usd'], (rows) => joinGrantPairs(pairs, returns, kept, rows));
  return [...pairs.values()];
}

/** The largest of each organization's grants, and how many there are in all. */
export function largestOf(pairs: GrantPair[], side: 'giver' | 'taker', kept: ReadonlySet<string>): Map<string, { count: number; pairs: GrantPair[] }> {
  const byOrganization = new Map<string, { count: number; pairs: GrantPair[] }>();
  // The largest come first, so each list is full before the smaller ones.
  for (const pair of pairs) {
    const ein = pair[side];
    if (!kept.has(ein)) continue;
    const own = byOrganization.get(ein) ?? { count: 0, pairs: [] };
    own.count += 1;
    if (own.pairs.length < GRANTS_LISTED) own.pairs.push(pair);
    byOrganization.set(ein, own);
  }
  return byOrganization;
}

async function readRegistrations(manifest: CatalogManifestCache, kept: ReadonlySet<string>): Promise<Map<string, Row>> {
  const byEin = new Map<string, Row>();
  await scanReleaseTable(manifest, 'irs_eo_bmf', ['ein', 'city', 'state', 'subsection_code', 'ntee_code', 'ruling_month'], (rows) => {
    for (const row of rows) if (kept.has(s(row.ein))) byEin.set(s(row.ein), row);
  });
  return byEin;
}

async function describeNonprofits(manifest: CatalogManifestCache, { externalEntityIdMap }: NonprofitSource): Promise<Map<string, Row>> {
  const returns = await readReturns(manifest);
  const kept = new Set([...returns].filter(([, own]) => headlineOf(own).revenue >= SMALLEST_REVENUE).map(([ein]) => ein));
  const pairs = (await readGrants(manifest, returns, kept)).sort((a, b) => b.total - a.total);
  const [given, received, registrations] = [largestOf(pairs, 'giver', kept), largestOf(pairs, 'taker', kept), await readRegistrations(manifest, kept)];
  const nameOf = (ein: string): string => normalizeDisplayName(returns.get(ein)?.[0].name ?? '');
  const linkable = (ein: string): string => (kept.has(ein) ? ein : '');
  return new Map(
    [...kept].map((ein) => {
      const own = returns.get(ein) ?? [];
      const registration = registrations.get(ein) ?? {};
      const [gifts, income] = [given.get(ein), received.get(ein)];
      return [
        ein,
        {
          ein,
          name: nameOf(ein),
          city: normalizeDisplayName(s(registration.city)),
          state: s(registration.state),
          subsection: s(registration.subsection_code),
          field: s(registration.ntee_code),
          since: s(registration.ruling_month).match(/^(?:19|20)\d{2}/)?.[0] ?? '',
          organization: externalEntityIdMap.get(`ein:${ein}`) ?? '',
          end: headlineOf(own).end,
          revenue: headlineOf(own).revenue,
          years: own.map((year) => [year.end, year.revenue, year.expenses, year.grants, year.months, year.schedI]),
          recipients: gifts?.count ?? 0,
          given: (gifts?.pairs ?? []).map((pair) => [linkable(pair.taker), nameOf(pair.taker) || normalizeDisplayName(pair.takerName), pair.total, pair.last]),
          givers: income?.count ?? 0,
          received: (income?.pairs ?? []).map((pair) => [linkable(pair.giver), nameOf(pair.giver), pair.total, pair.last]),
        },
      ];
    })
  );
}

const byRelease = new WeakMap<CatalogManifestCache, Promise<Map<string, Row>>>();

/** One row for each nonprofit that has a page: the row of its newest return, with all of its facts. */
export async function joinNonprofits(manifest: CatalogManifestCache, directory: NonprofitSource): Promise<(row: Row) => Row | undefined> {
  const known = byRelease.get(manifest) ?? describeNonprofits(manifest, directory);
  byRelease.set(manifest, known);
  const nonprofits = await known;
  const filed = new Set<string>();
  return (row) => {
    const ein = s(row.ein);
    if (filed.has(ein)) return undefined;
    filed.add(ein);
    return nonprofits.get(ein);
  };
}
