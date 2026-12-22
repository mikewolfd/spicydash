import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asOptionalNumber as optNum,
  asString as s,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { logDegradedRead } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import {
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

export function transformHealthcareProviderDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  medicareRows: RawDossierRow[],
  openPayRows: RawDossierRow[],
  medicareCoverage?: CoverageState,
  openPayCoverage?: CoverageState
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

  const effMedCov: CoverageState =
    medicareCoverage?.state === 'partial_sample' || medicareCoverage?.state === 'failed' || medicareCoverage?.state === 'not_loaded'
      ? medicareCoverage
      : medMatches.length > 0
        ? { state: 'complete', count: medMatches.length }
        : { state: 'confirmed_empty' };
  const effPayCov: CoverageState =
    openPayCoverage?.state === 'partial_sample' || openPayCoverage?.state === 'failed' || openPayCoverage?.state === 'not_loaded'
      ? openPayCoverage
      : payMatches.length > 0
        ? { state: 'complete', count: payMatches.length }
        : { state: 'confirmed_empty' };

  const medFmt = formatCoverageStatDisplay(effMedCov);
  const payFmt = formatCoverageStatDisplay(effPayCov);

  const totalMedicarePaid = medMatches.reduce((acc, r) => acc + n(r.medicare_payment_usd), 0);
  const totalOpenPay = payMatches.reduce(
    (acc, r) => acc + Math.max(n(r.category_amount_usd), n(r.general_amount_usd) + n(r.research_amount_usd)),
    0
  );

  const medStatVal =
    medMatches.length === 0
      ? effMedCov.state === 'confirmed_empty'
        ? 'Not reported'
        : medFmt.displayValue
      : effMedCov.state === 'complete'
        ? formatUsdCompact(totalMedicarePaid)
        : medFmt.displayValue;
  const payStatVal =
    payMatches.length === 0
      ? effPayCov.state === 'confirmed_empty'
        ? 'Not reported'
        : payFmt.displayValue
      : effPayCov.state === 'complete'
        ? formatUsdCompact(totalOpenPay)
        : payFmt.displayValue;

  const tables: DataTableSection[] = [];
  if (medMatches.length > 0) {
    tables.push({
      id: 'provider-medicare',
      title: 'Medicare fee-for-service utilization and payments',
      subtitle: 'Annual CMS Medicare billing totals, beneficiaries served, and reimbursements.',
      sourceTable: 'cms_medicare_provider',
      coverage: effMedCov,
      columns: [
        { key: 'year', label: 'Year', mono: true },
        { key: 'specialty', label: 'Specialty' },
        { key: 'beneficiaries', label: 'Beneficiaries', align: 'right', mono: true },
        { key: 'services', label: 'Services', align: 'right', mono: true },
        { key: 'paid', label: 'Medicare paid', align: 'right', mono: true },
      ],
      rows: medMatches.map((r, idx) => {
        const ben = optNum(r.beneficiaries);
        const srv = optNum(r.services);
        const paid = optNum(r.medicare_payment_usd);
        return {
          id: `med-${idx}`,
          cells: {
            year: s(r.benefit_year) || '—',
            specialty: s(r.specialty) || '—',
            beneficiaries: ben === null ? 'Not reported' : ben.toLocaleString('en-US'),
            services: srv === null ? 'Not reported' : srv.toLocaleString('en-US'),
            paid: paid === null ? 'Not reported' : formatUsdCompact(paid),
          },
        };
      }),
    });
  }

  if (payMatches.length > 0) {
    tables.push({
      id: 'provider-open-payments',
      title: 'CMS Open Payments industry transfers',
      subtitle: 'General and research payments reported by pharmaceutical and medical device manufacturers.',
      sourceTable: 'cms_open_payments_summaries',
      totalMatches: payMatches.length,
      coverage: effPayCov,
      columns: [
        { key: 'year', label: 'Program year', mono: true },
        { key: 'category', label: 'Payment category' },
        { key: 'general', label: 'General', align: 'right', mono: true },
        { key: 'research', label: 'Research', align: 'right', mono: true },
        { key: 'total', label: 'Category total', align: 'right', mono: true },
      ],
      rows: payMatches.slice(0, 60).map((r, idx) => {
        const gen = optNum(r.general_amount_usd);
        const res = optNum(r.research_amount_usd);
        const tot = optNum(r.category_amount_usd);
        return {
          id: `op-${idx}`,
          cells: {
            year: s(r.program_year) || '—',
            category: s(r.payment_category) || s(r.recipient_type) || 'Industry payment',
            general: gen === null ? 'Not reported' : formatUsdCompact(gen),
            research: res === null ? 'Not reported' : formatUsdCompact(res),
            total: tot === null ? 'Not reported' : formatUsdCompact(tot),
          },
        };
      }),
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
      s(firstMed?.specialty) || s(firstPay?.recipient_type) || 'Healthcare provider',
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
    plainSummary: `${displayName}${npi ? ` (NPI ${npi})` : ''} appears in CMS Medicare or Open Payments public disclosures across ${medMatches.length} Medicare utilization ${medMatches.length === 1 ? 'record' : 'records'} and ${payMatches.length} Open Payments summary ${payMatches.length === 1 ? 'record' : 'records'}.`,
    whyItMatters:
      'Pairs federal Medicare billing volume with manufacturer transfers reported under the Physician Payments Sunshine Act.',
    externalLinks: nppesUrl ? [{ label: 'NPPES NPI registry', url: nppesUrl }] : [],
    identifiersHeading: 'Provider record',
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
        value: medStatVal,
        scopeNote: effMedCov.state === 'partial_sample' ? medFmt.scopeNote : undefined,
        coverage: effMedCov,
        targetSectionId: medMatches.length > 0 ? 'provider-medicare' : undefined,
        plainNote:
          effMedCov.state === 'partial_sample'
            ? `Name search checked ${effMedCov.loadedRows.toLocaleString('en-US')} of ${effMedCov.sourceTotalRows.toLocaleString('en-US')} rows; open by 10-digit NPI for exact full-table totals.`
            : 'Summed Medicare reimbursements matched by NPI across the full table.',
        stafferNote: 'cms_medicare_provider by npi (row-group filtered).',
      },
      {
        label: 'Industry payments',
        value: payStatVal,
        scopeNote: effPayCov.state === 'partial_sample' ? payFmt.scopeNote : undefined,
        coverage: effPayCov,
        targetSectionId: payMatches.length > 0 ? 'provider-open-payments' : undefined,
        plainNote:
          effPayCov.state === 'partial_sample'
            ? `Name search checked ${effPayCov.loadedRows.toLocaleString('en-US')} of ${effPayCov.sourceTotalRows.toLocaleString('en-US')} rows; open by 10-digit NPI for exact full-table totals.`
            : 'CMS Open Payments transfers matched by NPI across the full table.',
        stafferNote: 'cms_open_payments_summaries by npi (row-group filtered).',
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
  const digits = key.trim().replace(/\D/g, '');
  const medCols = [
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
  ];
  const payCols = [
    'program_year',
    'name',
    'recipient_type',
    'npi',
    'state',
    'payment_category',
    'general_amount_usd',
    'research_amount_usd',
    'category_amount_usd',
  ];

  if (digits.length === 10) {
    const manifest = await getLiveManifest();
    const [medRes, payRes] = await Promise.all([
      readRowsByRowGroupKey<RawDossierRow>(manifest, 'cms_medicare_provider', 'npi', [digits], medCols).catch(
        (err) => {
          logDegradedRead('healthcareProviderDossier', 'cms_medicare_provider', err);
          return {
            rows: [] as RawDossierRow[],
            coverage: { state: 'failed' as const, reason: 'Could not read cms_medicare_provider.' },
          };
        }
      ),
      readRowsByRowGroupKey<RawDossierRow>(manifest, 'cms_open_payments_summaries', 'npi', [digits], payCols).catch(
        (err) => {
          logDegradedRead('healthcareProviderDossier', 'cms_open_payments_summaries', err);
          return {
            rows: [] as RawDossierRow[],
            coverage: { state: 'failed' as const, reason: 'Could not read cms_open_payments_summaries.' },
          };
        }
      ),
    ]);
    return transformHealthcareProviderDossier(
      spec,
      key,
      rollupMode,
      medRes.rows,
      payRes.rows,
      medRes.coverage,
      payRes.coverage
    );
  }

  const [medicareSlice, openPaySlice] = await Promise.all([
    readCachedDossierSlice('cms_medicare_provider', medCols, 18000),
    readCachedDossierSlice('cms_open_payments_summaries', payCols, 18000),
  ]);

  // If the name matched a row inside the sampled slice, upgrade immediately by its 10-digit NPI
  const lower = key.trim().toLowerCase();
  const sampleHit =
    medicareSlice.rows.find((r) => {
      const full = `${s(r.first_name)} ${s(r.last_or_organization_name)}`.trim().toLowerCase();
      return full === lower || s(r.last_or_organization_name).toLowerCase() === lower;
    }) ?? openPaySlice.rows.find((r) => s(r.name).toLowerCase() === lower);
  const resolvedNpi = s(sampleHit?.npi).replace(/\D/g, '');
  if (resolvedNpi.length === 10) {
    return buildHealthcareProviderDossier(spec, resolvedNpi, rollupMode);
  }

  return transformHealthcareProviderDossier(
    spec,
    key,
    rollupMode,
    medicareSlice.rows,
    openPaySlice.rows,
    medicareSlice.coverage,
    openPaySlice.coverage
  );
}
