import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asOptionalNumber,
  asString as s,
  formatUtcShortDate,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatInvertedDepartmentName,
} from '../../../utils/civicLabelFormatters.ts';
import { normalizeCongressionalDistrictKey } from '../../../utils/districtParser.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  parseExplorerDateKey,
  readExplorerSliceRows,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerMultiCatalogData,
  type ExplorerRow,
} from '../explorerCore.ts';
import {
  describeAwardRecipients,
  describeRecipientScope,
  linkAwardRecipientRow,
  transformAwardRecipientRows,
} from './awardRecipients.ts';
import { NOT_REPORTED, fmtReportedUsd } from '../../reportedText.ts';

export const CONTRACTING_TABS: DashboardExplorerTab[] = [
  { id: 'recipients', label: 'Top award recipients', sourceTable: 'usaspending_recipients' },
  { id: 'awards', label: 'Individual awards (preview)', sourceTable: 'usaspending_transactions' },
  { id: 'leases', label: 'GSA leased buildings', sourceTable: 'gsa_iolp_leases' },
  { id: 'exclusions', label: 'SAM.gov exclusions', sourceTable: 'sam_exclusion_observations' },
  { id: 'opportunities', label: 'SAM.gov opportunities', sourceTable: 'sam_opportunity_observations' },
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

export function transformSamExclusionRows(raw: Record<string, unknown>[]): ExplorerRow[] {
  const rows: ExplorerRow[] = [];
  raw.forEach((r, i) => {
    const name =
      s(r.name_raw) ||
      [r.first_name_raw, r.middle_name_raw, r.last_name_raw, r.suffix_raw].map((x) => s(x)).filter(Boolean).join(' ');
    if (!name) return;
    const classification = s(r.classification_raw, NOT_REPORTED);
    const reportedSince = parseExplorerDateKey(r.active_date_raw);
    const snapshotIso = s(r.snapshot_date).slice(0, 10) || '9999';
    // Some start dates in the source are decades ahead of the list itself, such as 2099-12-30.
    const isAfterList = reportedSince > snapshotIso;
    const since = isAfterList ? '' : reportedSince;
    const endsRaw = s(r.termination_date_raw);
    const endsParsed = parseExplorerDateKey(endsRaw);
    const endsLabel = endsParsed || (/indef/i.test(endsRaw) ? 'Indefinite' : endsRaw || NOT_REPORTED);
    const cause = [s(r.exclusion_type_raw), s(r.exclusion_program_raw)].filter(Boolean).join(' · ') || NOT_REPORTED;
    rows.push({
      id: `sam-ex-${s(r.native_id) || i}`,
      _filterVal: classification,
      cells: {
        name: normalizeDisplayName(name),
        classification,
        cause,
        agency: s(r.excluding_agency_raw) || NOT_REPORTED,
        since: since || (isAfterList ? 'Unclear in source' : NOT_REPORTED),
        ends: endsLabel,
        uei: s(r.uei) || NOT_REPORTED,
      },
      sortValues: reportedSortValues({ since, ends: endsParsed }),
    });
  });
  const byName = new Intl.Collator('en-US', { numeric: true, ignorePunctuation: true });
  return rows.sort((a, b) => byName.compare(a.cells.name, b.cells.name));
}

function samSearchLink(index: 'ex' | 'opp', text: string, label: string) {
  return {
    url: `https://sam.gov/search/?index=${index}&q=${encodeURIComponent(text)}`,
    label,
    external: true,
  };
}

/** Links each listed name to its SAM.gov record, by UEI when there is one. */
export function linkSamExclusionRow(row: ExplorerRow): ExplorerRow {
  const { uei, name } = row.cells;
  return {
    ...row,
    cellHrefs:
      uei === NOT_REPORTED
        ? { name: samSearchLink('ex', name, `Check ${name} on SAM.gov`) }
        : { uei: samSearchLink('ex', uei, `Check UEI ${uei} on SAM.gov`) },
  };
}

export function transformSamOpportunityRows(raw: Record<string, unknown>[]): ExplorerRow[] {
  return raw
    .filter((r) => s(r.title_raw))
    .map((r, i) => {
      const dept = formatInvertedDepartmentName(s(r.department_raw || r.sub_tier_raw));
      const office = formatInvertedDepartmentName(s(r.office_raw));
      const posted = parseExplorerDateKey(r.posted_date_raw);
      const row: ExplorerRow = {
        id: `sam-opp-${s(r.native_id) || i}`,
        _filterVal: dept || NOT_REPORTED,
        cells: {
          title: normalizeDisplayName(s(r.title_raw)),
          notice: s(r.notice_type_raw) || NOT_REPORTED,
          department: dept || NOT_REPORTED,
          solicitation: s(r.solicitation_number) || NOT_REPORTED,
          posted: posted || NOT_REPORTED,
        },
        cellSubtext: office ? { department: office } : undefined,
        sortValues: reportedSortValues({ posted }),
      };
      return { row, posted };
    })
    .sort((a, b) => b.posted.localeCompare(a.posted))
    .map((x) => x.row);
}

export function linkSamOpportunityRow(row: ExplorerRow): ExplorerRow {
  const { solicitation } = row.cells;
  if (solicitation === NOT_REPORTED) return row;
  return {
    ...row,
    cellHrefs: { solicitation: samSearchLink('opp', solicitation, `Search ${solicitation} on SAM.gov`) },
  };
}

/** Size of a payment or a clawback; a missing amount comes after $0. */
function obligationSize(row: Record<string, unknown>): number {
  const amount = asOptionalNumber(row.federal_action_obligation);
  return amount === null ? -1 : Math.abs(amount);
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
    .sort((a, b) => obligationSize(b) - obligationSize(a))
    .map((r, i) => {
      const agCode = s(r.awarding_agency_code);
      const agHit = agencyByCgac.get(agCode) || agencyByCgac.get(agCode.padStart(3, '0'));
      const agencyLabel = agHit?.name || 'Agency not identified';
      const recip = normalizeDisplayName(s(r.recipient_name));
      const uei = s(r.recipient_uei);
      const state = s(r.recipient_state_code).toUpperCase();
      return {
        id: `usa-aw-${s(r.award_key) || i}-${i}`,
        _filterVal: agencyLabel,
        cells: {
          recipient: recip || NOT_REPORTED,
          agency: agencyLabel,
          type: s(r.award_family) ? normalizeDisplayName(s(r.award_family)) : NOT_REPORTED,
          amount: fmtReportedUsd(r.federal_action_obligation),
          date:
            s(r.action_date).slice(0, 10) ||
            (s(r.fiscal_year) ? `FY ${s(r.fiscal_year)}` : NOT_REPORTED),
        },
        cellSubtext: [state, uei ? `UEI ${uei}` : ''].filter(Boolean).length
          ? { recipient: [state, uei ? `UEI ${uei}` : ''].filter(Boolean).join(' · ') }
          : undefined,
        cellDestinations: {
          ...(agHit ? { agency: { kind: 'archetype', archetype: 'federal-agency', key: agHit.key } } : {}),
          ...(recip ? { recipient: { kind: 'search' as const, query: recip } } : {}),
        },
        sortValues: reportedSortValues({
          amount: asOptionalNumber(r.federal_action_obligation),
          date: s(r.action_date),
        }),
      };
    });
}

/** Names the agencies and years actually present in the loaded award preview rows. */
export function describeAwardCoverage(
  rows: ExplorerRow[],
  raw: Record<string, unknown>[],
  sourceTotalRows?: number
): string {
  const agencies = [...new Set(rows.map((r) => r.cells.agency))].sort();
  const years = [...new Set(raw.map((r) => s(r.fiscal_year)).filter(Boolean))].sort();
  const source =
    agencies.length === 0
      ? 'no agencies in this preview'
      : agencies.length > 3
        ? `${agencies.length} agencies (${new Intl.ListFormat('en-US').format(agencies.slice(0, 3))}, and ${agencies.length - 3} more)`
        : new Intl.ListFormat('en-US').format(agencies.map((a) => (/^(?:the|agency)\b/i.test(a) ? a : `the ${a}`)));
  const period =
    years.length === 0
      ? ''
      : years.length === 1
        ? ` in fiscal year ${years[0]}`
        : ` in fiscal years ${years[0]} to ${years[years.length - 1]}`;
  const samplePrefix =
    sourceTotalRows && sourceTotalRows > rows.length
      ? `Preview of ${rows.length.toLocaleString('en-US')} of ${sourceTotalRows.toLocaleString('en-US')} ingested award rows. This preview contains `
      : 'Awards and changes from ';
  const singleAgencyNote =
    !sourceTotalRows && agencies.length === 1 ? ' Awards from other agencies are not included.' : '';
  return `${samplePrefix}${source}${period}.${singleAgencyNote}`;
}

/** One row per building. The source repeats a building, with its full size, for each of its leases. */
export function transformGsaLeaseRows(raw: Record<string, unknown>[]): ExplorerRow[] {
  const buildings = new Map<string, { r: Record<string, unknown>; leases: number }>();
  raw.forEach((r, i) => {
    const key = s(r.location_code) || `lease ${i}`;
    const building = buildings.get(key);
    if (building) building.leases += 1;
    else buildings.set(key, { r, leases: 1 });
  });
  return [...buildings]
    .map(([key, building]) => ({
      ...building,
      key,
      sqft: asOptionalNumber(building.r.rentable_square_feet_raw),
    }))
    .sort((a, b) => (b.sqft ?? -1) - (a.sqft ?? -1))
    .map(({ key, r, leases, sqft }) => {
      const st = s(r.state).toUpperCase();
      const dist = s(r.congressional_district);
      const normDist = dist && st ? normalizeCongressionalDistrictKey(st, dist) : null;
      return {
        id: `gsa-building-${key}`,
        _filterVal: st || NOT_REPORTED,
        cells: {
          asset: normalizeDisplayName(s(r.asset_name || r.street_address, 'Building name not reported')),
          location: [normalizeDisplayName(s(r.city)), st, s(r.zip_code)].filter(Boolean).join(', '),
          type: s(r.asset_type) ? normalizeDisplayName(s(r.asset_type)) : NOT_REPORTED,
          leases: leases.toLocaleString('en-US'),
          sqft: sqft === null ? NOT_REPORTED : `${Math.round(sqft).toLocaleString('en-US')} sq ft`,
          district: normDist ? normDist.display : dist ? `${st}-${dist}` : NOT_REPORTED,
        },
        cellSubtext: s(r.street_address)
          ? { asset: normalizeDisplayName(s(r.street_address)) }
          : undefined,
        cellDestinations: normDist
          ? { district: { kind: 'archetype', archetype: 'place-district', key: normDist.key } }
          : undefined,
        sortValues: reportedSortValues({ sqft, leases }),
      };
    });
}

const EXPLORER_TITLE = 'Federal awards, exclusions and building leases';

async function loadRecipientsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [raw, multi] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'usaspending_recipients',
      ['recipient_id', 'uei', 'name', 'recipient_level', 'total_award_amount'],
      1500,
      2500,
      // A ranking from part of the list would be false. The rows are short: 10 MB in all.
      { requireComplete: true, maxFullRows: 400_000 }
    ),
    getMultiCatalogData(),
  ]);
  const rows = transformAwardRecipientRows(raw);
  return {
    title: EXPLORER_TITLE,
    subtitle: describeAwardRecipients(rows),
    searchPlaceholder: 'Search a company, state agency, school, or UEI…',
    sourceTable: 'usaspending_recipients',
    tabs: CONTRACTING_TABS,
    activeTab: 'recipients',
    filterLabel: 'What the total covers',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('usaspending_recipients'),
    scannedRows: raw.length,
    scopeNote: describeRecipientScope(ctx.manifest.updatedDate),
    columns: [
      { key: 'recipient', label: 'Recipient' },
      { key: 'level', label: 'What the total covers' },
      { key: 'total', label: 'Awards, past 12 months', align: 'right', mono: true },
      { key: 'uei', label: 'SAM.gov UEI', mono: true },
    ],
    decorateRow: (row) => linkAwardRecipientRow(row, multi),
    rows,
  };
}

async function loadExclusionsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'sam_exclusion_observations',
    [
      'native_id',
      'name_raw',
      'first_name_raw',
      'middle_name_raw',
      'last_name_raw',
      'suffix_raw',
      'classification_raw',
      'exclusion_type_raw',
      'exclusion_program_raw',
      'excluding_agency_raw',
      'active_date_raw',
      'termination_date_raw',
      'uei',
      'snapshot_date',
    ],
    1500,
    2500,
    // Someone checking a contractor must not get an answer from part of the list.
    { requireComplete: true }
  );
  const rows = transformSamExclusionRows(raw);
  const asOf = formatUtcShortDate(raw.map((r) => s(r.snapshot_date)).sort().at(-1));
  return {
    title: EXPLORER_TITLE,
    subtitle: 'Every firm, person and other entity on the SAM.gov list of those barred from federal awards, in name order. A name has one row for each time an agency barred it.',
    searchPlaceholder: 'Search excluded firm, person, or UEI…',
    sourceTable: 'sam_exclusion_observations',
    tabs: CONTRACTING_TABS,
    activeTab: 'exclusions',
    filterLabel: 'Classification',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('sam_exclusion_observations'),
    scannedRows: raw.length,
    columns: [
      { key: 'name', label: 'Excluded name or firm' },
      { key: 'classification', label: 'Classification' },
      { key: 'cause', label: 'Cause / program' },
      { key: 'agency', label: 'Barred by' },
      { key: 'since', label: 'Since', mono: true },
      { key: 'ends', label: 'Ends', mono: true },
      { key: 'uei', label: 'SAM.gov UEI', mono: true },
    ],
    scopeNote: `${asOf ? `List as of ${asOf}. ` : ''}Check SAM.gov before you rely on this.`,
    decorateRow: linkSamExclusionRow,
    rows,
  };
}

async function loadOpportunitiesTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'sam_opportunity_observations',
    ['native_id', 'title_raw', 'solicitation_number', 'department_raw', 'sub_tier_raw', 'office_raw', 'posted_date_raw', 'notice_type_raw'],
    2000,
    3000,
    // Read in full, so that "newest first" is true whichever way the file is ordered.
    { requireComplete: true }
  );
  const rows = transformSamOpportunityRows(raw);
  return {
    title: EXPLORER_TITLE,
    subtitle: 'Federal contract notices posted to SAM.gov, newest first.',
    searchPlaceholder: 'Search solicitation title, agency, or solicitation number…',
    sourceTable: 'sam_opportunity_observations',
    tabs: CONTRACTING_TABS,
    activeTab: 'opportunities',
    filterLabel: 'Department',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('sam_opportunity_observations'),
    scannedRows: raw.length,
    columns: [
      { key: 'title', label: 'Opportunity title' },
      { key: 'notice', label: 'Notice type' },
      { key: 'department', label: 'Department or office' },
      { key: 'solicitation', label: 'Solicitation number', mono: true },
      { key: 'posted', label: 'Posted', mono: true },
    ],
    decorateRow: linkSamOpportunityRow,
    rows,
  };
}

async function loadAwardPaymentsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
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
    ),
    getMultiCatalogData(),
  ]);
  const rows = transformUsaspendingAwardRows(raw, multi.agencies);
  const totalAwards = ctx.tableCount('usaspending_transactions');
  const isSampled = typeof totalAwards === 'number' && totalAwards > rows.length;
  return {
    title: EXPLORER_TITLE,
    subtitle: describeAwardCoverage(rows, raw, totalAwards),
    searchPlaceholder: isSampled
      ? `Search within these ${rows.length.toLocaleString('en-US')} preview rows only…`
      : 'Search recipient, agency, UEI, or state…',
    sourceTable: 'usaspending_transactions',
    tabs: CONTRACTING_TABS,
    activeTab: 'awards',
    filterLabel: 'Awarding agency',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: totalAwards,
    scannedRows: raw.length,
    scopeNote: isSampled
      ? `Search in this tab only scans the ${rows.length.toLocaleString('en-US')}-row preview shown here—a zero match does NOT mean an agency (such as FEMA or VA) is absent from the ${totalAwards.toLocaleString('en-US')} ingested rows. Use “View source data” / Data Catalog SQL to query all ingested agencies.`
      : 'Covers all ingested award records in this release.',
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

async function loadLeasesTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'gsa_iolp_leases',
    ['location_code', 'asset_name', 'street_address', 'city', 'state', 'zip_code', 'rentable_square_feet_raw', 'congressional_district', 'asset_type'],
    2500,
    4000,
    { requireComplete: true }
  );
  const rows = transformGsaLeaseRows(raw);
  return {
    title: EXPLORER_TITLE,
    subtitle: `Buildings where the federal government leases space through the General Services Administration, largest first. These ${rows.length.toLocaleString('en-US')} buildings hold ${raw.length.toLocaleString('en-US')} leases.`,
    searchPlaceholder: 'Search building name, city, state, or ZIP code…',
    sourceTable: 'gsa_iolp_leases',
    tabs: CONTRACTING_TABS,
    activeTab: 'leases',
    filterLabel: 'State',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 60),
    // Counted in buildings, like the rows; the whole table was read.
    sourceTotalRows: rows.length,
    scannedRows: rows.length,
    columns: [
      { key: 'asset', label: 'Facility or address' },
      { key: 'location', label: 'City and state' },
      { key: 'type', label: 'Asset type' },
      { key: 'leases', label: 'Federal leases', align: 'right', mono: true },
      { key: 'sqft', label: 'Building size', align: 'right', mono: true },
      { key: 'district', label: 'District', mono: true },
    ],
    rows,
  };
}

const TAB_LOADERS: Record<string, (ctx: ExplorerLoaderContext) => Promise<ExplorerDataset>> = {
  recipients: loadRecipientsTab,
  awards: loadAwardPaymentsTab,
  leases: loadLeasesTab,
  exclusions: loadExclusionsTab,
  opportunities: loadOpportunitiesTab,
};

export async function loadContractingAtlasExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const tab = CONTRACTING_TABS.some((t) => t.id === ctx.requestedTab) ? ctx.requestedTab! : 'recipients';
  return TAB_LOADERS[tab](ctx);
}
