import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { warnEmpty } from '../../logger.ts';
import {
  fmtExplorerUsd,
  parseExplorerDateKey,
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

const FOREIGN_TABS: DashboardExplorerTab[] = [
  { id: 'fara', label: 'DOJ FARA foreign principals', sourceTable: 'fara_foreign_principals' },
  { id: 'lda', label: 'Foreign entities in Senate LDA', sourceTable: 'lobbying_foreign_entities' },
];

export function transformLdaForeignEntityRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.name))
    .sort((a, b) => n(b.contribution) - n(a.contribution))
    .map((r, i) => {
      const country = normalizeDisplayName(s(r.country_display || r.country, 'Foreign'));
      const contrib = n(r.contribution);
      const entityName = normalizeDisplayName(s(r.name));
      const uuid = s(r.filing_uuid);
      return {
        id: `lda-fe-${i}`,
        _filterVal: country,
        cells: {
          entity: entityName,
          country,
          contribution: fmtExplorerUsd(contrib),
          ownership: n(r.ownership_percentage) > 0 ? `${n(r.ownership_percentage)}%` : '—',
          filing: uuid ? 'View LDA filing' : '—',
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
        sortValues: { contribution: contrib, ownership: n(r.ownership_percentage) },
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
    if (rn) regMap.set(rn, normalizeDisplayName(s(r.registrant_name)));
  }
  return fpRows
    .filter((r) => s(r.principal_name))
    .sort((a, b) => {
      const aActive = s(a.termination_date) ? 0 : 1;
      const bActive = s(b.termination_date) ? 0 : 1;
      if (bActive !== aActive) return bActive - aActive;
      return parseExplorerDateKey(b.registration_date).localeCompare(
        parseExplorerDateKey(a.registration_date)
      );
    })
    .map((r, i) => {
      const regNum = s(r.registration_number);
      const principalNameRaw = s(r.principal_name);
      const country = normalizeDisplayName(s(r.country, 'Unspecified'));
      const status = s(r.termination_date) ? 'Terminated' : 'No termination reported';
      const regIso =
        parseExplorerDateKey(r.registration_date) || s(r.registration_date).slice(0, 10) || '—';
      const principalKey = principalNameRaw ? `${regNum}::${principalNameRaw}` : regNum;
      return {
        id: `fara-fp-${regNum}-${i}`,
        _filterVal: country,
        cells: {
          principal: normalizeDisplayName(principalNameRaw),
          country,
          registrant: regMap.get(regNum) || `Registration ${regNum}`,
          regNum: regNum || '—',
          registered: regIso,
          status,
        },
        cellDestinations: regNum
          ? { principal: { kind: 'archetype', archetype: 'foreign-principal', key: principalKey } }
          : undefined,
        sortValues: { registered: regIso },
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
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformLdaForeignEntityRows(raw);
    return {
      title: 'Explore foreign agent registrations (FARA and LDA)',
      subtitle: 'Foreign parent companies and affiliates disclosed on domestic Senate lobbying filings.',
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
        { key: 'country', label: 'Country' },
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
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
    readExplorerSliceRows(
      ctx.manifest,
      'fara_registrants',
      ['registration_number', 'registrant_name'],
      7200,
      7500
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
  ]);
  const rows = transformFaraPrincipalExplorerRows(fpRows, regRows);
  return {
    title: 'Explore foreign agent registrations (FARA and LDA)',
    subtitle: 'DOJ Foreign Agents Registration Act principals joined with registered U.S. agents (registrations without a termination date sorted first).',
    searchPlaceholder: 'Search foreign principal, country, or U.S. lobbying firm…',
    sourceTable: 'fara_foreign_principals',
    tabs: FOREIGN_TABS,
    activeTab,
    filterLabel: 'Country',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
    sourceTotalRows: ctx.tableCount('fara_foreign_principals'),
    scannedRows: fpRows.length,
    columns: [
      { key: 'principal', label: 'Foreign principal' },
      { key: 'country', label: 'Country' },
      { key: 'registrant', label: 'U.S. registrant' },
      { key: 'regNum', label: 'Registration number', mono: true },
      { key: 'registered', label: 'Registered', mono: true },
      { key: 'status', label: 'Status' },
    ],
    rows,
  };
}
