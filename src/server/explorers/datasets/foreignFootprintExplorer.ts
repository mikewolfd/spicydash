import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import {
  parseExplorerDateKey,
  readExplorerSliceRows,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { titleCaseOrg } from '../../insights/core/coreTypes.ts';
import { countryName } from '../../placeNames.ts';
import { NOT_REPORTED, fmtReportedUsd } from '../../reportedText.ts';

export const FOREIGN_TABS: DashboardExplorerTab[] = [
  { id: 'fara', label: 'Foreign clients (FARA)', sourceTable: 'fara_foreign_principals' },
  { id: 'lda', label: 'Foreign ties in lobbying reports', sourceTable: 'lobbying_foreign_entities' },
];

export function transformLdaForeignEntityRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.name))
    .sort((a, b) => (asOptionalNumber(b.contribution) ?? -1) - (asOptionalNumber(a.contribution) ?? -1))
    .map((r, i) => {
      const country = s(r.country_display || r.country)
        ? normalizeDisplayName(s(r.country_display || r.country))
        : NOT_REPORTED;
      const ownership = asOptionalNumber(r.ownership_percentage);
      const entityName = titleCaseOrg(s(r.name));
      const uuid = s(r.filing_uuid);
      return {
        id: `lda-fe-${i}`,
        _filterVal: country,
        cells: {
          entity: entityName,
          country,
          contribution: fmtReportedUsd(r.contribution),
          ownership: ownership === null ? NOT_REPORTED : `${ownership}%`,
          filing: uuid ? 'View LDA filing' : NOT_REPORTED,
        },
        cellDestinations: {
          entity: { kind: 'search', query: entityName },
        },
        cellHrefs: uuid
          ? {
              filing: {
                url: `https://lda.senate.gov/filings/public/filing/${encodeURIComponent(uuid)}/print/`,
                label: 'Open official Senate LDA filing',
                external: true,
              },
            }
          : undefined,
        sortValues: reportedSortValues({
          contribution: asOptionalNumber(r.contribution),
          ownership,
        }),
      };
    });
}

export function transformFaraPrincipalExplorerRows(
  fpRows: Record<string, unknown>[],
  regRows: Record<string, unknown>[]
): ExplorerRow[] {
  const regMap = new Map<string, string>();
  for (const r of regRows) {
    const rn = s(r.registration_number);
    if (rn && s(r.registrant_name)) regMap.set(rn, titleCaseOrg(s(r.registrant_name)));
  }
  return fpRows
    .filter((r) => s(r.principal_name))
    .sort((a, b) => {
      const aEnded = s(a.termination_date) ? 1 : 0;
      const bEnded = s(b.termination_date) ? 1 : 0;
      if (aEnded !== bEnded) return aEnded - bEnded;
      return parseExplorerDateKey(b.registration_date).localeCompare(
        parseExplorerDateKey(a.registration_date)
      );
    })
    .map((r, i) => {
      const regNum = s(r.registration_number);
      const principalNameRaw = s(r.principal_name);
      const country = s(r.country) ? countryName(s(r.country)) : NOT_REPORTED;
      const status = s(r.termination_date) ? 'Ended' : 'No end date reported';
      const regIso = parseExplorerDateKey(r.registration_date);
      const endIso = parseExplorerDateKey(r.termination_date);
      const principalKey = principalNameRaw ? `${regNum}::${principalNameRaw}` : regNum;
      return {
        id: `fara-fp-${regNum}-${i}`,
        _filterVal: country,
        cells: {
          principal: principalNameRaw ? titleCaseOrg(principalNameRaw) : NOT_REPORTED,
          country,
          registrant: regMap.get(regNum) || NOT_REPORTED,
          regNum: regNum || NOT_REPORTED,
          registered: regIso || NOT_REPORTED,
          status: endIso ? `${status} ${endIso}` : status,
        },
        cellDestinations: regNum
          ? { principal: { kind: 'archetype', archetype: 'foreign-principal', key: principalKey } }
          : undefined,
        cellHrefs: /^\d+$/.test(regNum)
          ? {
              regNum: {
                url: `https://efile.fara.gov/ords/fara/f?p=1381:200:0::NO:RP,200:P200_REG_NUMBER:${encodeURIComponent(regNum)}`,
                label: `Open DOJ FARA registration ${regNum} (Exhibit A/B filings)`,
                external: true,
              },
            }
          : undefined,
        sortValues: reportedSortValues({ registered: regIso, status: endIso }),
      };
    });
}

export async function loadForeignFootprintExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = FOREIGN_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'fara';

  if (activeTab === 'lda') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'lobbying_foreign_entities',
      ['filing_uuid', 'name', 'country_display', 'country', 'contribution', 'ownership_percentage'],
      2000,
      3000
    );
    const rows = transformLdaForeignEntityRows(raw);
    return {
      title: 'Agents of foreign governments and companies',
      subtitle: 'Foreign owners, funders and affiliates named in Senate lobbying reports, and what each put toward the lobbying.',
      searchPlaceholder: 'Search foreign company or country…',
      sourceTable: 'lobbying_foreign_entities',
      tabs: FOREIGN_TABS,
      activeTab,
      filterLabel: 'Country',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
      sourceTotalRows: ctx.tableCount('lobbying_foreign_entities'),
      scannedRows: raw.length,
      columns: [
        { key: 'entity', label: 'Foreign entity' },
        { key: 'country', label: 'Country', officialIdType: 'country' },
        { key: 'contribution', label: 'Contribution', align: 'right', mono: true },
        { key: 'ownership', label: 'Ownership share', align: 'right', mono: true },
        { key: 'filing', label: 'Senate filing' },
      ],
      rows,
    };
  }

  const [fpRows, regRows] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'fara_foreign_principals',
      ['registration_number', 'principal_name', 'country', 'registration_date', 'termination_date', 'relationship_status'],
      3500,
      5000
    ),
    readExplorerSliceRows(
      ctx.manifest,
      'fara_registrants',
      ['registration_number', 'registrant_name'],
      7200,
      7500
    ),
  ]);
  const rows = transformFaraPrincipalExplorerRows(fpRows, regRows);
  return {
    title: 'Agents of foreign governments and companies',
    subtitle: 'Foreign governments, parties and companies, and the U.S. agents registered to represent them. Entries with no end date reported come first.',
    searchPlaceholder: 'Search foreign client, country, or U.S. lobbying firm…',
    sourceTable: 'fara_foreign_principals',
    tabs: FOREIGN_TABS,
    activeTab,
    filterLabel: 'Country',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
    sourceTotalRows: ctx.tableCount('fara_foreign_principals'),
    scannedRows: fpRows.length,
    columns: [
      { key: 'principal', label: 'Foreign client' },
      { key: 'country', label: 'Country', officialIdType: 'country' },
      { key: 'registrant', label: 'U.S. registrant' },
      { key: 'regNum', label: 'Registration number', mono: true },
      { key: 'registered', label: 'Registered', mono: true },
      { key: 'status', label: 'Status' },
    ],
    rows,
  };
}
