import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

export function transformHealthcareProviderDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  medicareRows: RawDossierRow[],
  openPayRows: RawDossierRow[]
): LiveArchetypeDossier | null {
  const trimmed = key.trim();
  const digits = trimmed.replace(/\D/g, '');
  const lower = trimmed.toLowerCase();

  const medMatches = medicareRows.filter((r) => {
    if (digits.length === 10 && s(r.npi) === digits) return true;
    const full = `${s(r.first_name)} ${s(r.last_or_organization_name)}`.trim().toLowerCase();
    return full === lower || s(r.last_or_organization_name).toLowerCase() === lower;
  });

  const payMatches = openPayRows.filter((r) => {
    if (digits.length === 10 && s(r.npi) === digits) return true;
    return s(r.name).toLowerCase() === lower;
  });

  if (!medMatches.length && !payMatches.length) return null;

  const firstMed = medMatches[0];
  const firstPay = payMatches[0];
  const npi = s(firstMed?.npi || firstPay?.npi || digits);
  const displayName = normalizeDisplayName(
    firstMed
      ? `${s(firstMed.first_name)} ${s(firstMed.last_or_organization_name)}`.trim()
      : s(firstPay?.name) || `Provider NPI ${npi}`
  );

  const totalMedicarePaid = medMatches.reduce((acc, r) => acc + n(r.medicare_payment_usd), 0);
  const totalOpenPay = payMatches.reduce(
    (acc, r) => acc + Math.max(n(r.category_amount_usd), n(r.general_amount_usd) + n(r.research_amount_usd)),
    0
  );

  const tables: DataTableSection[] = [];
  if (medMatches.length > 0) {
    tables.push({
      id: 'provider-medicare',
      title: 'Medicare Fee-for-Service Utilization & Payments',
      subtitle: 'Annual CMS Medicare billing totals, beneficiaries served, and reimbursements.',
      sourceTable: 'cms_medicare_provider',
      columns: [
        { key: 'year', label: 'Year', mono: true },
        { key: 'specialty', label: 'Specialty' },
        { key: 'beneficiaries', label: 'Beneficiaries', align: 'right', mono: true },
        { key: 'services', label: 'Services', align: 'right', mono: true },
        { key: 'paid', label: 'Medicare Paid', align: 'right', mono: true },
      ],
      rows: medMatches.map((r, idx) => ({
        id: `med-${idx}`,
        cells: {
          year: s(r.benefit_year) || '—',
          specialty: s(r.specialty) || '—',
          beneficiaries: n(r.beneficiaries).toLocaleString('en-US'),
          services: n(r.services).toLocaleString('en-US'),
          paid: formatUsdCompact(n(r.medicare_payment_usd)),
        },
      })),
    });
  }

  if (payMatches.length > 0) {
    tables.push({
      id: 'provider-open-payments',
      title: 'CMS Open Payments Industry Transfers',
      subtitle: 'General and research payments reported by pharmaceutical and medical device manufacturers.',
      sourceTable: 'cms_open_payments_summaries',
      columns: [
        { key: 'year', label: 'Program Year', mono: true },
        { key: 'category', label: 'Payment Category' },
        { key: 'general', label: 'General', align: 'right', mono: true },
        { key: 'research', label: 'Research', align: 'right', mono: true },
        { key: 'total', label: 'Category Total', align: 'right', mono: true },
      ],
      rows: payMatches.slice(0, 60).map((r, idx) => ({
        id: `op-${idx}`,
        cells: {
          year: s(r.program_year) || '—',
          category: s(r.payment_category) || s(r.recipient_type) || 'Industry Payment',
          general: formatUsdCompact(n(r.general_amount_usd)),
          research: formatUsdCompact(n(r.research_amount_usd)),
          total: formatUsdCompact(n(r.category_amount_usd)),
        },
      })),
    });
  }

  const nppesUrl = npi
    ? `https://npiregistry.cms.hhs.gov/provider-view/${encodeURIComponent(npi)}`
    : undefined;

  return {
    key: npi || displayName,
    archetype: 'healthcare-provider',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: displayName,
    subtitle: [
      s(firstMed?.specialty) || s(firstPay?.recipient_type) || 'Healthcare Provider',
      [s(firstMed?.city), s(firstMed?.state || firstPay?.state)].filter(Boolean).join(', '),
      npi ? `NPI ${npi}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'cms_medicare_provider',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${displayName}${npi ? ` (NPI ${npi})` : ''} appears in CMS Medicare and/or Open Payments public disclosures across ${medMatches.length} Medicare utilization ${medMatches.length === 1 ? 'record' : 'records'} and ${payMatches.length} Open Payments summary ${payMatches.length === 1 ? 'record' : 'records'}.`,
    whyItMatters:
      'Pairs federal Medicare billing volume with manufacturer transfers reported under the Physician Payments Sunshine Act.',
    externalLinks: nppesUrl ? [{ label: 'NPPES NPI Registry', url: nppesUrl }] : [],
    identifiersHeading: 'Provider Record',
    identifiers: [
      ...(npi ? [{ label: 'NPI', value: npi, system: 'npi', href: nppesUrl }] : []),
      ...(s(firstMed?.specialty) ? [{ label: 'Specialty', value: s(firstMed?.specialty), system: 'plain' }] : []),
      ...(s(firstMed?.state || firstPay?.state)
        ? [{ label: 'State', value: s(firstMed?.state || firstPay?.state), system: 'plain' }]
        : []),
    ],
    stats: [
      {
        label: 'Medicare payments',
        value: formatUsdCompact(totalMedicarePaid),
        targetSectionId: medMatches.length > 0 ? 'provider-medicare' : undefined,
        plainNote: 'Summed Medicare reimbursements in indexed records.',
        stafferNote: 'cms_medicare_provider medicare_payment_usd.',
      },
      {
        label: 'Industry payments',
        value: formatUsdCompact(totalOpenPay),
        targetSectionId: payMatches.length > 0 ? 'provider-open-payments' : undefined,
        plainNote: 'CMS Open Payments transfers from drug/device makers.',
        stafferNote: 'cms_open_payments_summaries.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'cms_medicare_provider', plainRole: 'CMS Medicare provider utilization and payments' },
      { tableName: 'cms_open_payments_summaries', plainRole: 'CMS Open Payments pharma and device transfers' },
    ],
  };
}

export async function buildHealthcareProviderDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [medicareSlice, openPaySlice] = await Promise.all([
    readCachedDossierSlice(
      'cms_medicare_provider',
      [
        'npi',
        'last_or_organization_name',
        'first_name',
        'entity_type',
        'specialty',
        'city',
        'state',
        'beneficiaries',
        'services',
        'submitted_charges_usd',
        'allowed_amount_usd',
        'medicare_payment_usd',
        'benefit_year',
      ],
      18000
    ),
    readCachedDossierSlice(
      'cms_open_payments_summaries',
      [
        'program_year',
        'name',
        'recipient_type',
        'npi',
        'state',
        'payment_category',
        'general_amount_usd',
        'research_amount_usd',
        'category_amount_usd',
      ],
      18000
    ),
  ]);

  return transformHealthcareProviderDossier(spec, key, rollupMode, medicareSlice.rows, openPaySlice.rows);
}
