import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
  formatIsoDate,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  parseDossierSortableDate,
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

function buildNonprofit527Tables(
  reports: RawDossierRow[],
  contribs: RawDossierRow[],
  exps: RawDossierRow[],
  contribCoverage?: CoverageState,
  expCoverage?: CoverageState
): DataTableSection[] {
  const tables: DataTableSection[] = [];
  if (reports.length > 0) {
    tables.push({
      id: 'irs527-reports',
      title: 'Periodic Form 8872 filings',
      subtitle: 'All reporting periods submitted to the IRS Political Organization Disclosure system, ordered newest first.',
      sourceTable: 'irs527_form8872',
      columns: [
        { key: 'formId', label: 'Form ID', mono: true },
        { key: 'begin', label: 'Period start', mono: true },
        { key: 'end', label: 'Period end', mono: true },
        { key: 'schedA', label: 'Schedule A receipts', align: 'right', mono: true },
        { key: 'schedB', label: 'Schedule B spending', align: 'right', mono: true },
      ],
      rows: reports.slice(0, 60).map((r, idx) => ({
        id: `r527-${idx}`,
        cells: {
          formId: s(r.form_id_number) || '—',
          begin: formatCleanDateToken(s(r.period_begin_date)) || '—',
          end: formatCleanDateToken(s(r.period_end_date)) || '—',
          schedA: n(r.total_sched_a) > 0 ? formatUsdCompact(n(r.total_sched_a)) : '$0',
          schedB: n(r.total_sched_b) > 0 ? formatUsdCompact(n(r.total_sched_b)) : '$0',
        },
      })),
    });
  }
  if (contribs.length > 0 || contribCoverage?.state === 'partial_sample') {
    const scope =
      contribCoverage?.state === 'partial_sample'
        ? `Sampled from the ${contribCoverage.loadedRows.toLocaleString('en-US')} most recent of ${contribCoverage.sourceTotalRows.toLocaleString('en-US')} IRS 527 Schedule A filings (source file is unsorted by EIN; full totals appear in Form 8872 above).`
        : undefined;
    tables.push({
      id: 'irs527-contributions',
      title: 'Sampled itemized contributions (Schedule A)',
      subtitle: 'Itemized donor receipts matched inside the bounded tail sample of IRS 527 Schedule A filings.',
      sourceTable: 'irs527_contributions',
      scopeNote: scope,
      coverage: contribCoverage,
      columns: [
        { key: 'donor', label: 'Contributor' },
        { key: 'employer', label: 'Employer or state' },
        { key: 'date', label: 'Date', mono: true },
        { key: 'amount', label: 'Amount', align: 'right', mono: true },
      ],
      rows: contribs.slice(0, 50).map((c, idx) => ({
        id: `c527-${idx}`,
        cells: {
          donor: normalizeDisplayName(s(c.contributor_name)) || '—',
          employer:
            [normalizeDisplayName(s(c.contributor_employer)), s(c.contributor_address_state)]
              .filter(Boolean)
              .join(' · ') || '—',
          date: formatCleanDateToken(s(c.contribution_date)) || '—',
          amount: formatUsdCompact(n(c.contribution_amount)),
        },
      })),
    });
  }
  if (exps.length > 0 || expCoverage?.state === 'partial_sample') {
    const scope =
      expCoverage?.state === 'partial_sample'
        ? `Sampled from the ${expCoverage.loadedRows.toLocaleString('en-US')} most recent of ${expCoverage.sourceTotalRows.toLocaleString('en-US')} IRS 527 Schedule B filings (source file is unsorted by EIN; full totals appear in Form 8872 above).`
        : undefined;
    tables.push({
      id: 'irs527-expenditures',
      title: 'Sampled itemized expenditures (Schedule B)',
      subtitle: 'Itemized disbursements matched inside the bounded tail sample of IRS 527 Schedule B filings.',
      sourceTable: 'irs527_expenditures',
      scopeNote: scope,
      coverage: expCoverage,
      columns: [
        { key: 'recipient', label: 'Recipient' },
        { key: 'purpose', label: 'Purpose' },
        { key: 'date', label: 'Date', mono: true },
        { key: 'amount', label: 'Amount', align: 'right', mono: true },
      ],
      rows: exps.slice(0, 50).map((e, idx) => ({
        id: `e527-${idx}`,
        cells: {
          recipient: normalizeDisplayName(s(e.recipient_name)) || '—',
          purpose: clip(s(e.expenditure_purpose) || '—', 120),
          date: formatCleanDateToken(s(e.expenditure_date)) || '—',
          amount: formatUsdCompact(n(e.expenditure_amount)),
        },
      })),
    });
  }
  return tables;
}

export function transformNonprofit527Dossier(
  spec: ArchetypeSpec,
  rollupMode: RollupMode,
  matched: RawDossierRow,
  reportRows: RawDossierRow[],
  contribRows: RawDossierRow[],
  expRows: RawDossierRow[],
  contribCoverage?: CoverageState,
  expCoverage?: CoverageState
): LiveArchetypeDossier {
  const ein = s(matched.ein);
  const einDigits = ein.replace(/\D/g, '');
  const orgName = normalizeDisplayName(s(matched.organization_name) || `IRS 527 EIN ${ein}`);

  const rawReports = reportRows
    .filter((r) => s(r.ein).replace(/\D/g, '') === einDigits)
    .sort((a, b) => parseDossierSortableDate(s(b.period_end_date)) - parseDossierSortableDate(s(a.period_end_date)));

  // Deduplicate amended/refiling rows: keep only the latest filing per reporting period
  // (using ISO period dates so Date objects never stringify as day-of-week strings).
  const latestByPeriod = new Map<string, RawDossierRow>();
  for (const r of rawReports) {
    const beginIso = formatIsoDate(r.period_begin_date);
    const endIso = formatIsoDate(r.period_end_date);
    const periodKey =
      beginIso || endIso
        ? `${beginIso}|${endIso}`
        : `form:${s(r.form_id_number) || Math.random()}`;
    const prev = latestByPeriod.get(periodKey);
    if (!prev) {
      latestByPeriod.set(periodKey, r);
      continue;
    }
    const curDt = s(r.insert_datetime_raw);
    const prevDt = s(prev.insert_datetime_raw);
    const curAmd = s(r.amended_report_indicator) === '1' ? 1 : 0;
    const prevAmd = s(prev.amended_report_indicator) === '1' ? 1 : 0;
    const curFid = n(r.form_id_number);
    const prevFid = n(prev.form_id_number);
    const isNewer =
      (curDt && prevDt && curDt !== prevDt
        ? curDt > prevDt
        : curAmd !== prevAmd
          ? curAmd > prevAmd
          : curFid > prevFid);
    if (isNewer) {
      latestByPeriod.set(periodKey, r);
    }
  }
  const reports = Array.from(latestByPeriod.values()).sort(
    (a, b) =>
      parseDossierSortableDate(formatIsoDate(b.period_end_date)) -
      parseDossierSortableDate(formatIsoDate(a.period_end_date))
  );
  const supersededCount = Math.max(0, rawReports.length - reports.length);

  const contribs = contribRows
    .filter((c) => s(c.ein).replace(/\D/g, '') === einDigits)
    .sort((a, b) => n(b.contribution_amount) - n(a.contribution_amount));
  const exps = expRows
    .filter((e) => s(e.ein).replace(/\D/g, '') === einDigits)
    .sort((a, b) => n(b.expenditure_amount) - n(a.expenditure_amount));

  const reportTotalReceipts = reports.reduce((acc, r) => acc + n(r.total_sched_a), 0);
  const reportTotalSpend = reports.reduce((acc, r) => acc + n(r.total_sched_b), 0);

  const effContribCov: CoverageState | undefined =
    contribCoverage?.state === 'partial_sample'
      ? { ...contribCoverage, matchedInSample: contribs.length }
      : contribCoverage;
  const effExpCov: CoverageState | undefined =
    expCoverage?.state === 'partial_sample'
      ? { ...expCoverage, matchedInSample: exps.length }
      : expCoverage;

  const tables = buildNonprofit527Tables(reports, contribs, exps, effContribCov, effExpCov);

  const receiptsCov: CoverageState =
    reports.length > 0
      ? { state: 'complete', count: reports.length }
      : effContribCov ?? { state: 'confirmed_empty' };
  const spendCov: CoverageState =
    reports.length > 0
      ? { state: 'complete', count: reports.length }
      : effExpCov ?? { state: 'confirmed_empty' };
  const receiptsFmt = formatCoverageStatDisplay(receiptsCov);
  const spendFmt = formatCoverageStatDisplay(spendCov);

  return {
    key: ein,
    archetype: 'nonprofit-527',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: orgName,
    subtitle: [
      'IRS Section 527 political organization',
      [s(matched.mailing_address_city), s(matched.mailing_address_state)].filter(Boolean).join(', '),
      ein ? `EIN ${ein}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'irs527_form8871',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${orgName} (EIN ${ein}) is registered under IRS Section 527${s(matched.established_date) ? ` (established ${formatCleanDateToken(s(matched.established_date))})` : ''}. IRS Form 8872 covers ${reports.length} distinct reporting periods${supersededCount > 0 ? ` (${supersededCount} superseded earlier or amended filings excluded from totals)` : ''}, totaling ${formatUsdCompact(reportTotalReceipts)} in Schedule A receipts and ${formatUsdCompact(reportTotalSpend)} in Schedule B spending.`,
    whyItMatters:
      'Section 527 organizations report fundraising and political spending directly to the IRS rather than the FEC.',
    externalLinks: [
      {
        label: 'IRS 527 political organization search',
        url: 'https://forms.irs.gov/app/pod/basicSearch/search',
      },
    ],
    identifiersHeading: 'IRS 527 registration',
    identifiers: [
      { label: 'IRS EIN', value: ein, system: 'plain' },
      ...(s(matched.custodian_name)
        ? [{ label: 'Custodian', value: normalizeDisplayName(s(matched.custodian_name)), system: 'plain' }]
        : []),
      ...(s(matched.established_date)
        ? [{ label: 'Established', value: formatCleanDateToken(s(matched.established_date)), system: 'plain' }]
        : []),
    ],
    stats: [
      {
        label: 'Form 8872 periods',
        value: reports.length.toLocaleString('en-US'),
        numericValue: reports.length,
        unitKind: 'count',
        scopeNote:
          supersededCount > 0
            ? `${rawReports.length.toLocaleString('en-US')} filings · ${supersededCount.toLocaleString('en-US')} superseded excluded`
            : undefined,
        coverage: { state: 'complete', count: reports.length },
        targetSectionId: reports.length > 0 ? 'irs527-reports' : undefined,
        plainNote: 'Distinct Form 8872 reporting periods (latest filing kept per period).',
        stafferNote: 'irs527_form8872 deduplicated by EIN + period_begin_date + period_end_date.',
      },
      {
        label: 'Reported receipts',
        value: reports.length > 0 ? formatUsdCompact(reportTotalReceipts) : receiptsFmt.displayValue,
        numericValue: reports.length > 0 ? reportTotalReceipts : undefined,
        unitKind: 'usd',
        scopeNote: reports.length > 0 ? 'Latest filing per period' : receiptsFmt.scopeNote,
        coverage: receiptsCov,
        targetSectionId: reports.length > 0 ? 'irs527-reports' : contribs.length > 0 ? 'irs527-contributions' : undefined,
        plainNote:
          reports.length > 0
            ? 'Summed Schedule A receipts using the latest Form 8872 filing per reporting period.'
            : 'Form 8872 summary unavailable; itemized Schedule A table is a bounded sample.',
        stafferNote: 'irs527_form8872.total_sched_a deduplicated per reporting period.',
      },
      {
        label: 'Reported spending',
        value: reports.length > 0 ? formatUsdCompact(reportTotalSpend) : spendFmt.displayValue,
        numericValue: reports.length > 0 ? reportTotalSpend : undefined,
        unitKind: 'usd',
        scopeNote: reports.length > 0 ? 'Latest filing per period' : spendFmt.scopeNote,
        coverage: spendCov,
        targetSectionId: reports.length > 0 ? 'irs527-reports' : exps.length > 0 ? 'irs527-expenditures' : undefined,
        plainNote:
          reports.length > 0
            ? 'Summed Schedule B spending using the latest Form 8872 filing per reporting period.'
            : 'Form 8872 summary unavailable; itemized Schedule B table is a bounded sample.',
        stafferNote: 'irs527_form8872.total_sched_b deduplicated per reporting period.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'irs527_form8871', plainRole: 'IRS Section 527 political organization notices of status' },
      { tableName: 'irs527_form8872', plainRole: 'Periodic Form 8872 receipts and spending totals' },
      { tableName: 'irs527_contributions', plainRole: 'Schedule A itemized contributions' },
      { tableName: 'irs527_expenditures', plainRole: 'Schedule B itemized expenditures' },
    ],
  };
}

export async function buildNonprofit527Dossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const orgsSlice = await readCachedDossierSlice(
    'irs527_form8871',
    [
      'ein',
      'organization_name',
      'mailing_address_1',
      'mailing_address_city',
      'mailing_address_state',
      'established_date',
      'custodian_name',
    ],
    80000,
    true
  );
  const orgs = orgsSlice.rows;
  if (!orgs.length) return null;

  const trimmed = key.trim();
  const digits = trimmed.replace(/\D/g, '');
  const lower = trimmed.toLowerCase();

  const matched =
    orgs.find((o) => digits.length >= 8 && s(o.ein).replace(/\D/g, '') === digits) ??
    orgs.find((o) => s(o.organization_name).toLowerCase() === lower) ??
    orgs.find((o) => lower.length >= 5 && s(o.organization_name).toLowerCase().includes(lower));

  if (!matched) return null;

  const [reportsSlice, contribSlice, expSlice] = await Promise.all([
    readCachedDossierSlice(
      'irs527_form8872',
      ['form_id_number', 'ein', 'organization_name', 'period_begin_date', 'period_end_date', 'amended_report_indicator', 'insert_datetime_raw', 'total_sched_a', 'total_sched_b'],
      60000,
      false
    ),
    readCachedDossierSlice(
      'irs527_contributions',
      ['org_name', 'ein', 'contributor_name', 'contributor_address_state', 'contributor_employer', 'contribution_amount', 'contribution_date'],
      18000,
      true
    ),
    readCachedDossierSlice(
      'irs527_expenditures',
      ['org_name', 'ein', 'recipient_name', 'expenditure_amount', 'expenditure_date', 'expenditure_purpose'],
      18000,
      true
    ),
  ]);

  return transformNonprofit527Dossier(
    spec,
    rollupMode,
    matched,
    reportsSlice.rows,
    contribSlice.rows,
    expSlice.rows,
    contribSlice.coverage,
    expSlice.coverage
  );
}
