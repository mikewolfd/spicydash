import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatInvertedDepartmentName,
} from '../../../utils/civicLabelFormatters.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { normalizeCongressionalDistrictKey } from '../../../utils/districtParser.ts';
import { warnEmpty, warnNull } from '../../logger.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  parseExplorerDateKey,
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerMultiCatalogData,
  type ExplorerRow,
} from '../explorerCore.ts';

const CONTRACTING_TABS: DashboardExplorerTab[] = [
  { id: 'leases', label: 'GSA leased buildings', sourceTable: 'gsa_iolp_leases' },
  { id: 'exclusions', label: 'SAM.gov exclusions', sourceTable: 'sam_exclusion_observations' },
  { id: 'opportunities', label: 'SAM.gov opportunities', sourceTable: 'sam_opportunity_observations' },
  { id: 'awards', label: 'USAspending awards', sourceTable: 'usaspending_awards' },
];

const CGAC_AGENCY_NAMES: Record<string, string> = {
  '012': 'Department of Agriculture',
  '013': 'Department of Commerce',
  '014': 'Department of the Interior',
  '015': 'Department of Justice',
  '016': 'Department of Labor',
  '017': 'Department of the Navy',
  '019': 'Department of State',
  '020': 'Department of the Treasury',
  '021': 'Department of the Army',
  '024': 'Office of Personnel Management',
  '027': 'Federal Communications Commission',
  '028': 'Social Security Administration',
  '036': 'Department of Veterans Affairs',
  '047': 'General Services Administration',
  '049': 'National Science Foundation',
  '057': 'Department of the Air Force',
  '068': 'Environmental Protection Agency',
  '069': 'Department of Transportation',
  '070': 'Department of Homeland Security',
  '072': 'U.S. Agency for International Development',
  '073': 'Small Business Administration',
  '075': 'Department of Health and Human Services',
  '080': 'National Aeronautics and Space Administration',
  '086': 'Department of Housing and Urban Development',
  '089': 'Department of Energy',
  '091': 'Department of Education',
  '097': 'Department of Defense',
  '513': 'Denali Commission',
};

export function transformSamExclusionRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .map((r, i) => {
      const name = normalizeDisplayName(
        s(r.name_raw) || `${s(r.first_name_raw)} ${s(r.last_name_raw)}`.trim()
      );
      const cls = s(r.classification_raw, 'Organization');
      const uei = s(r.uei);
      return {
        id: `sam-ex-${s(r.native_id) || i}`,
        _filterVal: cls,
        cells: {
          name: name || 'Unnamed record',
          classification: cls,
          uei: uei || '—',
          snapshot: s(r.snapshot_date).slice(0, 10) || '—',
        },
        cellHrefs: uei
          ? {
              uei: {
                url: `https://sam.gov/search/?index=ex&q=${encodeURIComponent(uei)}`,
                label: `Verify UEI ${uei} on SAM.gov`,
                external: true,
              },
            }
          : undefined,
      };
    })
    .filter((r) => r.cells.name !== 'Unnamed record');
}

export function transformSamOpportunityRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.title_raw))
    .sort((a, b) =>
      parseExplorerDateKey(b.posted_date_raw).localeCompare(
        parseExplorerDateKey(a.posted_date_raw)
      )
    )
    .map((r, i) => {
      const dept = formatInvertedDepartmentName(s(r.department_raw || r.sub_tier_raw));
      const sol = s(r.solicitation_number);
      const posted =
        parseExplorerDateKey(r.posted_date_raw) || s(r.posted_date_raw).slice(0, 10) || '—';
      return {
        id: `sam-opp-${s(r.native_id) || i}`,
        _filterVal: dept || 'Other',
        cells: {
          title: normalizeDisplayName(s(r.title_raw)),
          department: dept || 'Federal agency',
          solicitation: sol || '—',
          posted,
        },
        cellSubtext: s(r.office_raw)
          ? { department: formatInvertedDepartmentName(s(r.office_raw)) }
          : undefined,
        cellHrefs: sol
          ? {
              solicitation: {
                url: `https://sam.gov/search/?index=opp&q=${encodeURIComponent(sol)}`,
                label: `Search ${sol} on SAM.gov`,
                external: true,
              },
            }
          : undefined,
        sortValues: { posted },
      };
    });
}

export function transformUsaspendingAwardRows(
  raw: Record<string, unknown>[],
  agencies: ExplorerMultiCatalogData['agencies'] = []
): ExplorerRow[] {
  const agencyByName = new Map<string, { name: string; key: string }>();
  for (const ag of agencies) {
    const k = ag.resource_iri || ag.name;
    agencyByName.set(ag.name.toLowerCase(), { name: ag.name, key: k });
    if (ag.short_name) agencyByName.set(ag.short_name.toLowerCase(), { name: ag.name, key: k });
  }
  const agencyByCgac = new Map<string, { name: string; key: string }>();
  for (const [cgac, name] of Object.entries(CGAC_AGENCY_NAMES)) {
    const hit = agencyByName.get(name.toLowerCase());
    const entry = { name: hit?.name || name, key: hit?.key || name };
    agencyByCgac.set(cgac, entry);
    agencyByCgac.set(String(Number(cgac)), entry);
  }
  return raw
    .sort((a, b) => Math.abs(n(b.federal_action_obligation)) - Math.abs(n(a.federal_action_obligation)))
    .map((r, i) => {
      const agCode = s(r.awarding_agency_code);
      const agHit = agencyByCgac.get(agCode) || agencyByCgac.get(agCode.padStart(3, '0'));
      const agencyLabel = agHit?.name || (agCode ? `Federal agency (CGAC ${agCode})` : 'Federal agency');
      const amt = n(r.federal_action_obligation);
      const recip = normalizeDisplayName(s(r.recipient_name, 'Recipient'));
      const uei = s(r.recipient_uei);
      const state = s(r.recipient_state_code).toUpperCase();
      return {
        id: `usa-aw-${s(r.award_key) || i}-${i}`,
        _filterVal: agencyLabel,
        cells: {
          recipient: recip,
          agency: agencyLabel,
          type: normalizeDisplayName(s(r.award_family, 'Assistance')),
          amount: amt !== 0 ? (amt < 0 ? `-${formatUsdCompact(Math.abs(amt))}` : formatUsdCompact(amt)) : '—',
          date: s(r.action_date).slice(0, 10) || (s(r.fiscal_year) ? `FY ${s(r.fiscal_year)}` : '—'),
        },
        cellSubtext: [state, uei ? `UEI ${uei}` : ''].filter(Boolean).length
          ? { recipient: [state, uei ? `UEI ${uei}` : ''].filter(Boolean).join(' · ') }
          : undefined,
        cellDestinations: {
          ...(agHit ? { agency: { kind: 'archetype', archetype: 'federal-agency', key: agHit.key } } : {}),
          recipient: { kind: 'search', query: recip },
        },
        sortValues: { amount: amt, date: s(r.action_date) },
      };
    });
}

export function transformGsaLeaseRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .sort((a, b) => n(b.rentable_square_feet_raw) - n(a.rentable_square_feet_raw))
    .map((r, i) => {
      const st = s(r.state).toUpperCase();
      const sqft = n(r.rentable_square_feet_raw);
      const dist = s(r.congressional_district);
      const normDist = dist && st ? normalizeCongressionalDistrictKey(st, dist) : null;
      return {
        id: `gsa-lease-${s(r.location_code) || i}`,
        _filterVal: st || 'Other',
        cells: {
          asset: normalizeDisplayName(s(r.asset_name || r.street_address || r.location_code)),
          location: [normalizeDisplayName(s(r.city)), st, s(r.zip_code)].filter(Boolean).join(', '),
          type: normalizeDisplayName(s(r.asset_type, 'Office lease')),
          sqft: sqft > 0 ? `${Math.round(sqft).toLocaleString('en-US')} sq ft` : '—',
          district: normDist ? normDist.display : dist ? `${st}-${dist}` : '—',
        },
        cellSubtext: s(r.street_address)
          ? { asset: normalizeDisplayName(s(r.street_address)) }
          : undefined,
        cellDestinations: normDist
          ? { district: { kind: 'archetype', archetype: 'place-district', key: normDist.key } }
          : undefined,
        sortValues: { sqft },
      };
    });
}

export async function loadContractingAtlasExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = CONTRACTING_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'leases';

  if (activeTab === 'exclusions') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'sam_exclusion_observations',
      ['native_id', 'name_raw', 'first_name_raw', 'last_name_raw', 'classification_raw', 'uei', 'snapshot_date'],
      1500,
      2500
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformSamExclusionRows(raw);
    return {
      title: 'Explore federal awards, exclusions, and GSA leases',
      subtitle: 'Organizations and individuals listed on the federal SAM.gov exclusion and debarment register.',
      searchPlaceholder: 'Search excluded firm, person, or UEI…',
      sourceTable: 'sam_exclusion_observations',
      tabs: CONTRACTING_TABS,
      activeTab,
      filterLabel: 'Classification',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('sam_exclusion_observations'),
      scannedRows: raw.length,
      columns: [
        { key: 'name', label: 'Excluded name or firm' },
        { key: 'classification', label: 'Classification' },
        { key: 'uei', label: 'SAM.gov UEI', mono: true },
        { key: 'snapshot', label: 'Snapshot date', mono: true },
      ],
      rows,
    };
  }

  if (activeTab === 'opportunities') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'sam_opportunity_observations',
      ['native_id', 'title_raw', 'solicitation_number', 'department_raw', 'sub_tier_raw', 'office_raw', 'posted_date_raw'],
      2000,
      3000
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformSamOpportunityRows(raw);
    return {
      title: 'Explore federal awards, exclusions, and GSA leases',
      subtitle: 'Federal contract solicitations and procurement opportunities posted to SAM.gov.',
      searchPlaceholder: 'Search solicitation title, agency, or solicitation number…',
      sourceTable: 'sam_opportunity_observations',
      tabs: CONTRACTING_TABS,
      activeTab,
      filterLabel: 'Department',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('sam_opportunity_observations'),
      scannedRows: raw.length,
      columns: [
        { key: 'title', label: 'Opportunity title' },
        { key: 'department', label: 'Department or office' },
        { key: 'solicitation', label: 'Solicitation number', mono: true },
        { key: 'posted', label: 'Posted', mono: true },
      ],
      rows,
    };
  }

  if (activeTab === 'awards') {
    const [raw, multi] = await Promise.all([
      readExplorerSliceRows(
        ctx.manifest,
        'usaspending_transactions',
        [
          'recipient_name',
          'recipient_uei',
          'recipient_state_code',
          'awarding_agency_code',
          'award_family',
          'fiscal_year',
          'federal_action_obligation',
          'action_date',
          'award_key',
        ],
        1500,
        2500
      ).catch(warnEmpty('dashboardExplorer', 'slice')),
      getMultiCatalogData().catch(warnNull('dashboardExplorer', 'multiCatalogData')),
    ]);
    const rows = transformUsaspendingAwardRows(raw, multi?.agencies ?? []);
    return {
      title: 'Explore federal awards, exclusions, and GSA leases',
      subtitle: 'Federal assistance award transactions and obligations tracked in USAspending.',
      searchPlaceholder: 'Search recipient, agency, UEI, or state…',
      sourceTable: 'usaspending_transactions',
      tabs: CONTRACTING_TABS,
      activeTab,
      filterLabel: 'Awarding agency',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('usaspending_transactions'),
      scannedRows: raw.length,
      columns: [
        { key: 'recipient', label: 'Recipient' },
        { key: 'agency', label: 'Awarding agency' },
        { key: 'type', label: 'Award family' },
        { key: 'amount', label: 'Obligated', align: 'right', mono: true },
        { key: 'date', label: 'Action date', mono: true },
      ],
      rows,
    };
  }

  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'gsa_iolp_leases',
    ['location_code', 'asset_name', 'street_address', 'city', 'state', 'zip_code', 'rentable_square_feet_raw', 'congressional_district', 'asset_type'],
    2500,
    4000
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformGsaLeaseRows(raw);
  return {
    title: 'Explore federal awards, exclusions, and GSA leases',
    subtitle: 'Federal leased properties tracked in the GSA Inventory of Owned and Leased Properties (IOLP).',
    searchPlaceholder: 'Search building name, city, state, or ZIP code…',
    sourceTable: 'gsa_iolp_leases',
    tabs: CONTRACTING_TABS,
    activeTab,
    filterLabel: 'State',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 25),
    sourceTotalRows: ctx.tableCount('gsa_iolp_leases'),
    scannedRows: raw.length,
    columns: [
      { key: 'asset', label: 'Facility or address' },
      { key: 'location', label: 'City and state' },
      { key: 'type', label: 'Asset type' },
      { key: 'sqft', label: 'Rentable area', align: 'right', mono: true },
      { key: 'district', label: 'District', mono: true },
    ],
    rows,
  };
}
