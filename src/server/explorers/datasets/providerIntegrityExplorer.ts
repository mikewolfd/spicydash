import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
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
  describeYearRange,
  formatCountOrNotReported,
  formatUsdOrNotReported,
  NOT_REPORTED,
  sortKeyOrEmpty,
} from './explorerDatasetHelpers.ts';

const PROVIDER_TABS: DashboardExplorerTab[] = [
  { id: 'payments', label: 'Industry payments', sourceTable: 'cms_open_payments_summaries' },
  { id: 'providers', label: 'Medicare clinicians', sourceTable: 'cms_medicare_provider' },
];

/** Both source tables hold about a million rows, so these tabs show a sample. */
const SAMPLE_ROWS = 2000;

/**
 * Sample rows are listed by name. Listing them by amount would look like a national ranking,
 * and the best-paid people are most likely not in the sample.
 */
function byCell(key: string) {
  return (a: ExplorerRow, b: ExplorerRow) => a.cells[key].localeCompare(b.cells[key]);
}

export function transformOpenPaymentsSummaryRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .map((r, i): ExplorerRow => {
      const npi = s(r.npi);
      const state = s(r.state).toUpperCase() || NOT_REPORTED;
      return {
        id: `op-sum-${s(r.observation_id) || i}`,
        _filterVal: state,
        cells: {
          recipient: normalizeDisplayName(s(r.name)) || (npi ? `NPI ${npi}` : NOT_REPORTED),
          type: normalizeDisplayName(s(r.recipient_type)) || NOT_REPORTED,
          state,
          general: formatUsdOrNotReported(r.general_amount_usd),
          research: formatUsdOrNotReported(r.research_amount_usd),
          year: s(r.program_year) || NOT_REPORTED,
        },
        ...(npi
          ? { cellDestinations: { recipient: { kind: 'archetype', archetype: 'healthcare-provider', key: npi } } }
          : {}),
        sortValues: {
          general: sortKeyOrEmpty(r.general_amount_usd),
          research: sortKeyOrEmpty(r.research_amount_usd),
          year: sortKeyOrEmpty(r.program_year),
        },
      };
    })
    .sort(byCell('recipient'));
}

export function transformMedicareProviderRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.npi))
    .map((r): ExplorerRow => {
      const npi = s(r.npi);
      const name = normalizeDisplayName(
        [s(r.first_name), s(r.last_or_organization_name)].filter(Boolean).join(' ')
      );
      const state = s(r.state).toUpperCase();
      return {
        id: `med-prov-${npi}`,
        _filterVal: state || NOT_REPORTED,
        cells: {
          provider: name || `NPI ${npi}`,
          npi,
          specialty: normalizeDisplayName(s(r.specialty)) || NOT_REPORTED,
          location: [normalizeDisplayName(s(r.city)), state].filter(Boolean).join(', ') || NOT_REPORTED,
          beneficiaries: formatCountOrNotReported(r.beneficiaries),
          payment: formatUsdOrNotReported(r.medicare_payment_usd),
        },
        cellDestinations: {
          provider: { kind: 'archetype', archetype: 'healthcare-provider', key: npi },
        },
        sortValues: {
          payment: sortKeyOrEmpty(r.medicare_payment_usd),
          beneficiaries: sortKeyOrEmpty(r.beneficiaries),
        },
      };
    })
    .sort(byCell('provider'));
}

async function loadPaymentsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'cms_open_payments_summaries',
    ['observation_id', 'program_year', 'name', 'recipient_type', 'npi', 'state', 'general_amount_usd', 'research_amount_usd'],
    SAMPLE_ROWS,
    SAMPLE_ROWS
  );
  const rows = transformOpenPaymentsSummaryRows(raw);
  const years = describeYearRange(raw.map((r) => r.program_year));
  return {
    title: 'Explore Medicare clinicians and industry Open Payments',
    subtitle: `A sample of clinicians and what drug and device makers reported paying them${years ? ` in ${years}` : ''}.`,
    searchPlaceholder: 'Filter this sample by clinician, NPI, or state…',
    sourceTable: 'cms_open_payments_summaries',
    tabs: PROVIDER_TABS,
    activeTab: 'payments',
    filterLabel: 'State',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 60),
    sourceTotalRows: ctx.tableCount('cms_open_payments_summaries'),
    scannedRows: raw.length,
    scopeNote: describeSampleScope('payment records'),
    columns: [
      { key: 'recipient', label: 'Clinician or recipient' },
      { key: 'type', label: 'Recipient type' },
      { key: 'state', label: 'State', mono: true },
      { key: 'general', label: 'General payments', align: 'right', mono: true },
      { key: 'research', label: 'Research payments', align: 'right', mono: true },
      { key: 'year', label: 'Year', align: 'right', mono: true },
    ],
    rows,
  };
}

async function loadProvidersTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'cms_medicare_provider',
    ['npi', 'last_or_organization_name', 'first_name', 'specialty', 'city', 'state', 'beneficiaries', 'medicare_payment_usd', 'benefit_year'],
    SAMPLE_ROWS,
    SAMPLE_ROWS
  );
  const rows = transformMedicareProviderRows(raw);
  const years = describeYearRange(raw.map((r) => r.benefit_year));
  return {
    title: 'Explore Medicare clinicians and industry Open Payments',
    subtitle: `A sample of clinicians and practices that billed Original Medicare${years ? ` in ${years}` : ''}, with patients seen and the amount Medicare paid.`,
    searchPlaceholder: 'Filter this sample by clinician, NPI, specialty, city, or state…',
    sourceTable: 'cms_medicare_provider',
    tabs: PROVIDER_TABS,
    activeTab: 'providers',
    filterLabel: 'State',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 60),
    sourceTotalRows: ctx.tableCount('cms_medicare_provider'),
    scannedRows: raw.length,
    scopeNote: describeSampleScope('Medicare clinicians'),
    columns: [
      { key: 'provider', label: 'Clinician or practice' },
      { key: 'npi', label: 'NPI', mono: true },
      { key: 'specialty', label: 'Specialty' },
      { key: 'location', label: 'Location' },
      { key: 'beneficiaries', label: 'Medicare patients', align: 'right', mono: true },
      { key: 'payment', label: 'Medicare paid', align: 'right', mono: true },
    ],
    rows,
  };
}

export async function loadProviderIntegrityExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  return ctx.requestedTab === 'providers' ? loadProvidersTab(ctx) : loadPaymentsTab(ctx);
}
