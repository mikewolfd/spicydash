import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
  isPlaceholderEntityKey,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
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
      return {
        id: `oira-r-${rin || i}`,
        _filterVal: agency,
        cells: {
          title: s(r.title),
          agency,
          rin: rin || '—',
          stage: s(r.stage, 'Review'),
          status: s(r.review_status, '—'),
          days: days > 0 ? `${Math.round(days)}d` : '—',
          received: s(r.received_date).slice(0, 10) || '—',
        },
        cellDestinations: {
          ...(rin ? { title: { kind: 'archetype', archetype: 'federal-rule', key: rin } } : {}),
          ...(!isPlaceholderEntityKey(s(r.agency_code) || agency)
            ? { agency: { kind: 'archetype', archetype: 'federal-agency', key: s(r.agency_code) || agency } }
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
