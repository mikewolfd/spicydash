import type { DashboardExplorerTab } from '../../../types/entities.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import { agencyOfRecordsFilter, agencyRecordMatcher } from '../../agencyRecordRules.ts';
import {
  asOptionalNumber,
  asString as s,
  formatIsoDate,
  isPlaceholderEntityKey,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import {
  DEPARTMENT_RIN_EXCLUDED_AGENCIES,
  getAgencyNameVariants,
} from '../../../utils/federalAgencyMatching.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import type { RefspecAgencyRow } from '../../graph/graphTypes.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import {
  describeYearRange,
  readWholeTable,
  sortDescendingBy,
  sortKeyOrEmpty,
} from './explorerDatasetHelpers.ts';
import { oiraAgencyLinker } from '../../oiraAgencies.ts';
import { elapsedDaysBetween } from '../../dossiers/archetypes/oiraMeetings.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

const RULEMAKING_TABS: DashboardExplorerTab[] = [
  { id: 'reviews', label: 'OIRA regulatory reviews', sourceTable: 'oira_reviews' },
  { id: 'meetings', label: 'Outside stakeholder meetings', sourceTable: 'oira_meetings' },
];

const RIN_PREFIX_TO_DEPARTMENT: Record<string, { code: string; name: string }> = {
  '05': { code: 'USDA', name: 'Agriculture Department Department of Agriculture' },
  '06': { code: 'DOC', name: 'Commerce Department Department of Commerce' },
  '07': { code: 'DOD', name: 'Defense Department Department of Defense' },
  '09': { code: 'HHS', name: 'Health and Human Services Department Department of Health and Human Services' },
  '10': { code: 'DOI', name: 'Interior Department Department of the Interior' },
  '11': { code: 'DOJ', name: 'Justice Department Department of Justice' },
  '12': { code: 'DOL', name: 'Labor Department Department of Labor' },
  '14': { code: 'STATE', name: 'State Department Department of State' },
  '15': { code: 'TREAS', name: 'Treasury Department Department of the Treasury' },
  '16': { code: 'DHS', name: 'Homeland Security Department Department of Homeland Security' },
  '18': { code: 'ED', name: 'Education Department Department of Education' },
  '19': { code: 'DOE', name: 'Energy Department Department of Energy' },
  '20': { code: 'EPA', name: 'Environmental Protection Agency' },
  '21': { code: 'DOT', name: 'Transportation Department Department of Transportation' },
  '25': { code: 'HUD', name: 'Housing and Urban Development Department Department of Housing and Urban Development' },
  '29': { code: 'VA', name: 'Veterans Affairs Department Department of Veterans Affairs' },
};

function buildOiraSearchBlob(parts: string[], agency: string, agencyCode: string, rin: string): string {
  const tokens = [...parts, ...getAgencyNameVariants(agency, agencyCode)];
  const prefix = rin.match(/^(\d{2})\d{2}-/)?.[1];
  const dept = prefix ? RIN_PREFIX_TO_DEPARTMENT[prefix] : undefined;
  if (dept) {
    const excluded = DEPARTMENT_RIN_EXCLUDED_AGENCIES[dept.code];
    const codeUpper = agencyCode.trim().toUpperCase();
    const nameLower = agency.trim().toLowerCase();
    if (!excluded || (!excluded.has(codeUpper) && !excluded.has(nameLower))) {
      tokens.push(dept.code, dept.name);
    }
  }
  return tokens.join(' ').toLowerCase();
}

function ruleLinks(rin: string, agency: CivicDestination | undefined): Record<string, CivicDestination> {
  return {
    ...(rin ? { title: { kind: 'archetype', archetype: 'federal-rule', key: rin } } : {}),
    ...(agency ? { agency } : {}),
  };
}

function readRin(raw: unknown): string {
  const rin = s(raw);
  return isPlaceholderEntityKey(rin) ? '' : rin;
}

export function transformOiraMeetingExplorerRows(
  raw: Record<string, unknown>[],
  agencies: RefspecAgencyRow[] = []
): ExplorerRow[] {
  const linkAgency = oiraAgencyLinker(agencies);
  return sortDescendingBy(raw, (r) => s(r.meeting_date)).map((r, i): ExplorerRow => {
    const agencyCode = s(r.agency_code);
    const agency = s(r.agency_name) || agencyCode || NOT_REPORTED;
    const rin = readRin(r.rin);
    const url = s(r.url);
    const date = s(r.meeting_date).slice(0, 10);
    return {
      id: `oira-m-${s(r.meeting_id) || i}`,
      _filterVal: agency,
      cells: {
        org: normalizeDisplayName(s(r.requestor_organization) || s(r.requestor_name)) || NOT_REPORTED,
        title: s(r.title) || NOT_REPORTED,
        agency,
        rin: rin || NOT_REPORTED,
        status: s(r.meeting_status) || NOT_REPORTED,
        date: date || NOT_REPORTED,
      },
      cellDestinations: ruleLinks(rin, linkAgency(agencyCode, s(r.agency_name))),
      ...(url.startsWith('http')
        ? { cellHrefs: { date: { url, label: 'Open the meeting record on RegInfo.gov', external: true } } }
        : {}),
      sortValues: { date },
    };
  });
}

function snapshotDateOf(raw: readonly Record<string, unknown>[], explicit?: string): string {
  if (explicit) return formatIsoDate(explicit);
  return raw
    .flatMap((r) => [formatIsoDate(r.received_date), formatIsoDate(r.concluded_date)])
    .filter(Boolean)
    .sort()
    .at(-1) ?? '';
}

function describeReviewDays(
  days: number | null,
  status: string,
  received: string,
  snapshotIso: string
): { label: string; sortValue: number | null } {
  if (days !== null) return { label: days.toLocaleString('en-US'), sortValue: days };
  if (/under review/i.test(status)) {
    const elapsed = elapsedDaysBetween(received, snapshotIso);
    if (elapsed !== null) {
      return { label: `${elapsed.toLocaleString('en-US')} (open)`, sortValue: elapsed };
    }
    return { label: 'Still open', sortValue: null };
  }
  return { label: NOT_REPORTED, sortValue: null };
}

export function transformOiraReviewExplorerRows(
  raw: Record<string, unknown>[],
  agencies: RefspecAgencyRow[] = [],
  snapshotDate?: string
): ExplorerRow[] {
  const linkAgency = oiraAgencyLinker(agencies);
  const asOf = snapshotDateOf(raw, snapshotDate);
  return sortDescendingBy(raw, (r) => s(r.received_date)).map((r, i): ExplorerRow => {
    const agencyCode = s(r.agency_code);
    const agency = s(r.agency_name) || agencyCode || NOT_REPORTED;
    const rin = readRin(r.rin);
    const days = asOptionalNumber(r.review_days);
    const title = s(r.title) || 'No title given';
    const stage = s(r.stage) || NOT_REPORTED;
    const status = s(r.review_status) || NOT_REPORTED;
    const received = formatIsoDate(r.received_date);
    const reviewed = describeReviewDays(days, status, received, asOf);
    const extraFilters = [
      ...(status !== NOT_REPORTED ? [`Status: ${status}`] : []),
      ...(stage !== NOT_REPORTED ? [`Stage: ${stage}`] : []),
    ];
    return {
      id: `oira-r-${rin || 'none'}-${i}`,
      _filterVal: agency,
      _extraFilterVals: extraFilters,
      _agency: { name: s(r.agency_name), code: agencyCode, rin: s(r.rin) },
      _searchBlob: buildOiraSearchBlob([title, agency, agencyCode, rin, stage, status, received], agency, agencyCode, rin),
      cells: {
        title,
        agency,
        rin: rin || NOT_REPORTED,
        stage,
        status,
        days: reviewed.label,
        received: received || NOT_REPORTED,
      },
      cellDestinations: ruleLinks(rin, linkAgency(agencyCode, s(r.agency_name))),
      sortValues: { days: sortKeyOrEmpty(reviewed.sortValue), received },
    };
  });
}

async function loadOiraMeetingsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [raw, multi] = await Promise.all([
    readWholeTable(ctx, 'oira_meetings', [
      'meeting_id',
      'rin',
      'agency_name',
      'agency_code',
      'title',
      'meeting_date',
      'meeting_status',
      'requestor_organization',
      'requestor_name',
      'url',
    ]),
    getMultiCatalogData(),
  ]);
  const rows = transformOiraMeetingExplorerRows(raw, multi.agencies);
  return {
    title: 'White House rule reviews and outside meetings',
    subtitle: `Companies, advocacy groups, and others who asked to meet White House regulatory staff (OIRA) about a rule. Covers ${describeYearRange(raw.map((r) => r.meeting_date))}.`,
    searchPlaceholder: 'Search organization, rule title, agency, or RIN…',
    sourceTable: 'oira_meetings',
    tabs: RULEMAKING_TABS,
    activeTab: 'meetings',
    filterLabel: 'Agency',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 40),
    sourceTotalRows: ctx.tableCount('oira_meetings'),
    scannedRows: raw.length,
    columns: [
      { key: 'org', label: 'Requesting organization' },
      { key: 'title', label: 'Rule title' },
      { key: 'agency', label: 'Agency' },
      { key: 'rin', label: 'RIN', mono: true, officialIdType: 'rin' },
      { key: 'status', label: 'Meeting status' },
      { key: 'date', label: 'Meeting date', mono: true },
    ],
    rows,
  };
}

async function loadOiraReviewsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [raw, multi] = await Promise.all([
    readWholeTable(ctx, 'oira_reviews', [
      'rin',
      'agency_code',
      'agency_name',
      'title',
      'stage',
      'review_status',
      'received_date',
      'concluded_date',
      'review_days',
    ]),
    getMultiCatalogData(),
  ]);
  const rows = transformOiraReviewExplorerRows(raw, multi.agencies);
  const statusOptions = topFilterOptions(
    rows.flatMap((r) => (r._extraFilterVals ?? []).filter((v) => v.startsWith('Status: '))),
    10
  );
  const stageOptions = topFilterOptions(
    rows.flatMap((r) => (r._extraFilterVals ?? []).filter((v) => v.startsWith('Stage: '))),
    10
  );
  const agencyOptions = topFilterOptions(rows.map((r) => r._filterVal || ''), 30);
  return {
    title: 'White House rule reviews and outside meetings',
    subtitle: `Rules that agencies sent to the White House for review (OIRA), open and finished, ${describeYearRange(raw.map((r) => r.received_date))}. Open reviews show elapsed days as of the latest recorded activity.`,
    searchPlaceholder: 'Search rule title, agency, RIN, stage, or status…',
    sourceTable: 'oira_reviews',
    tabs: RULEMAKING_TABS,
    activeTab: 'reviews',
    filterLabel: 'Agency, status, or stage',
    filterOptions: [...statusOptions, ...stageOptions, ...agencyOptions],
    sourceTotalRows: ctx.tableCount('oira_reviews'),
    scannedRows: raw.length,
    columns: [
      { key: 'title', label: 'Regulation title' },
      { key: 'agency', label: 'Agency' },
      { key: 'rin', label: 'RIN', mono: true, officialIdType: 'rin' },
      { key: 'stage', label: 'Stage' },
      { key: 'status', label: 'Status' },
      { key: 'days', label: 'Days in review', align: 'right', mono: true },
      { key: 'received', label: 'Received', mono: true },
    ],
    rows,
    filterRule: (filter) => {
      const agency = agencyOfRecordsFilter(multi.agencies, filter);
      if (!agency) return null;
      const { ownsReview } = agencyRecordMatcher(multi.agencies, agency);
      return (row) => Boolean(row._agency && ownsReview(row._agency));
    },
  };
}

export async function loadRulemakingExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  return ctx.requestedTab === 'meetings' ? loadOiraMeetingsTab(ctx) : loadOiraReviewsTab(ctx);
}
