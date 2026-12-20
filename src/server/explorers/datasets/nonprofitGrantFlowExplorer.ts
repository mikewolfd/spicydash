import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { warnEmpty } from '../../logger.ts';
import {
  fmtExplorerUsd,
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

const NONPROFIT_TABS: DashboardExplorerTab[] = [
  { id: 'orgs', label: 'IRS 527 Organizations', sourceTable: 'irs527_form8871' },
  { id: 'contributions', label: 'Contributions (Sched. A)', sourceTable: 'irs527_contributions' },
  { id: 'expenditures', label: 'Expenditures (Sched. B)', sourceTable: 'irs527_expenditures' },
];

export function transformIrs527ContributionRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .sort((a, b) => n(b.contribution_amount) - n(a.contribution_amount))
    .map((r, i) => {
      const amt = n(r.contribution_amount);
      const ein = s(r.ein);
      const st = s(r.contributor_address_state).toUpperCase();
      return {
        id: `527-c-${i}`,
        _filterVal: st || 'Other',
        cells: {
          org: normalizeDisplayName(s(r.org_name)),
          contributor: normalizeDisplayName(s(r.contributor_name, 'Donor')),
          employer: normalizeDisplayName(s(r.contributor_employer)) || '—',
          amount: fmtExplorerUsd(amt),
          date: s(r.contribution_date).slice(0, 10) || '—',
        },
        cellDestinations: ein
          ? { org: { kind: 'archetype', archetype: 'nonprofit-527', key: ein } }
          : undefined,
        sortValues: { amount: amt },
      };
    });
}

export function transformIrs527ExpenditureRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .sort((a, b) => n(b.expenditure_amount) - n(a.expenditure_amount))
    .map((r, i) => {
      const amt = n(r.expenditure_amount);
      const ein = s(r.ein);
      const purpose = normalizeDisplayName(s(r.expenditure_purpose, 'Expenditure'));
      return {
        id: `527-e-${i}`,
        _filterVal: purpose.slice(0, 32),
        cells: {
          org: normalizeDisplayName(s(r.org_name)),
          recipient: normalizeDisplayName(s(r.recipient_name, 'Recipient')),
          purpose,
          amount: fmtExplorerUsd(amt),
          date: s(r.expenditure_date).slice(0, 10) || '—',
        },
        cellDestinations: ein
          ? { org: { kind: 'archetype', archetype: 'nonprofit-527', key: ein } }
          : undefined,
        sortValues: { amount: amt },
      };
    });
}

export function transformIrs527OrgRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  const seen = new Set<string>();
  const rows: ExplorerRow[] = [];
  for (const r of raw) {
    const ein = s(r.ein);
    const name = normalizeDisplayName(s(r.organization_name));
    if (!ein || !name || seen.has(ein)) continue;
    seen.add(ein);
    const st = s(r.mailing_address_state).toUpperCase();
    rows.push({
      id: `527-org-${ein}`,
      _filterVal: st || 'Other',
      cells: {
        name,
        ein,
        location: [normalizeDisplayName(s(r.mailing_address_city)), st].filter(Boolean).join(', ') || '—',
        custodian: normalizeDisplayName(s(r.custodian_name)) || '—',
        established: s(r.established_date).slice(0, 10) || '—',
      },
      cellDestinations: {
        name: { kind: 'archetype', archetype: 'nonprofit-527', key: ein },
      },
    });
  }
  return rows;
}

export async function loadNonprofitGrantFlowExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = NONPROFIT_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'orgs';

  if (activeTab === 'contributions') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'irs527_contributions',
      ['org_name', 'ein', 'contributor_name', 'contributor_employer', 'contributor_address_state', 'contribution_amount', 'contribution_date'],
      1500,
      2500
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformIrs527ContributionRows(raw);
    return {
      title: 'Explore IRS Section 527 Political Organizations',
      subtitle: 'Itemized Schedule A contributions disclosed to the IRS by Section 527 political organizations.',
      searchPlaceholder: 'Search organization, donor, or employer...',
      sourceTable: 'irs527_contributions',
      tabs: NONPROFIT_TABS,
      activeTab,
      filterLabel: 'Donor State',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 25),
      sourceTotalRows: ctx.tableCount('irs527_contributions'),
      scannedRows: raw.length,
      columns: [
        { key: 'org', label: '527 Organization' },
        { key: 'contributor', label: 'Contributor' },
        { key: 'employer', label: 'Employer' },
        { key: 'amount', label: 'Amount', align: 'right', mono: true },
        { key: 'date', label: 'Date', mono: true },
      ],
      rows,
    };
  }

  if (activeTab === 'expenditures') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'irs527_expenditures',
      ['org_name', 'ein', 'recipient_name', 'expenditure_purpose', 'expenditure_amount', 'expenditure_date'],
      1500,
      2500
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformIrs527ExpenditureRows(raw);
    return {
      title: 'Explore IRS Section 527 Political Organizations',
      subtitle: 'Itemized Schedule B disbursements reported by Section 527 political organizations.',
      searchPlaceholder: 'Search organization, recipient, or purpose...',
      sourceTable: 'irs527_expenditures',
      tabs: NONPROFIT_TABS,
      activeTab,
      sourceTotalRows: ctx.tableCount('irs527_expenditures'),
      scannedRows: raw.length,
      columns: [
        { key: 'org', label: '527 Organization' },
        { key: 'recipient', label: 'Recipient' },
        { key: 'purpose', label: 'Purpose' },
        { key: 'amount', label: 'Amount', align: 'right', mono: true },
        { key: 'date', label: 'Date', mono: true },
      ],
      rows,
    };
  }

  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'irs527_form8871',
    ['ein', 'organization_name', 'mailing_address_city', 'mailing_address_state', 'custodian_name', 'established_date'],
    2000,
    3000
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformIrs527OrgRows(raw);
  return {
    title: 'Explore IRS Section 527 Political Organizations',
    subtitle: 'Registered Section 527 political organizations from IRS Form 8871 filings.',
    searchPlaceholder: 'Search organization name, EIN, city, or custodian...',
    sourceTable: 'irs527_form8871',
    tabs: NONPROFIT_TABS,
    activeTab,
    filterLabel: 'State',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 25),
    sourceTotalRows: ctx.tableCount('irs527_form8871'),
    scannedRows: raw.length,
    columns: [
      { key: 'name', label: 'Organization Name' },
      { key: 'ein', label: 'IRS EIN', mono: true, officialIdType: 'ein' },
      { key: 'location', label: 'Location' },
      { key: 'custodian', label: 'Custodian' },
      { key: 'established', label: 'Established', mono: true },
    ],
    rows,
  };
}
