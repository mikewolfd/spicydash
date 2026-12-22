import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
  isPlaceholderEntityKey,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import {
  DEPARTMENT_RIN_EXCLUDED_AGENCIES,
  getAgencyNameVariants,
} from '../../../utils/federalAgencyMatching.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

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

export function transformOiraMeetingExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)))
    .map((r, i) => {
      const agency = s(r.agency_name || r.agency_code, 'Agency');
      const rawRin = s(r.rin);
      const rin = isPlaceholderEntityKey(rawRin) ? '' : rawRin;
      const url = s(r.url);
      return {
        id: `oira-m-${s(r.meeting_id) || i}`,
        _filterVal: agency,
        cells: {
          org: normalizeDisplayName(s(r.requestor_organization || r.requestor_name, 'Stakeholder')),
          title: s(r.title, rin || 'Regulatory meeting'),
          agency,
          rin: rin || '—',
          date: s(r.meeting_date).slice(0, 10) || '—',
        },
        cellDestinations: {
          ...(rin ? { title: { kind: 'archetype', archetype: 'federal-rule', key: rin } } : {}),
          ...(!isPlaceholderEntityKey(s(r.agency_code) || agency)
            ? { agency: { kind: 'archetype', archetype: 'federal-agency', key: s(r.agency_code) || agency } }
            : {}),
        },
        cellHrefs: url.startsWith('http')
          ? { date: { url, label: 'Open OIRA meeting log', external: true } }
          : undefined,
        sortValues: { date: s(r.meeting_date) },
      };
    });
}

export function transformOiraReviewExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.title))
    .sort((a, b) => s(b.received_date).localeCompare(s(a.received_date)))
    .map((r, i) => {
      const agency = s(r.agency_name || r.agency_code, 'Agency');
      const rawRin = s(r.rin);
      const rin = isPlaceholderEntityKey(rawRin) ? '' : rawRin;
      const days = n(r.review_days);
      const agencyCode = s(r.agency_code);
      const rawTitle = s(r.title);
      const stage = s(r.stage, 'Review');
      const status = s(r.review_status, '—');
      const received = s(r.received_date).slice(0, 10) || '—';
      return {
        id: `oira-r-${rin || i}`,
        _filterVal: agency,
        _searchBlob: buildOiraSearchBlob([rawTitle, agency, agencyCode, rin, stage, status, received], agency, agencyCode, rin),
        cells: {
          title: rawTitle,
          agency,
          rin: rin || '—',
          stage,
          status,
          days: days > 0 ? `${Math.round(days)}d` : '—',
          received,
        },
        cellDestinations: {
          ...(rin ? { title: { kind: 'archetype', archetype: 'federal-rule', key: rin } } : {}),
          ...(!isPlaceholderEntityKey(agencyCode || agency)
            ? { agency: { kind: 'archetype', archetype: 'federal-agency', key: agencyCode || agency } }
            : {}),
        },
        sortValues: { days, received: s(r.received_date) },
      };
    });
}

export async function loadRulemakingExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = RULEMAKING_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'reviews';

  if (activeTab === 'meetings') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'oira_meetings',
      ['meeting_id', 'rin', 'agency_name', 'agency_code', 'title', 'meeting_date', 'requestor_organization', 'requestor_name', 'url'],
      1200,
      1500
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformOiraMeetingExplorerRows(raw);
    return {
      title: 'Explore federal rulemaking and OIRA stakeholder meetings',
      subtitle: 'Outside lobbyists, companies, and advocacy groups meeting with White House OIRA officials on pending rules.',
      searchPlaceholder: 'Search organization, rule title, agency, or RIN…',
      sourceTable: 'oira_meetings',
      tabs: RULEMAKING_TABS,
      activeTab,
      filterLabel: 'Agency',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('oira_meetings'),
      scannedRows: raw.length,
      columns: [
        { key: 'org', label: 'Requesting organization' },
        { key: 'title', label: 'Rule title' },
        { key: 'agency', label: 'Agency' },
        { key: 'rin', label: 'RIN', mono: true, officialIdType: 'rin' },
        { key: 'date', label: 'Meeting date', mono: true },
      ],
      rows,
    };
  }

  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'oira_reviews',
    ['rin', 'agency_code', 'agency_name', 'title', 'stage', 'review_status', 'received_date', 'review_days', 'economically_significant'],
    2500,
    4000
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformOiraReviewExplorerRows(raw);
  return {
    title: 'Explore federal rulemaking and OIRA stakeholder meetings',
    subtitle: 'Active and concluded White House OIRA regulatory reviews with agency links and review clocks.',
    searchPlaceholder: 'Search rule title, agency, RIN, or stage…',
    sourceTable: 'oira_reviews',
    tabs: RULEMAKING_TABS,
    activeTab,
    filterLabel: 'Agency',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('oira_reviews'),
    scannedRows: raw.length,
    columns: [
      { key: 'title', label: 'Regulation title' },
      { key: 'agency', label: 'Agency' },
      { key: 'rin', label: 'RIN', mono: true, officialIdType: 'rin' },
      { key: 'stage', label: 'Stage' },
      { key: 'days', label: 'Days', align: 'right', mono: true },
      { key: 'received', label: 'Received', mono: true },
    ],
    rows,
  };
}
