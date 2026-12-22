import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { titleCaseOrg } from '../core/coreTypes.ts';
import { optionalSortValue } from '../../dashboardSources.ts';
import { countStat } from '../insightStats.ts';
import {
  makeBars,
  readableSpan,
  topCounts,
  yearSpan,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { countryName } from '../../placeNames.ts';

interface ForeignContributor {
  name: string;
  country: string;
  largest: number;
  filings: number;
  ownership: unknown;
}

/**
 * One row per organization and country, with its largest single report. The same money can
 * be reported again each quarter, so adding the reports together would overstate it.
 */
function largestContributors(rows: Record<string, unknown>[]): ForeignContributor[] {
  const byOrganization = new Map<string, ForeignContributor>();
  for (const row of rows) {
    const name = str(row.name);
    if (!name || num(row.contribution) <= 0) continue;
    const country = str(row.country_display || row.country, 'Not reported');
    const key = `${name.toLowerCase()}|${country}`;
    const amount = num(row.contribution);
    const entry = byOrganization.get(key) ?? { name, country, largest: 0, filings: 0, ownership: null };
    entry.filings += 1;
    if (amount > entry.largest) {
      entry.largest = amount;
      entry.ownership = row.ownership_percentage;
    }
    byOrganization.set(key, entry);
  }
  return [...byOrganization.values()].sort(
    (a, b) => b.largest - a.largest || a.name.localeCompare(b.name)
  );
}

export function transformForeignFootprint(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  principals: ExtendedTableSlice,
  registrantCount: number,
  foreignLobby: ExtendedTableSlice
): InsightDashboard {
  const total = principals.totalRows.toLocaleString('en-US');
  const withoutEnd = principals.rows.filter((r) => !str(r.termination_date));
  const countries = topCounts(
    principals.rows.map((r) => ({ country: countryName(str(r.country)) })),
    'country',
    'Not reported'
  );
  const openCountries = topCounts(
    withoutEnd.map((r) => ({ country: countryName(str(r.country)) })),
    'country',
    'Not reported'
  );
  const openByCountry = new Map(openCountries.map((c) => [c.key, c.count]));
  const registered = principals.rows.map((r) => formatIsoDate(r.registration_date));
  const dates = readableSpan(registered);
  const contributors = largestContributors(foreignLobby.rows);
  const top = countries[0];
  const topOpen = openCountries[0];
  const headline = top
    ? `More foreign agent registrations name clients in ${top.key} than in any other country: ${top.count.toLocaleString('en-US')} of ${total}, ${yearSpan(registered)}`
    : `${total} foreign agent registrations are on file with the Justice Department`;

  const rows: DataTableRow[] = contributors.slice(0, 12).map((c, idx) => ({
    id: `foreign-${idx}`,
    cells: {
      entity: titleCaseOrg(c.name),
      country: c.country,
      contribution: formatUsdCompact(c.largest),
      filings: c.filings.toLocaleString('en-US'),
      ownership: c.ownership == null ? 'Not reported' : `${num(c.ownership)}%`,
    },
    sortValues: {
      contribution: c.largest,
      filings: c.filings,
      ...optionalSortValue('ownership', c.ownership),
    },
  }));

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. The records cover registrations from ${dates}.${topOpen ? ` Among those without an end date, ${topOpen.key} leads with ${topOpen.count.toLocaleString('en-US')} of ${withoutEnd.length.toLocaleString('en-US')}.` : ''}`,
    whyItMatters:
      'U.S. law requires people who do political or publicity work for a foreign government, party or company to register with the Justice Department.',
    takeaways: [
      `${withoutEnd.length.toLocaleString('en-US')} registrations have no end date on file. That does not prove they are still active.`,
      `Lobbying reports separately list ${foreignLobby.totalRows.toLocaleString('en-US')} foreign owners, funders or affiliates of lobbying clients.`,
    ],
    stats: [
      countStat({
        key: 'principals',
        label: 'Foreign client registrations',
        value: principals.totalRows,
        plainNote: 'Each names a foreign government, party or company that a U.S. agent works for. One client can be registered many times.',
        scopeNote: `Registered ${dates}, including ended ones`,
        stafferNote: 'fara_foreign_principals · rows',
      }),
      countStat({
        key: 'without-end-date',
        label: 'No termination reported',
        value: withoutEnd.length,
        plainNote: 'Registrations without an end date on file',
        scopeNote: 'Not proof that they are still active',
        stafferNote: 'fara_foreign_principals · blank termination date',
      }),
      countStat({
        key: 'registrants',
        label: 'FARA registrants',
        value: registrantCount,
        plainNote: 'Firms and people registered to act for foreign clients, past and present',
        stafferNote: 'fara_registrants · rows',
      }),
      countStat({
        key: 'lobbying-foreign-entities',
        label: 'Foreign ties in lobbying reports',
        value: foreignLobby.totalRows,
        plainNote: 'Foreign owners, funders or affiliates named in Senate lobbying reports',
        scopeNote: 'One organization can be named in many reports',
        stafferNote: 'lobbying_foreign_entities · rows',
      }),
    ],
    comparisonChart: {
      id: 'foreign-fara-countries',
      title: 'Countries with the most foreign agent registrations',
      subtitle: `Registrations with the Justice Department from ${dates}, including ended ones. One client can be registered many times.`,
      sourceTable: 'fara_foreign_principals',
      primarySeriesName: 'Registrations',
      unit: 'count',
      points: makeBars(
        countries.map((c) => ({
          label: c.key,
          value: c.count,
          valueLabel: c.count.toLocaleString('en-US'),
          meta: `${(openByCountry.get(c.key) ?? 0).toLocaleString('en-US')} without an end date`,
          tableFilter: { tab: 'fara', filter: c.key },
        }))
      ),
    },
    tables: [
      {
        id: 'foreign-lobby-entities',
        title: 'Foreign organizations with the largest reported contributions to lobbying',
        subtitle: `The largest single amount reported for each organization, from ${foreignLobby.totalRows.toLocaleString('en-US')} entries in Senate lobbying reports.`,
        scopeNote: 'Amounts are shown as filed and have not been checked.',
        sourceTable: 'lobbying_foreign_entities',
        totalMatches: contributors.length,
        columns: [
          { key: 'entity', label: 'Foreign organization' },
          { key: 'country', label: 'Country' },
          { key: 'contribution', label: 'Largest amount', align: 'right', mono: true },
          { key: 'filings', label: 'Reports with an amount', align: 'right', mono: true },
          { key: 'ownership', label: 'Ownership share', align: 'right', mono: true },
        ],
        rows,
      },
    ],
  };
}

export async function buildForeignFootprintInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const registrants = ctx.count('fara_registrants');
  const [principals, foreignLobby] = await Promise.all([
    ctx.read(
      'fara_foreign_principals',
      [
        'country',
        'registration_date',
        'termination_date',
      ],
      25_000
    ),
    ctx.read(
      'lobbying_foreign_entities',
      [
        'name',
        'country_display',
        'country',
        'contribution',
        'ownership_percentage',
      ],
      50_000
    ),
  ]);
  return transformForeignFootprint(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    principals,
    registrants.totalRows,
    foreignLobby
  );
}
