/** Puts the yearly aid figures of each country into one row for its page. */
import { countryNameOf } from '../../data/countries.ts';
import { asNumber as n, asString as s, formatIsoDate } from '../../utils/civicPrimitives.ts';
import { readFullTableColumns, scanReleaseTable } from '../core/parquetSlice.ts';
import { loadAidDetails, type AidDetails } from './aidDetails.ts';
import type { CatalogManifestCache } from '../manifestService.ts';

type Row = Record<string, unknown>;

/** Agencies report late, so the headline uses the last fiscal year that ended at least a year ago. */
export function lastFullFiscalYear(today: string): number {
  const [year, month] = today.split('-').map(Number);
  return month >= 10 ? year - 1 : year - 2;
}

/** Details count only where they add up to the published total, within 1%. */
function agreeWithTotal(details: AidDetails | undefined, paid: number | undefined): AidDetails | undefined {
  return details && paid && Math.abs(details.paid - paid) <= Math.abs(paid) / 100 ? details : undefined;
}

type Figure = 'promised' | 'paid' | 'adjusted';
function figureOf(row: Row): Figure | undefined {
  const isConstant = s(row.dollar_basis) === 'constant';
  if (s(row.measure) === 'Obligations') return isConstant ? undefined : 'promised';
  if (s(row.measure) !== 'Disbursements') return undefined;
  return isConstant ? 'adjusted' : 'paid';
}

/**
 * "2025", or "1976tq" for July to September 1976, when the government moved the start of its fiscal
 * year. Those months belong to no year, so they stay apart from fiscal 1976.
 */
const PERIOD = /^\d{4}(?:tq)?$/;

/** One row for each country with a page, from the yearly figures of one release. */
export function sumCountries(rows: Iterable<Row>, today: string, details: Record<string, AidDetails> = {}): Map<string, Row> {
  const facts = new Map<string, { row: Row; years: Map<string, Partial<Record<Figure, number>>> }>();
  for (const row of rows) {
    const [key, year, figure] = [s(row.recipient_code).toLowerCase(), s(row.fiscal_period).toLowerCase(), figureOf(row)];
    // Totals of whole regions stand in the same table.
    if (!countryNameOf(key) || s(row.recipient_scope) !== 'country_or_area' || !PERIOD.test(year) || !figure) continue;
    const own = facts.get(key) ?? { row, years: new Map<string, Partial<Record<Figure, number>>>() };
    facts.set(key, own);
    const sums = own.years.get(year) ?? {};
    own.years.set(year, { ...sums, [figure]: (sums[figure] ?? 0) + n(row.amount) });
  }
  const text = (value: unknown): string => (s(value) === 'NULL' ? '' : s(value));
  const headlineYear = lastFullFiscalYear(today);
  const paidIn = (years: Map<string, Partial<Record<Figure, number>>>) => years.get(String(headlineYear))?.paid ?? 0;
  const ranking = [...facts].filter(([, { years }]) => paidIn(years) > 0).sort(([, a], [, b]) => paidIn(b.years) - paidIn(a.years)).map(([key]) => key);
  return new Map(
    [...facts].map(([key, { row, years }]) => {
      const byYear = [...years].sort(([a], [b]) => b.localeCompare(a));
      const headline = byYear.find(([year, { paid }]) => year === String(headlineYear) && paid !== undefined);
      return [
        key,
        {
          recipient_code: key,
          region: text(row.region_name),
          income: text(row.income_group_name),
          year: headline?.[0] ?? '',
          paid: headline?.[1].paid ?? 0,
          before: years.get(String(headlineYear - 1))?.paid ?? 0,
          rank: ranking.indexOf(key) + 1,
          ranked: ranking.length,
          details: agreeWithTotal(details[key], headline?.[1].paid),
          years: byYear.map(([year, { promised, paid, adjusted }]) => [year, promised ?? null, paid ?? null, adjusted ?? null]),
        },
      ];
    })
  );
}

/** One publisher being out of reach must not keep the whole site from being published. */
async function loadDetailsIfPossible(year: number): Promise<Record<string, AidDetails>> {
  try {
    return await loadAidDetails(year);
  } catch (err) {
    console.warn('[publish] Country pages go out without what the aid was for:', err);
    return {};
  }
}

async function describeCountries(manifest: CatalogManifestCache): Promise<Map<string, Row>> {
  const { rows: releases } = await readFullTableColumns<Row>(manifest, 'foreign_assistance_snapshots', ['snapshot_id', 'observed_at']);
  // The table keeps older copies of all figures.
  const newest = releases.reduce((a, b) => (formatIsoDate(b.observed_at) > formatIsoDate(a.observed_at) ? b : a)).snapshot_id;
  const current: Row[] = [];
  await scanReleaseTable(
    manifest,
    'foreign_assistance_observations',
    ['snapshot_id', 'recipient_code', 'recipient_scope', 'region_name', 'income_group_name', 'fiscal_period', 'measure', 'dollar_basis', 'amount'],
    (rows) => {
      for (const row of rows) if (row.snapshot_id === newest) current.push(row);
    }
  );
  const today = new Date().toISOString().slice(0, 10);
  const countries = sumCountries(current, today, await loadDetailsIfPossible(lastFullFiscalYear(today)));
  console.log(`[publish] ${[...countries.values()].filter(({ details }) => details).length} of ${countries.size} country pages say what the aid was for`);
  return countries;
}

const byRelease = new WeakMap<CatalogManifestCache, Promise<Map<string, Row>>>();

export async function joinCountries(manifest: CatalogManifestCache): Promise<(row: Row) => Row | undefined> {
  const known = byRelease.get(manifest) ?? describeCountries(manifest);
  byRelease.set(manifest, known);
  const countries = new Map(await known);
  return (row) => {
    const key = s(row.recipient_code).toLowerCase();
    const country = countries.get(key);
    countries.delete(key);
    return country;
  };
}
