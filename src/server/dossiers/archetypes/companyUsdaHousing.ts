/** USDA Section 515 and 514 rural affordable housing properties matched by corporate borrower or manager name. */
import type { CoverageState } from '../../../types/coverage.ts';
import type { DdkTableRef } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { asOptionalNumber as optNum, asString as s, isPlaceholderEntityKey } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { US_STATE_BY_ABBR } from '../../../utils/districtParser.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { kindKey, type FiledTable } from '../../core/lookupFiles.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import { readFiledRows } from '../keyedReads.ts';
import { normalizeLegalName } from './legalNames.ts';

const MAX_ROWS_SHOWN = 30;
const SECTION_ID = 'corp-usda-rd-housing';

function cleanUsdaHousingOrgName(raw: unknown): string {
  const trimmed = s(raw);
  return trimmed && !isPlaceholderEntityKey(trimmed) ? trimmed : '';
}

function housingCompanyKeys(row: Record<string, unknown>): string[] {
  const keys: string[] = [];
  const borrower = row.borrower_is_organization === true ? cleanUsdaHousingOrgName(row.borrower_name) : '';
  const manager = row.management_agent_redacted_pii === false ? cleanUsdaHousingOrgName(row.management_agent_name) : '';
  if (borrower) {
    const key = kindKey('org', normalizeLegalName(borrower));
    if (key) keys.push(key);
  }
  if (manager) {
    const key = kindKey('org', normalizeLegalName(manager));
    if (key) keys.push(key);
  }
  return [...new Set(keys)];
}

export const USDA_RD_HOUSING_BY_COMPANY: FiledTable = {
  table: 'usda_rd_mfh_active_projects',
  keyColumn: 'company-name',
  optional: true,
  columns: [
    'project_mfis_id', 'snapshot_date', 'county_fips', 'state_abbr', 'county_name',
    'city', 'project_name', 'borrower_id', 'borrower_name', 'borrower_is_organization',
    'management_agent_name', 'management_agent_redacted_pii', 'program_type',
    'profit_type_code', 'total_units', 'rental_assistance_units',
    'has_stacked_lihtc', 'is_unstacked_profit_motivated',
  ],
  keysOf: housingCompanyKeys,
  rowsPerFile: 80,
};

export interface CompanyUsdaHousingSection {
  tables: DataTableSection[];
  stats: KeyStat[];
  ddkTables: DdkTableRef[];
}

function isCorporateHousingRow(row: RawDossierRow): boolean {
  const orgBorrower = row.borrower_is_organization === true && Boolean(cleanUsdaHousingOrgName(row.borrower_name));
  const orgManager = row.management_agent_redacted_pii === false && Boolean(cleanUsdaHousingOrgName(row.management_agent_name));
  return orgBorrower || orgManager;
}

function formatHousingProgram(raw: unknown): string {
  const code = s(raw);
  return code === '515' || code === '514' || code === '516' ? `Section ${code}` : code || 'Not reported';
}

function describeHousingRole(row: RawDossierRow, normalizedTarget: string): string {
  const borrower = row.borrower_is_organization === true ? cleanUsdaHousingOrgName(row.borrower_name) : '';
  const manager = row.management_agent_redacted_pii === false ? cleanUsdaHousingOrgName(row.management_agent_name) : '';
  const isBorrower = Boolean(borrower) && (!normalizedTarget || normalizeLegalName(borrower) === normalizedTarget);
  const isManager = Boolean(manager) && (!normalizedTarget || normalizeLegalName(manager) === normalizedTarget);
  if (isBorrower && isManager) return 'Borrower and manager';
  if (isBorrower) return 'Borrower';
  if (isManager) return 'Management agent';
  return 'Listed organization';
}

function describeHousingStatus(row: RawDossierRow): string {
  if (row.is_unstacked_profit_motivated === true) return 'Unstacked profit-motivated';
  if (row.has_stacked_lihtc === true) return 'Stacked LIHTC';
  return s(row.profit_type_code) || 'Not reported';
}

export function buildCompanyUsdaHousing(
  rows: readonly RawDossierRow[],
  coverage?: CoverageState,
  companyName = ''
): CompanyUsdaHousingSection | undefined {
  const eligible = rows
    .filter(isCorporateHousingRow)
    .sort((a, b) => (optNum(b.total_units) ?? -1) - (optNum(a.total_units) ?? -1) || s(a.project_name).localeCompare(s(b.project_name)));
  if (eligible.length === 0) return undefined;
  const target = companyName ? normalizeLegalName(companyName) : '';
  const totalUnits = eligible.reduce((sum, r) => sum + (optNum(r.total_units) ?? 0), 0);
  const shown = eligible.length > MAX_ROWS_SHOWN ? `Showing the ${MAX_ROWS_SHOWN} largest of ${eligible.length.toLocaleString('en-US')} properties. ` : '';
  return {
    tables: [{
      id: SECTION_ID,
      title: 'USDA rural affordable housing properties',
      subtitle: 'Active USDA Rural Development Section 515 and 514 multifamily housing properties listing a corporate borrower or management agent with this name.',
      sourceTable: USDA_RD_HOUSING_BY_COMPANY.table,
      totalMatches: eligible.length,
      scopeNote: `${shown}Matched by normalized organization name because USDA housing files do not include SEC or SAM company IDs. Properties held under another spelling, a subsidiary or an individual’s name are excluded, and personal management names are withheld for privacy.`,
      ...(coverage ? { coverage } : {}),
      columns: [
        { key: 'property', label: 'Property' }, { key: 'location', label: 'Location' },
        { key: 'program', label: 'Program', mono: true }, { key: 'role', label: 'Listed role' },
        { key: 'units', label: 'Units', align: 'right', mono: true },
        { key: 'raUnits', label: 'Units authorized for rental assistance', align: 'right', mono: true },
        { key: 'status', label: 'Financing status' },
      ],
      rows: eligible.slice(0, MAX_ROWS_SHOWN).map((r, idx) => {
        const stateAbbr = s(r.state_abbr).toUpperCase();
        const units = optNum(r.total_units);
        const raUnits = optNum(r.rental_assistance_units);
        const location = [normalizeDisplayName(s(r.city)), stateAbbr].filter(Boolean).join(', ') || 'Not reported';
        return {
          id: `usda-rd-${s(r.project_mfis_id) || idx}`,
          cells: {
            property: normalizeDisplayName(s(r.project_name)) || 'Not named',
            location, program: formatHousingProgram(r.program_type), role: describeHousingRole(r, target),
            units: units === null ? 'Not reported' : Math.round(units).toLocaleString('en-US'),
            raUnits: raUnits === null ? 'Not reported' : Math.round(raUnits).toLocaleString('en-US'),
            status: describeHousingStatus(r),
          },
          cellDestinations: US_STATE_BY_ABBR[stateAbbr]
            ? { location: { kind: 'archetype' as const, archetype: 'place-district' as const, key: stateAbbr } }
            : undefined,
        };
      }),
    }],
    stats: [{
      key: 'usda-rd-housing',
      label: 'USDA rural housing properties',
      value: countOf(eligible.length, 'property', 'properties'),
      unit: totalUnits > 0 ? `${Math.round(totalUnits).toLocaleString('en-US')} units` : undefined,
      scopeNote: 'Section 515 and 514, matched by name',
      targetSectionId: SECTION_ID,
      plainNote: 'Active USDA rural rental and farmworker housing properties listing this corporate borrower or management agent.',
      stafferNote: 'usda_rd_mfh_active_projects by normalized corporate borrower or non-redacted corporate management agent name.',
    }],
    ddkTables: [{
      tableName: USDA_RD_HOUSING_BY_COMPANY.table,
      plainRole: 'USDA Section 515 and 514 rural multifamily housing properties, matched by name',
    }],
  };
}

export async function readCompanyUsdaHousing(name: string): Promise<CompanyUsdaHousingSection | undefined> {
  const clean = cleanUsdaHousingOrgName(name);
  const key = clean ? kindKey('org', normalizeLegalName(clean)) : '';
  if (!key) return undefined;
  const { rows, coverage } = await readFiledRows(USDA_RD_HOUSING_BY_COMPANY, [key]);
  return buildCompanyUsdaHousing(rows, coverage, clean);
}
