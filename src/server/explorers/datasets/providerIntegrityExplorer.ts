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

const PROVIDER_TABS: DashboardExplorerTab[] = [
  { id: 'providers', label: 'Medicare providers (NPI)', sourceTable: 'cms_medicare_provider' },
  { id: 'payments', label: 'Open Payments summaries', sourceTable: 'cms_open_payments_summaries' },
];

export function transformOpenPaymentsSummaryRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .sort(
      (a, b) =>
        n(b.general_amount_usd) + n(b.research_amount_usd) -
        (n(a.general_amount_usd) + n(a.research_amount_usd))
    )
    .map((r, i) => {
      const gen = n(r.general_amount_usd);
      const res = n(r.research_amount_usd);
      const tot = Math.max(gen + res, n(r.category_amount_usd));
      const npi = s(r.npi);
      const st = s(r.state).toUpperCase();
      return {
        id: `op-sum-${s(r.observation_id) || i}`,
        _filterVal: st || 'Other',
        cells: {
          recipient: normalizeDisplayName(s(r.name, npi || 'Recipient')),
          type: normalizeDisplayName(s(r.recipient_type, 'Clinician or organization')),
          state: st || '—',
          general: fmtExplorerUsd(gen),
          research: fmtExplorerUsd(res),
          year: s(r.program_year) || '—',
        },
        cellDestinations: npi
          ? { recipient: { kind: 'archetype', archetype: 'healthcare-provider', key: npi } }
          : undefined,
        sortValues: { general: gen, research: res, total: tot },
      };
    });
}

export function transformMedicareProviderRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.npi))
    .sort((a, b) => n(b.medicare_payment_usd) - n(a.medicare_payment_usd))
    .map((r) => {
      const npi = s(r.npi);
      const name = normalizeDisplayName(
        [s(r.first_name), s(r.last_or_organization_name)].filter(Boolean).join(' ')
      );
      const st = s(r.state).toUpperCase();
      const pay = n(r.medicare_payment_usd);
      return {
        id: `med-prov-${npi}`,
        _filterVal: st || 'Other',
        cells: {
          provider: name || `NPI ${npi}`,
          npi,
          specialty: normalizeDisplayName(s(r.specialty, 'Provider')),
          location: [normalizeDisplayName(s(r.city)), st].filter(Boolean).join(', ') || '—',
          beneficiaries: n(r.beneficiaries).toLocaleString('en-US'),
          payment: fmtExplorerUsd(pay),
        },
        cellDestinations: {
          provider: { kind: 'archetype', archetype: 'healthcare-provider', key: npi },
        },
        sortValues: { payment: pay, beneficiaries: n(r.beneficiaries) },
      };
    });
}

export async function loadProviderIntegrityExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = PROVIDER_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'providers';

  if (activeTab === 'payments') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'cms_open_payments_summaries',
      ['observation_id', 'program_year', 'name', 'recipient_type', 'npi', 'state', 'general_amount_usd', 'research_amount_usd', 'category_amount_usd'],
      2000,
      3000
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformOpenPaymentsSummaryRows(raw);
    return {
      title: 'Explore Medicare clinicians and industry Open Payments',
      subtitle: 'General and research payments from drug and device makers disclosed in CMS Open Payments.',
      searchPlaceholder: 'Search clinician, hospital, NPI, or state…',
      sourceTable: 'cms_open_payments_summaries',
      tabs: PROVIDER_TABS,
      activeTab,
      filterLabel: 'State',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 25),
      sourceTotalRows: ctx.tableCount('cms_open_payments_summaries'),
      scannedRows: raw.length,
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

  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'cms_medicare_provider',
    ['npi', 'last_or_organization_name', 'first_name', 'specialty', 'city', 'state', 'beneficiaries', 'services', 'medicare_payment_usd'],
    2000,
    3000
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformMedicareProviderRows(raw);
  return {
    title: 'Explore Medicare clinicians and industry Open Payments',
    subtitle: 'Named Medicare billing clinicians and medical practices by NPI, specialty, and Medicare reimbursement.',
    searchPlaceholder: 'Search clinician name, NPI, specialty, city, or state…',
    sourceTable: 'cms_medicare_provider',
    tabs: PROVIDER_TABS,
    activeTab,
    filterLabel: 'State',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 25),
    sourceTotalRows: ctx.tableCount('cms_medicare_provider'),
    scannedRows: raw.length,
    columns: [
      { key: 'provider', label: 'Clinician or practice' },
      { key: 'npi', label: 'NPI', mono: true },
      { key: 'specialty', label: 'Specialty' },
      { key: 'location', label: 'Location' },
      { key: 'beneficiaries', label: 'Patients', align: 'right', mono: true },
      { key: 'payment', label: 'Medicare paid', align: 'right', mono: true },
    ],
    rows,
  };
}
