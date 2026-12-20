import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  parseDossierSortableDate,
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

function buildNonprofit527Tables(
  reports: RawDossierRow[],
  contribs: RawDossierRow[],
  exps: RawDossierRow[]
): DataTableSection[] {
  const tables: DataTableSection[] = [];
  if (reports.length > 0) {
    tables.push({
      id: 'irs527-reports',
      title: 'Periodic Form 8872 Filings',
      subtitle: 'All reporting periods submitted to the IRS Political Organization Disclosure system, ordered newest first.',
      sourceTable: 'irs527_form8872',
      columns: [
        { key: 'formId', label: 'Form ID', mono: true },
        { key: 'begin', label: 'Period Start', mono: true },
        { key: 'end', label: 'Period End', mono: true },
        { key: 'schedA', label: 'Schedule A Receipts', align: 'right', mono: true },
        { key: 'schedB', label: 'Schedule B Spending', align: 'right', mono: true },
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
  if (contribs.length > 0) {
    tables.push({
      id: 'irs527-contributions',
      title: 'Top Indexed Contributions (Schedule A)',
      subtitle: 'Largest itemized donor receipts from the recent indexed IRS 527 filing slice.',
      sourceTable: 'irs527_contributions',
      columns: [
        { key: 'donor', label: 'Contributor' },
        { key: 'employer', label: 'Employer / State' },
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
  if (exps.length > 0) {
    tables.push({
      id: 'irs527-expenditures',
      title: 'Top Indexed Expenditures (Schedule B)',
      subtitle: 'Largest itemized disbursements from the recent indexed IRS 527 filing slice.',
      sourceTable: 'irs527_expenditures',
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
  expRows: RawDossierRow[]
): LiveArchetypeDossier {
  const ein = s(matched.ein);
  const einDigits = ein.replace(/\D/g, '');
  const orgName = normalizeDisplayName(s(matched.organization_name) || `IRS 527 EIN ${ein}`);

  const reports = reportRows
    .filter((r) => s(r.ein).replace(/\D/g, '') === einDigits)
    .sort((a, b) => parseDossierSortableDate(s(b.period_end_date)) - parseDossierSortableDate(s(a.period_end_date)));
  const contribs = contribRows
    .filter((c) => s(c.ein).replace(/\D/g, '') === einDigits)
    .sort((a, b) => n(b.contribution_amount) - n(a.contribution_amount));
  const exps = expRows
    .filter((e) => s(e.ein).replace(/\D/g, '') === einDigits)
    .sort((a, b) => n(b.expenditure_amount) - n(a.expenditure_amount));

  const reportTotalReceipts = reports.reduce((acc, r) => acc + n(r.total_sched_a), 0);
  const reportTotalSpend = reports.reduce((acc, r) => acc + n(r.total_sched_b), 0);
  const totalContrib = Math.max(reportTotalReceipts, contribs.reduce((acc, c) => acc + n(c.contribution_amount), 0));
  const totalExp = Math.max(reportTotalSpend, exps.reduce((acc, e) => acc + n(e.expenditure_amount), 0));

  const tables = buildNonprofit527Tables(reports, contribs, exps);

  return {
    key: ein,
    archetype: 'nonprofit-527',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: orgName,
    subtitle: [
      'IRS Section 527 Political Organization',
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
    plainSummary: `${orgName} (EIN ${ein}) is registered under IRS Section 527${s(matched.established_date) ? ` (established ${formatCleanDateToken(s(matched.established_date))})` : ''}. Indexed IRS filings include ${reports.length} Form 8872 periodic reports totaling ${formatUsdCompact(totalContrib)} in Schedule A receipts and ${formatUsdCompact(totalExp)} in Schedule B spending.`,
    whyItMatters:
      'Section 527 organizations report fundraising and political spending directly to the IRS rather than the FEC.',
    externalLinks: [
      {
        label: 'IRS 527 Political Organization Search',
        url: 'https://forms.irs.gov/app/pod/basicSearch/search',
      },
    ],
    identifiersHeading: 'IRS 527 Registration',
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
        label: 'Form 8872 filings',
        value: reports.length.toLocaleString('en-US'),
        targetSectionId: reports.length > 0 ? 'irs527-reports' : undefined,
        plainNote: 'Periodic disclosure reports across the full Form 8872 table.',
        stafferNote: 'irs527_form8872 by EIN.',
      },
      {
        label: 'Reported receipts',
        value: formatUsdCompact(totalContrib),
        targetSectionId: contribs.length > 0 ? 'irs527-contributions' : reports.length > 0 ? 'irs527-reports' : undefined,
        plainNote:
          reportTotalReceipts > 0
            ? 'Summed Schedule A receipts across Form 8872 reports.'
            : `${contribs.length} itemized contributions matched.`,
        stafferNote: 'irs527_form8872.total_sched_a / irs527_contributions.',
      },
      {
        label: 'Reported spending',
        value: formatUsdCompact(totalExp),
        targetSectionId: exps.length > 0 ? 'irs527-expenditures' : reports.length > 0 ? 'irs527-reports' : undefined,
        plainNote:
          reportTotalSpend > 0
            ? 'Summed Schedule B spending across Form 8872 reports.'
            : `${exps.length} itemized expenditures matched.`,
        stafferNote: 'irs527_form8872.total_sched_b / irs527_expenditures.',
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
  const { rows: orgs } = await readCachedDossierSlice(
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
      ['form_id_number', 'ein', 'organization_name', 'period_begin_date', 'period_end_date', 'total_sched_a', 'total_sched_b'],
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
    expSlice.rows
  );
}
