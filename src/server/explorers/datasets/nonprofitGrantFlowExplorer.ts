import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asOptionalNumber,
  asString as s,
  isPlaceholderEntityKey,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import {
  describeSampleScope,
  readWholeTable,
  sortDescendingBy,
  sortKeyOrEmpty,
} from './explorerDatasetHelpers.ts';
import { NOT_REPORTED, fmtReportedUsd } from '../../reportedText.ts';

const NONPROFIT_TABS: DashboardExplorerTab[] = [
  { id: 'orgs', label: 'IRS 527 organizations', sourceTable: 'irs527_form8871' },
  { id: 'contributions', label: 'Contributions (Schedule A)', sourceTable: 'irs527_contributions' },
  { id: 'expenditures', label: 'Expenditures (Schedule B)', sourceTable: 'irs527_expenditures' },
];

/** The contribution and expenditure tables hold millions of rows, so these tabs show a sample. */
const ITEMIZED_SAMPLE_ROWS = 1500;

/** A name as filed, or "Not reported" for blanks and filler such as "NA" and "N/A". */
function nameOrNotReported(raw: unknown): string {
  const text = s(raw);
  return isPlaceholderEntityKey(text) ? NOT_REPORTED : normalizeDisplayName(text);
}

function organizationLink(ein: string): Pick<ExplorerRow, 'cellDestinations'> {
  return ein ? { cellDestinations: { org: { kind: 'archetype', archetype: 'nonprofit-527', key: ein } } } : {};
}

export function transformIrs527ContributionRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return sortDescendingBy(raw, (r) => s(r.contribution_date)).map((r, i) => {
    const amount = asOptionalNumber(r.contribution_amount);
    const state = s(r.contributor_address_state).toUpperCase();
    const date = s(r.contribution_date).slice(0, 10);
    return {
      id: `527-c-${i}`,
      _filterVal: state || NOT_REPORTED,
      cells: {
        org: nameOrNotReported(r.org_name),
        contributor: nameOrNotReported(r.contributor_name),
        employer: nameOrNotReported(r.contributor_employer),
        amount: fmtReportedUsd(amount),
        date: date || NOT_REPORTED,
      },
      ...organizationLink(s(r.ein)),
      sortValues: { amount: sortKeyOrEmpty(amount), date },
    };
  });
}

export function transformIrs527ExpenditureRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return sortDescendingBy(raw, (r) => s(r.expenditure_date)).map((r, i) => {
    const amount = asOptionalNumber(r.expenditure_amount);
    const date = s(r.expenditure_date).slice(0, 10);
    return {
      id: `527-e-${i}`,
      cells: {
        org: nameOrNotReported(r.org_name),
        recipient: nameOrNotReported(r.recipient_name),
        purpose: nameOrNotReported(r.expenditure_purpose),
        amount: fmtReportedUsd(amount),
        date: date || NOT_REPORTED,
      },
      ...organizationLink(s(r.ein)),
      sortValues: { amount: sortKeyOrEmpty(amount), date },
    };
  });
}

/**
 * One row per organization, from its most recent IRS registration. Names on earlier
 * registrations stay searchable, because groups rename themselves.
 */
export function transformIrs527OrgRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  const byEin = new Map<string, { latest: Record<string, unknown>; name: string; formerNames: Map<string, string> }>();
  for (const r of sortDescendingBy(raw, (row) => s(row.insert_datetime_raw))) {
    const ein = s(r.ein);
    const name = normalizeDisplayName(s(r.organization_name));
    if (!ein || !name) continue;
    const known = byEin.get(ein);
    if (!known) {
      byEin.set(ein, { latest: r, name, formerNames: new Map() });
    } else if (nameKey(name) !== nameKey(known.name)) {
      if (!known.formerNames.has(nameKey(name))) known.formerNames.set(nameKey(name), name);
    }
  }
  return Array.from(byEin, ([ein, { latest, name, formerNames }]): ExplorerRow => {
    const state = s(latest.mailing_address_state).toUpperCase();
    const city = normalizeDisplayName(s(latest.mailing_address_city));
    const established = s(latest.established_date).slice(0, 10);
    return {
      id: `527-org-${ein}`,
      _filterVal: state || NOT_REPORTED,
      cells: {
        name,
        ein,
        location: [city, state].filter(Boolean).join(', ') || NOT_REPORTED,
        custodian: nameOrNotReported(latest.custodian_name),
        established: established || NOT_REPORTED,
        filed: s(latest.insert_datetime_raw).slice(0, 10) || NOT_REPORTED,
      },
      ...(formerNames.size > 0
        ? { cellSubtext: { name: `Also registered as: ${Array.from(formerNames.values()).join('; ')}` } }
        : {}),
      cellDestinations: {
        name: { kind: 'archetype', archetype: 'nonprofit-527', key: ein },
      },
      sortValues: { established, filed: s(latest.insert_datetime_raw).slice(0, 10) },
    };
  });
}

/** Ignores case, punctuation and spacing, so only real name changes count as another name. */
function nameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function load527ContributionsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'irs527_contributions',
    ['org_name', 'ein', 'contributor_name', 'contributor_employer', 'contributor_address_state', 'contribution_amount', 'contribution_date'],
    ITEMIZED_SAMPLE_ROWS,
    ITEMIZED_SAMPLE_ROWS
  );
  const rows = transformIrs527ContributionRows(raw);
  return {
    title: 'Explore IRS Section 527 political organizations',
    subtitle: 'A sample of the donations that Section 527 political groups itemized for the IRS (Schedule A).',
    searchPlaceholder: 'Filter this sample by organization, donor, or employer…',
    sourceTable: 'irs527_contributions',
    tabs: NONPROFIT_TABS,
    activeTab: 'contributions',
    filterLabel: 'Donor state',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 25),
    sourceTotalRows: ctx.tableCount('irs527_contributions'),
    scannedRows: raw.length,
    scopeNote: describeSampleScope('donations'),
    columns: [
      { key: 'org', label: '527 organization' },
      { key: 'contributor', label: 'Contributor' },
      { key: 'employer', label: 'Employer' },
      { key: 'amount', label: 'Amount', align: 'right', mono: true },
      { key: 'date', label: 'Date', mono: true },
    ],
    rows,
  };
}

async function load527ExpendituresTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'irs527_expenditures',
    ['org_name', 'ein', 'recipient_name', 'expenditure_purpose', 'expenditure_amount', 'expenditure_date'],
    ITEMIZED_SAMPLE_ROWS,
    ITEMIZED_SAMPLE_ROWS
  );
  const rows = transformIrs527ExpenditureRows(raw);
  return {
    title: 'Explore IRS Section 527 political organizations',
    subtitle: 'A sample of the payments that Section 527 political groups itemized for the IRS (Schedule B).',
    searchPlaceholder: 'Filter this sample by organization, recipient, or purpose…',
    sourceTable: 'irs527_expenditures',
    tabs: NONPROFIT_TABS,
    activeTab: 'expenditures',
    sourceTotalRows: ctx.tableCount('irs527_expenditures'),
    scannedRows: raw.length,
    scopeNote: describeSampleScope('payments'),
    columns: [
      { key: 'org', label: '527 organization' },
      { key: 'recipient', label: 'Recipient' },
      { key: 'purpose', label: 'Purpose' },
      { key: 'amount', label: 'Amount', align: 'right', mono: true },
      { key: 'date', label: 'Date', mono: true },
    ],
    rows,
  };
}

async function load527OrganizationsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const raw = await readWholeTable(ctx, 'irs527_form8871', [
    'ein',
    'organization_name',
    'mailing_address_city',
    'mailing_address_state',
    'custodian_name',
    'established_date',
    'insert_datetime_raw',
  ]);
  const rows = transformIrs527OrgRows(raw);
  return {
    title: 'Explore IRS Section 527 political organizations',
    subtitle: 'Political groups registered with the IRS under Section 527. Each group is shown as in its latest registration, most recent first.',
    searchPlaceholder: 'Search organization name, EIN, city, or custodian…',
    sourceTable: 'irs527_form8871',
    tabs: NONPROFIT_TABS,
    activeTab: 'orgs',
    filterLabel: 'State',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 60),
    sourceTotalRows: ctx.tableCount('irs527_form8871'),
    scannedRows: raw.length,
    columns: [
      { key: 'name', label: 'Organization name' },
      { key: 'ein', label: 'IRS EIN', mono: true, officialIdType: 'ein' },
      { key: 'location', label: 'Location' },
      { key: 'custodian', label: 'Records custodian' },
      { key: 'established', label: 'Established', mono: true },
      { key: 'filed', label: 'Latest registration', mono: true },
    ],
    rows,
  };
}

export async function loadNonprofitGrantFlowExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  if (ctx.requestedTab === 'contributions') return load527ContributionsTab(ctx);
  if (ctx.requestedTab === 'expenditures') return load527ExpendituresTab(ctx);
  return load527OrganizationsTab(ctx);
}
