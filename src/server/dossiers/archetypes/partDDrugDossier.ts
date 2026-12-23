import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asOptionalNumber,
  asString as s,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import type { FiledTable } from '../../core/lookupFiles.ts';
import { requireReadableSource, type RawDossierRow } from '../dossierHelpers.ts';
import { readFiledRows } from '../keyedReads.ts';
import { NOT_REPORTED, reportedAmounts } from '../../reportedText.ts';

const MAX_LISTED_MANUFACTURERS = 5;

const brandOf = (row: RawDossierRow): string => normalizeDisplayName(s(row.brand_name));
const genericOf = (row: RawDossierRow): string => normalizeDisplayName(s(row.generic_name));
const fullNameOf = (brand: string, generic: string): string => `${brand} (${generic})`;

export const DRUG_SPENDING: FiledTable = {
  table: 'cms_part_d_drug_spending',
  keyColumn: 'drug',
  columns: [
    'brand_name', 'generic_name', 'manufacturer_name', 'aggregation_level', 'benefit_year', 'total_spending_usd',
  ],
  keysOf: (row) => [brandOf(row), genericOf(row), fullNameOf(brandOf(row), genericOf(row))],
};

interface PartDDrugYear {
  brand: string;
  generic: string;
  year: number;
  spendingUsd: number | null;
  manufacturers: string[];
}

/**
 * Finds a drug's rows for the newest benefit year CMS published. A brand name wins over
 * a generic name; a generic name returns every brand that contains it.
 */
export function selectLatestPartDDrugYear(
  rows: RawDossierRow[],
  key: string
): { matchedBy: 'brand' | 'generic'; name: string; drugs: PartDDrugYear[] } | null {
  const wanted = key.trim().toLowerCase();
  if (!wanted) return null;
  const parsed = rows.map((row) => ({
    row,
    brand: brandOf(row),
    generic: genericOf(row),
    year: asOptionalNumber(row.benefit_year) ?? 0,
  }));
  const brandMatches = parsed.filter(
    ({ brand, generic }) =>
      brand.toLowerCase() === wanted || fullNameOf(brand, generic).toLowerCase() === wanted
  );
  const matches = brandMatches.length
    ? brandMatches
    : parsed.filter(({ generic }) => generic.toLowerCase() === wanted);
  if (matches.length === 0) return null;

  const latestYear = Math.max(...matches.map((m) => m.year));
  const latest = matches.filter((m) => m.year === latestYear);
  const drugs = latest
    .filter(({ row }) => s(row.aggregation_level) === 'all_manufacturers')
    .map(({ row, brand, generic, year }) => ({
      brand,
      generic,
      year,
      spendingUsd: asOptionalNumber(row.total_spending_usd),
      manufacturers: latest
        .filter(
          (m) =>
            s(m.row.aggregation_level) === 'manufacturer' &&
            m.brand === brand &&
            m.generic === generic
        )
        .map((m) => normalizeDisplayName(s(m.row.manufacturer_name)))
        .filter(Boolean)
        .sort(),
    }))
    .sort((a, b) => (b.spendingUsd ?? -1) - (a.spendingUsd ?? -1));
  if (drugs.length === 0) return null;
  return brandMatches.length
    ? { matchedBy: 'brand', name: drugs[0].brand, drugs }
    : { matchedBy: 'generic', name: drugs[0].generic, drugs };
}

function formatManufacturerList(manufacturers: string[]): string {
  if (manufacturers.length === 0) return NOT_REPORTED;
  const shown = manufacturers.slice(0, MAX_LISTED_MANUFACTURERS).join(', ');
  const hidden = manufacturers.length - MAX_LISTED_MANUFACTURERS;
  return hidden > 0 ? `${shown} and ${hidden.toLocaleString('en-US')} more` : shown;
}

export function transformPartDDrugDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  rows: RawDossierRow[],
  coverage?: CoverageState
): LiveArchetypeDossier | null {
  const match = selectLatestPartDDrugYear(rows, key);
  if (!match) return null;
  const { name, drugs, matchedBy } = match;
  const single = drugs.length === 1 ? drugs[0] : undefined;
  const year = drugs[0].year;
  const yearLabel = year > 0 ? String(year) : '';
  const title = single?.generic ? `${single.brand} (${single.generic})` : name;
  const manufacturers = Array.from(new Set(drugs.flatMap((d) => d.manufacturers)));
  // CMS gives one all-manufacturers row per product, so products add up without overlap.
  const totalUsd = drugs.every((d) => d.spendingUsd !== null)
    ? drugs.reduce((sum, d) => sum + (d.spendingUsd ?? 0), 0)
    : null;
  const spending = totalUsd === null ? NOT_REPORTED : formatUsdCompact(totalUsd);
  const productNote = single
    ? ''
    : ` across ${drugs.length.toLocaleString('en-US')} products listed under this name`;

  return {
    key: matchedBy === 'brand' ? drugs[0].brand : name,
    title,
    archetype: 'atlas-concept',
    archetypeLabel: 'Medicare Part D drug',
    engineGroup: spec.engineGroup,
    subtitle: ['Medicare Part D drug', yearLabel ? `Benefit year ${yearLabel}` : '']
      .filter(Boolean)
      .join(' · '),
    plainSummary:
      totalUsd === null
        ? `${title} appears in Medicare Part D drug records${productNote}${yearLabel ? ` for ${yearLabel}` : ''}.`
        : `Total Medicare Part D spending on ${title} was ${spending}${productNote}${yearLabel ? ` in ${yearLabel}, the newest year published` : ''}.`,
    whyItMatters: '',
    catalogSources: ['spicygov'],
    servingTable: 'cms_part_d_drug_spending',
    rollupMode,
    supportsParentRollup: false,
    conflictCount: 0,
    identifiersHeading: 'CMS Part D drug record',
    identifiers: [
      ...(single ? [{ label: 'Brand name', value: single.brand, system: 'plain' }] : []),
      ...(drugs[0].generic && (single || matchedBy === 'generic')
        ? [{ label: 'Generic name', value: drugs[0].generic, system: 'plain' }]
        : []),
      ...(manufacturers.length === 1
        ? [{ label: 'Manufacturer', value: manufacturers[0], system: 'plain' }]
        : []),
    ],
    stats: [
      {
        label: 'Medicare Part D spending',
        value: spending,
        ...(totalUsd !== null ? { numericValue: totalUsd, unitKind: 'usd' as const } : {}),
        ...(yearLabel ? { periodLabel: yearLabel } : {}),
        plainNote: `Total Part D spending from all manufacturers${productNote}.`,
        stafferNote: 'sum(cms_part_d_drug_spending.total_spending_usd), all_manufacturers rows.',
      },
      ...(single
        ? []
        : [
            {
              label: 'Products reported',
              value: drugs.length.toLocaleString('en-US'),
              targetSectionId: 'part-d-drug-summary',
              plainNote: 'Separate products CMS lists under this name.',
              stafferNote: 'cms_part_d_drug_spending rows (all_manufacturers).',
            },
          ]),
      ...(yearLabel
        ? [
            {
              label: 'Benefit year',
              value: yearLabel,
              plainNote: 'Newest benefit year CMS has published for this drug.',
              stafferNote: 'max(cms_part_d_drug_spending.benefit_year).',
            },
          ]
        : []),
      ...(manufacturers.length > 0
        ? [
            {
              label: 'Companies making it',
              value: manufacturers.length.toLocaleString('en-US'),
              targetSectionId: 'part-d-drug-summary',
              plainNote: 'Companies CMS lists as making this drug.',
              stafferNote: 'cms_part_d_drug_spending.manufacturer_name.',
            },
          ]
        : []),
    ],
    relationships: [],
    tables: [
      {
        id: 'part-d-drug-summary',
        title: 'Medicare Part D spending',
        subtitle:
          'Spending across all manufacturers, as published by the Centers for Medicare & Medicaid Services (CMS).',
        sourceTable: 'cms_part_d_drug_spending',
        ...(coverage ? { coverage } : {}),
        columns: [
          { key: 'brand', label: 'Brand name' },
          { key: 'generic', label: 'Generic name' },
          { key: 'manufacturer', label: 'Manufacturers' },
          { key: 'year', label: 'Year', mono: true },
          { key: 'spending', label: 'Total spending', align: 'right', mono: true },
        ],
        rows: drugs.map((drug, idx) => ({
          id: `drug-${idx}`,
          cells: {
            brand: drug.brand,
            generic: drug.generic || '—',
            manufacturer: formatManufacturerList(drug.manufacturers),
            year: drug.year > 0 ? String(drug.year) : '—',
            spending: drug.spendingUsd === null ? NOT_REPORTED : formatUsdCompact(drug.spendingUsd),
          },
          sortValues: reportedAmounts({ spending: drug.spendingUsd }),
          cellDestinations: {
            brand: {
              kind: 'dashboard',
              insightId: 'medicare-medicaid-drugs',
              label: `Inspect ${drug.brand} in Healthcare and drug spending`,
              explorer: { query: drug.brand },
            },
          },
        })),
      },
    ],
    ddkTables: [
      {
        tableName: 'cms_part_d_drug_spending',
        plainRole: 'CMS Medicare Part D prescription drug spending',
        whereSql: `${matchedBy === 'brand' ? 'brand_name' : 'generic_name'} ILIKE '${name.replaceAll("'", "''")}'`,
      },
    ],
  };
}

export async function buildPartDDrugDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const slice = await readFiledRows(DRUG_SPENDING, [key]);
  requireReadableSource(slice, 'Medicare Part D drug spending');
  return transformPartDDrugDossier(spec, key, rollupMode, slice.rows, slice.coverage);
}
