import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import {
  asNumber as n,
  asString as s,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { buildNotFoundDossier } from '../dossierContext.ts';
import { requireReadableSource, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows } from '../keyedReads.ts';
import { formatReportedCount, isUnreadCoverage, sumReported } from '../reportedValues.ts';
import { fmtReportedUsd, reportedAmounts } from '../../reportedText.ts';

export const MEDICARE_PROVIDERS: LookupTable = {
  table: 'cms_medicare_provider',
  keyColumn: 'npi',
  inKeyOrder: true,
  columns: [
    'npi', 'last_or_organization_name', 'first_name', 'specialty', 'city', 'state',
    'beneficiaries', 'services', 'medicare_payment_usd', 'benefit_year',
  ],
};
export const INDUSTRY_PAYMENTS: LookupTable = {
  table: 'cms_open_payments_summaries',
  keyColumn: 'npi',
  inKeyOrder: true,
  columns: [
    'npi', 'program_year', 'name', 'recipient_type', 'state',
    'general_amount_usd', 'research_amount_usd', 'associated_research_amount_usd',
  ],
};

/** Reads a 10-digit National Provider Identifier, or null when the key is anything else. */
export function parseNpi(key: string): string | null {
  const m = key.trim().match(/^(?:npi[\s:#-]*)?(\d{10})$/i);
  return m ? m[1] : null;
}

function describeYears(rows: RawDossierRow[], column: string): string {
  const years = rows.map((r) => s(r[column])).filter(Boolean).sort();
  if (years.length === 0) return '';
  const first = years[0];
  const last = years[years.length - 1];
  return first === last ? first : `${first}–${last}`;
}

function buildMedicareTable(rows: RawDossierRow[]): DataTableSection {
  return {
    id: 'provider-medicare',
    title: 'Paid by Medicare',
    subtitle: 'Yearly totals for patients in Original Medicare. Private Medicare Advantage plans are not included.',
    sourceTable: 'cms_medicare_provider',
    totalMatches: rows.length,
    columns: [
      { key: 'year', label: 'Year', mono: true },
      { key: 'specialty', label: 'Specialty' },
      { key: 'beneficiaries', label: 'Patients', align: 'right', mono: true },
      { key: 'services', label: 'Services', align: 'right', mono: true },
      { key: 'paid', label: 'Medicare paid', align: 'right', mono: true },
    ],
    rows: rows.map((r, idx) => ({
      id: `med-${idx}`,
      cells: {
        year: s(r.benefit_year) || 'Not reported',
        specialty: s(r.specialty) || 'Not reported',
        beneficiaries: formatReportedCount(r.beneficiaries),
        services: formatReportedCount(r.services),
        paid: fmtReportedUsd(r.medicare_payment_usd),
      },
      sortValues: reportedAmounts({ paid: r.medicare_payment_usd }),
    })),
  };
}

function buildIndustryTable(rows: RawDossierRow[]): DataTableSection {
  return {
    id: 'provider-open-payments',
    title: 'Paid by drug and device companies',
    subtitle:
      'What companies reported paying. General covers meals, travel, speaking and consulting. Research led is money paid to an institution for studies this provider led; it is not in the total.',
    sourceTable: 'cms_open_payments_summaries',
    totalMatches: rows.length,
    columns: [
      { key: 'year', label: 'Year', mono: true },
      { key: 'general', label: 'General', align: 'right', mono: true },
      { key: 'research', label: 'Research', align: 'right', mono: true },
      { key: 'total', label: 'Total', align: 'right', mono: true },
      { key: 'associated', label: 'Research led', align: 'right', mono: true },
    ],
    rows: rows.map((r, idx) => {
      const amounts = {
        general: r.general_amount_usd,
        research: r.research_amount_usd,
        total: sumReported([r], ['general_amount_usd', 'research_amount_usd']),
        associated: r.associated_research_amount_usd,
      };
      return {
        id: `op-${idx}`,
        cells: {
          year: s(r.program_year) || 'Not reported',
          general: fmtReportedUsd(amounts.general),
          research: fmtReportedUsd(amounts.research),
          total: fmtReportedUsd(amounts.total),
          associated: fmtReportedUsd(amounts.associated),
        },
        sortValues: reportedAmounts(amounts),
      };
    }),
  };
}

function buildPaymentStat(input: {
  label: string;
  total: number | null;
  years: string;
  coverage?: CoverageState;
  sectionId: string;
  plainNote: string;
  emptyNote: string;
  stafferNote: string;
}): KeyStat {
  const { label, total, years, coverage, sectionId, plainNote, emptyNote, stafferNote } = input;
  if (isUnreadCoverage(coverage)) {
    return { label, value: 'Couldn’t load', coverage, plainNote: 'This was not checked for this visit. Try again later.', stafferNote };
  }
  if (total === null) return { label, value: 'None found', plainNote: emptyNote, stafferNote };
  return {
    label,
    value: formatUsdCompact(total),
    numericValue: total,
    unitKind: 'usd',
    periodLabel: years || undefined,
    scopeNote: years || undefined,
    targetSectionId: sectionId,
    plainNote,
    stafferNote,
  };
}

function describeProvider(input: {
  name: string;
  isOrganization: boolean;
  specialty: string;
  place: string;
  medicarePaid: number | null;
  medicareYears: string;
  industryPaid: number | null;
  industryYears: string;
}): string {
  const place = input.place ? ` in ${input.place}` : '';
  const kind = input.specialty.toLowerCase();
  // An organization's specialty says what it is: "Clinical Laboratory".
  const who = input.isOrganization && kind
    ? ` is ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}${place}`
    : ` is a health care provider${place}${input.specialty ? ` (${input.specialty})` : ''}`;
  const facts = [
    input.medicarePaid !== null
      ? `Medicare paid ${formatUsdCompact(input.medicarePaid)}${input.medicareYears ? ` in ${input.medicareYears}` : ''}.`
      : '',
    input.industryPaid !== null
      ? `Drug and device companies reported paying ${formatUsdCompact(input.industryPaid)}${input.industryYears ? ` in ${input.industryYears}` : ''}.`
      : '',
  ].filter(Boolean);
  return [`${input.name}${who}.`, ...facts].join(' ');
}

export function transformHealthcareProviderDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  medicareRows: RawDossierRow[],
  openPayRows: RawDossierRow[],
  medicareCoverage?: CoverageState,
  openPayCoverage?: CoverageState
): LiveArchetypeDossier | null {
  const npi = parseNpi(key);
  if (!npi) return null;
  const medicare = medicareRows
    .filter((r) => s(r.npi) === npi)
    .sort((a, b) => n(b.benefit_year) - n(a.benefit_year));
  const industry = openPayRows
    .filter((r) => s(r.npi) === npi)
    .sort((a, b) => n(b.program_year) - n(a.program_year));
  if (medicare.length === 0 && industry.length === 0) return null;

  const latest = medicare[0];
  const latestIndustry = industry[0];
  const name =
    normalizeDisplayName(
      latest
        ? `${s(latest.first_name)} ${s(latest.last_or_organization_name)}`.trim()
        : s(latestIndustry?.name)
    ) || `Provider NPI ${npi}`;
  const isOrganization = Boolean(latest) && !s(latest.first_name);
  const specialty = s(latest?.specialty);
  const state = s(latest?.state || latestIndustry?.state);
  const place = [normalizeDisplayName(s(latest?.city)), state].filter(Boolean).join(', ');
  const medicarePaid = sumReported(medicare, ['medicare_payment_usd']);
  const medicareYears = describeYears(medicare, 'benefit_year');
  const industryPaid = sumReported(industry, ['general_amount_usd', 'research_amount_usd']);
  const industryYears = describeYears(industry, 'program_year');
  const nppesUrl = `https://npiregistry.cms.hhs.gov/provider-view/${encodeURIComponent(npi)}`;

  return {
    key: npi,
    archetype: 'healthcare-provider',
    archetypeLabel: spec.label,
    engineGroup: isOrganization ? 'organizations' : spec.engineGroup,
    title: name,
    subtitle: [
      specialty || s(latestIndustry?.recipient_type).replace(/^Covered Recipient\s+/i, '') || 'Healthcare provider',
      place,
      `NPI ${npi}`,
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
    plainSummary: describeProvider({
      name, isOrganization, specialty, place, medicarePaid, medicareYears, industryPaid, industryYears,
    }),
    whyItMatters:
      'Shows what Medicare paid this provider next to what drug and device companies reported paying them.',
    externalLinks: [{ label: 'NPPES NPI registry', url: nppesUrl }],
    identifiersHeading: 'Provider record',
    identifiers: [
      { label: 'NPI', value: npi, system: 'npi', href: nppesUrl },
      ...(specialty ? [{ label: 'Specialty', value: specialty, system: 'plain' }] : []),
      ...(state ? [{ label: 'State', value: state, system: 'plain' }] : []),
    ],
    stats: [
      buildPaymentStat({
        label: 'Medicare payments',
        total: medicarePaid,
        years: medicareYears,
        coverage: medicareCoverage,
        sectionId: 'provider-medicare',
        plainNote: 'What Original Medicare paid this provider.',
        emptyNote: 'No Original Medicare payments are listed for this provider.',
        stafferNote: 'cms_medicare_provider by npi (full key lookup).',
      }),
      buildPaymentStat({
        label: 'Industry payments',
        total: industryPaid,
        years: industryYears,
        coverage: openPayCoverage,
        sectionId: 'provider-open-payments',
        plainNote: 'General and research payments reported by drug and device companies.',
        emptyNote: 'No payments from drug or device companies are listed for this provider.',
        stafferNote: 'cms_open_payments_summaries by npi (full key lookup).',
      }),
    ],
    relationships: [],
    tables: [
      ...(medicare.length > 0 ? [buildMedicareTable(medicare)] : []),
      ...(industry.length > 0 ? [buildIndustryTable(industry)] : []),
    ],
    ddkTables: [
      { tableName: 'cms_medicare_provider', plainRole: 'CMS Medicare provider utilization and payments', filterHint: `npi = '${npi}'` },
      { tableName: 'cms_open_payments_summaries', plainRole: 'CMS Open Payments pharma and device transfers', filterHint: `npi = '${npi}'` },
    ],
  };
}

export async function buildHealthcareProviderDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const npi = parseNpi(key);
  if (!npi) {
    // Thousands of providers share a name, so a name alone never opens someone's payments.
    return {
      ...buildNotFoundDossier(spec, key.trim(), rollupMode),
      plainSummary:
        'Many healthcare providers share a name, so this page opens only with a 10-digit National Provider Identifier (NPI).',
    };
  }
  const [medicare, industry] = await Promise.all([
    readKeyedRows(MEDICARE_PROVIDERS, [npi]),
    readKeyedRows(INDUSTRY_PAYMENTS, [npi]),
  ]);
  if (medicare.rows.length === 0 && industry.rows.length === 0) {
    requireReadableSource(medicare, 'Medicare provider payments');
    requireReadableSource(industry, 'Drug and device company payments');
  }
  return transformHealthcareProviderDossier(
    spec,
    npi,
    rollupMode,
    medicare.rows,
    industry.rows,
    medicare.coverage,
    industry.coverage
  );
}
