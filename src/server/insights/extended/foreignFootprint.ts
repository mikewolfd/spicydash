import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { optionalSortValue } from '../../dashboardSources.ts';
import {
  makeBars,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { partOf, takeawayList } from '../findings.ts';

export function transformForeignFootprint(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  principals: ExtendedTableSlice,
  registrantCount: number,
  foreignLobby: ExtendedTableSlice
): InsightDashboard {
  const noTerminationRows = principals.rows.filter(
    (r) =>
      !str(r.termination_date) ||
      str(r.relationship_status).toLowerCase() === 'no_termination_reported'
  );
  const topCountries = topCounts(
    principals.rows,
    'country',
    'Unspecified',
    normalizeDisplayName
  ).slice(0, 7);
  const topForeignContrib = [...foreignLobby.rows]
    .filter((r) => str(r.name) && r.contribution != null)
    .sort((a, b) => num(b.contribution) - num(a.contribution))
    .slice(0, 12);

  const topCountry = topCountries.find((c) => c.key !== 'Unspecified');
  const topContribution = topForeignContrib[0];

  const rows: DataTableRow[] = topForeignContrib.map((r, idx) => ({
    id: `foreign-${idx}`,
    cells: {
      entity: normalizeDisplayName(str(r.name, 'Name unavailable')),
      country: normalizeDisplayName(str(r.country_display || r.country, 'Unspecified')),
      contribution: formatUsdCompact(num(r.contribution)),
      ownership:
        r.ownership_percentage == null
          ? 'Not reported'
          : `${num(r.ownership_percentage)}%`,
    },
    sortValues: {
      contribution: num(r.contribution),
      ...optionalSortValue('ownership', r.ownership_percentage),
    },
  }));

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${principals.totalRows.toLocaleString('en-US')} FARA foreign principals and ${foreignLobby.totalRows.toLocaleString('en-US')} LDA foreign entities`,
    cardSummary: `See which countries appear most often in foreign agent registrations. Compare contributions reported separately in Senate lobbying filings.`,
    whyItMatters: `Foreign principals registered under DOJ FARA and foreign-affiliated entities disclosed in Senate lobbying reports.`,
    takeaways: takeawayList(
      topCountry &&
        `${topCountry.key} has the most foreign principal records: ${partOf(topCountry.count, principals.totalRows, 'records')}. Past registrations are included.`,
      noTerminationRows.length > 0 &&
        `${partOf(noTerminationRows.length, principals.totalRows, 'records')} list no end date. That alone does not mean the registration is still active.`,
      topContribution &&
        num(topContribution.contribution) > 0 &&
        `The largest contribution listed for a foreign entity in Senate lobbying filings is ${formatUsdCompact(num(topContribution.contribution))}, from ${normalizeDisplayName(str(topContribution.name))}.`
    ),
    stats: [
      {
        label: 'FARA principals',
        value: principals.totalRows.toLocaleString('en-US'),
        plainNote: 'Historical and recent records',
        stafferNote: 'Total rows in fara_foreign_principals',
      },
      {
        label: 'FARA registrants',
        value: registrantCount.toLocaleString('en-US'),
        plainNote: 'Registration records in the Justice Department archive',
        stafferNote: 'Total rows in fara_registrants',
      },
      {
        label: 'No termination reported',
        value: noTerminationRows.length.toLocaleString('en-US'),
        plainNote: 'Rows without a termination date',
        scopeNote: 'Not necessarily currently active',
        stafferNote: 'Rows without termination_date in fara_foreign_principals',
      },
      {
        label: 'Foreign LDA ties',
        value: foreignLobby.totalRows.toLocaleString('en-US'),
        plainNote: 'Senate lobbying disclosures',
        stafferNote: 'Total rows in lobbying_foreign_entities',
      },
    ],
    comparisonChart: {
      id: 'foreign-fara-countries',
      title: 'Countries represented in DOJ FARA principal records',
      subtitle: `Top seven countries across ${principals.totalRows.toLocaleString('en-US')} principal records. Includes historical records and rows with no termination date reported.`,
      sourceTable: 'fara_foreign_principals',
      primarySeriesName: 'FARA principals',
      unit: 'count',
      points: makeBars(
        topCountries.map((c) => ({
          label: c.key,
          value: c.count,
          valueLabel: `${c.count.toLocaleString('en-US')} records`,
          explorerFilter: { tab: 'fara', filter: c.key },
        }))
      ),
    },
    tables: [
      {
        id: 'foreign-lobby-entities',
        title: 'Foreign entities disclosed in Senate lobbying filings',
        subtitle: `Largest individual contributions in ${foreignLobby.totalRows.toLocaleString('en-US')} disclosure rows. An organization may appear in several filings.`,
        scopeNote:
          'DOJ FARA rows without a termination date are not necessarily active; Senate LDA foreign entities reflect filer-reported disclosures.',
        sourceTable: 'lobbying_foreign_entities',
        columns: [
          { key: 'entity', label: 'Foreign organization' },
          { key: 'country', label: 'Country' },
          {
            key: 'contribution',
            label: 'Disclosed contribution',
            align: 'right',
            mono: true,
          },
          {
            key: 'ownership',
            label: 'Ownership share',
            align: 'right',
            mono: true,
          },
        ],
        rows,
      },
    ],
  };
}

export async function buildForeignFootprintInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [principals, registrants, foreignLobby] = await Promise.all([
    ctx.read(
      'fara_foreign_principals',
      [
        'registration_number',
        'principal_name',
        'country',
        'registration_date',
        'termination_date',
        'relationship_status',
      ],
      25_000
    ),
    ctx.count('fara_registrants'),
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
