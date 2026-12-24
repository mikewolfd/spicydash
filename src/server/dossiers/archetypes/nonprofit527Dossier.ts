import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import {
  asNumber as n,
  asString as s,
  formatIsoDate,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { kindKey, type FiledTable } from '../../core/lookupFiles.ts';
import { requireReadableSource, type RawDossierRow } from '../dossierHelpers.ts';
import { readFiledRows, readRowsByWord, type WordTable } from '../keyedReads.ts';
import { countCoverage, isUnreadCoverage, sumReported } from '../reportedValues.ts';
import {
  buildSameNameChoicesDossier,
  containsAllNameWords,
  foldName,
  isNameSearch,
  nameWordKeys,
} from '../sameNameChoices.ts';
import { fmtReportedUsd, reportedAmounts } from '../../reportedText.ts';

/** Itemized rows read from the end of each multi-million-row IRS file (see buildNonprofit527Dossier). */
const ITEMIZED_ROWS_READ = 18000;
const REPORTS_SHOWN = 60;
const ITEMIZED_SHOWN = 50;

function einDigits(raw: unknown): string {
  return s(raw).replace(/\D/g, '');
}

const byEin: FiledTable['keysOf'] = (row) => [einDigits(row.ein)];

const NOTICE_COLUMNS = [
  'ein', 'organization_name', 'mailing_address_city', 'mailing_address_state', 'established_date',
  'custodian_name', 'insert_datetime_raw',
];

export const POLITICAL_GROUPS: FiledTable = {
  table: 'irs527_form8871',
  keyColumn: 'group',
  columns: NOTICE_COLUMNS,
  keysOf: (row) => [...byEin(row), kindKey('name', foldName(s(row.organization_name)))],
};

export const POLITICAL_GROUPS_BY_WORD: WordTable = {
  table: 'irs527_form8871',
  keyColumn: 'word',
  columns: NOTICE_COLUMNS,
  keysOf: (row) => nameWordKeys(s(row.organization_name)),
  newestBy: 'insert_datetime_raw',
  mostRowsPerKey: 400,
  rowsPerFile: 60,
};

export const POLITICAL_GROUP_REPORTS: FiledTable = {
  table: 'irs527_form8872',
  keyColumn: 'ein',
  columns: [
    'form_id_number', 'ein', 'period_begin_date', 'period_end_date', 'amended_report_indicator',
    'insert_datetime_raw', 'total_sched_a', 'total_sched_b',
  ],
  keysOf: byEin,
};

export const POLITICAL_GROUP_GIFTS: FiledTable = {
  table: 'irs527_contributions',
  keyColumn: 'ein',
  columns: [
    'ein', 'contributor_name', 'contributor_address_state', 'contributor_employer', 'contribution_amount',
    'contribution_date',
  ],
  keysOf: byEin,
  lastRows: ITEMIZED_ROWS_READ,
};

export const POLITICAL_GROUP_SPENDING: FiledTable = {
  table: 'irs527_expenditures',
  keyColumn: 'ein',
  columns: ['ein', 'recipient_name', 'expenditure_amount', 'expenditure_date', 'expenditure_purpose'],
  keysOf: byEin,
  lastRows: ITEMIZED_ROWS_READ,
};

function isNewerFiling(a: RawDossierRow, b: RawDossierRow): boolean {
  const aFiled = s(a.insert_datetime_raw);
  const bFiled = s(b.insert_datetime_raw);
  if (aFiled && bFiled && aFiled !== bFiled) return aFiled > bFiled;
  const aAmended = s(a.amended_report_indicator) === '1';
  const bAmended = s(b.amended_report_indicator) === '1';
  if (aAmended !== bAmended) return aAmended;
  return n(a.form_id_number) > n(b.form_id_number);
}

/** An amended report replaces the earlier one, so only the last filing per period is kept. */
function keepLatestFilingPerPeriod(filings: RawDossierRow[]): RawDossierRow[] {
  const latest = new Map<string, RawDossierRow>();
  filings.forEach((filing, idx) => {
    const begin = formatIsoDate(filing.period_begin_date);
    const end = formatIsoDate(filing.period_end_date);
    // A filing without dates cannot be matched to a period, so it stands on its own.
    const period = begin || end ? `${begin}|${end}` : `form:${s(filing.form_id_number) || idx}`;
    const current = latest.get(period);
    if (!current || isNewerFiling(filing, current)) latest.set(period, filing);
  });
  return Array.from(latest.values()).sort((a, b) =>
    formatIsoDate(b.period_end_date).localeCompare(formatIsoDate(a.period_end_date))
  );
}

/** Counts periods that start before the previous one ends; their money can be in both. */
function countOverlappingPeriods(reports: RawDossierRow[]): number {
  const periods = reports
    .map((r) => ({ begin: formatIsoDate(r.period_begin_date), end: formatIsoDate(r.period_end_date) }))
    .filter((p) => p.begin && p.end)
    .sort((a, b) => a.begin.localeCompare(b.begin) || a.end.localeCompare(b.end));
  let latestEnd = '';
  let overlaps = 0;
  for (const p of periods) {
    if (latestEnd && p.begin < latestEnd) overlaps += 1;
    if (p.end > latestEnd) latestEnd = p.end;
  }
  return overlaps;
}

function buildPeriodTable(reports: RawDossierRow[], overlapNote: string): DataTableSection {
  const notes = [
    reports.length > REPORTS_SHOWN
      ? `Showing the ${REPORTS_SHOWN} latest of ${reports.length.toLocaleString('en-US')} periods.`
      : '',
    overlapNote,
  ].filter(Boolean);
  return {
    id: 'irs527-reports',
    title: 'Money in and out, by reporting period',
    subtitle: 'From the group’s Form 8872 reports to the IRS, newest first. A corrected report replaces the earlier one.',
    sourceTable: 'irs527_form8872',
    totalMatches: reports.length,
    ...(notes.length > 0 ? { scopeNote: notes.join(' ') } : {}),
    columns: [
      { key: 'begin', label: 'Period start', mono: true },
      { key: 'end', label: 'Period end', mono: true },
      { key: 'schedA', label: 'Raised', align: 'right', mono: true },
      { key: 'schedB', label: 'Spent', align: 'right', mono: true },
      { key: 'formId', label: 'IRS form number', mono: true },
    ],
    rows: reports.slice(0, REPORTS_SHOWN).map((r, idx) => ({
      id: `r527-${idx}`,
      cells: {
        begin: formatIsoDate(r.period_begin_date) || 'Not reported',
        end: formatIsoDate(r.period_end_date) || 'Not reported',
        schedA: fmtReportedUsd(r.total_sched_a),
        schedB: fmtReportedUsd(r.total_sched_b),
        formId: s(r.form_id_number) || 'Not reported',
      },
      sortValues: reportedAmounts({ schedA: r.total_sched_a, schedB: r.total_sched_b }),
    })),
  };
}

/** States exactly which rows were read: a slice in file order is not "the most recent". */
function describeItemizedSlice(
  coverage: CoverageState | undefined,
  matched: number,
  noun: string
): string | undefined {
  const shown =
    matched > ITEMIZED_SHOWN ? `Showing the ${ITEMIZED_SHOWN} largest of ${matched.toLocaleString('en-US')} found. ` : '';
  if (coverage?.state !== 'partial_sample') return shown.trim() || undefined;
  return `${shown}These come from the last ${coverage.loadedRows.toLocaleString('en-US')} of ${coverage.sourceTotalRows.toLocaleString('en-US')} rows in the IRS file, which is not in date order. The group has likely reported more ${noun}; the totals above count them all.`;
}

function buildContributionTable(rows: RawDossierRow[], coverage?: CoverageState): DataTableSection {
  return {
    id: 'irs527-contributions',
    title: 'Some of the contributions reported',
    subtitle: 'Individual donors listed in the group’s reports.',
    sourceTable: 'irs527_contributions',
    scopeNote: describeItemizedSlice(coverage, rows.length, 'contributions'),
    coverage,
    columns: [
      { key: 'donor', label: 'Contributor' },
      { key: 'employer', label: 'Employer or state' },
      { key: 'date', label: 'Date', mono: true },
      { key: 'amount', label: 'Amount', align: 'right', mono: true },
    ],
    rows: rows.slice(0, ITEMIZED_SHOWN).map((c, idx) => ({
      id: `c527-${idx}`,
      cells: {
        donor: normalizeDisplayName(s(c.contributor_name)) || 'Not reported',
        employer:
          [normalizeDisplayName(s(c.contributor_employer)), s(c.contributor_address_state)]
            .filter(Boolean)
            .join(' · ') || 'Not reported',
        date: formatIsoDate(c.contribution_date) || 'Not reported',
        amount: fmtReportedUsd(c.contribution_amount),
      },
      sortValues: reportedAmounts({ amount: c.contribution_amount }),
    })),
  };
}

function buildExpenditureTable(rows: RawDossierRow[], coverage?: CoverageState): DataTableSection {
  return {
    id: 'irs527-expenditures',
    title: 'Some of the spending reported',
    subtitle: 'Individual payments listed in the group’s reports.',
    sourceTable: 'irs527_expenditures',
    scopeNote: describeItemizedSlice(coverage, rows.length, 'payments'),
    coverage,
    columns: [
      { key: 'recipient', label: 'Recipient' },
      { key: 'purpose', label: 'Purpose' },
      { key: 'date', label: 'Date', mono: true },
      { key: 'amount', label: 'Amount', align: 'right', mono: true },
    ],
    rows: rows.slice(0, ITEMIZED_SHOWN).map((e, idx) => ({
      id: `e527-${idx}`,
      cells: {
        recipient: normalizeDisplayName(s(e.recipient_name)) || 'Not reported',
        purpose: clip(s(e.expenditure_purpose) || 'Not reported', 120),
        date: formatIsoDate(e.expenditure_date) || 'Not reported',
        amount: fmtReportedUsd(e.expenditure_amount),
      },
      sortValues: reportedAmounts({ amount: e.expenditure_amount }),
    })),
  };
}

/** Rows of this group from a slice, largest first, with the coverage count set to them. */
function selectItemizedRows(
  rows: RawDossierRow[],
  ein: string,
  amountColumn: string,
  coverage?: CoverageState
): { rows: RawDossierRow[]; coverage?: CoverageState } {
  const matched = rows
    .filter((r) => einDigits(r.ein) === ein)
    .sort((a, b) => n(b[amountColumn]) - n(a[amountColumn]));
  return {
    rows: matched,
    coverage:
      coverage?.state === 'partial_sample' ? { ...coverage, matchedInSample: matched.length } : coverage,
  };
}

function buildMoneyStat(input: {
  label: string;
  total: number | null;
  verb: string;
  sourceColumn: string;
  scopeNote: string;
  reportsCoverage?: CoverageState;
}): KeyStat {
  const { label, total, verb, sourceColumn, scopeNote, reportsCoverage } = input;
  const stafferNote = `irs527_form8872.${sourceColumn}, latest filing per reporting period.`;
  if (total === null) {
    return {
      label,
      value: 'Not reported',
      ...(reportsCoverage && isUnreadCoverage(reportsCoverage) ? { coverage: reportsCoverage } : {}),
      plainNote: `No Form 8872 report gives what the group ${verb}.`,
      stafferNote,
    };
  }
  return {
    label,
    value: formatUsdCompact(total),
    numericValue: total,
    unitKind: 'usd',
    scopeNote,
    targetSectionId: 'irs527-reports',
    plainNote: `What the group told the IRS it ${verb}, all periods together.`,
    stafferNote,
  };
}

function describePeriodSpan(reports: RawDossierRow[]): string {
  const begins = reports.map((r) => formatIsoDate(r.period_begin_date)).filter(Boolean).sort();
  const ends = reports.map((r) => formatIsoDate(r.period_end_date)).filter(Boolean).sort();
  const first = begins[0]?.slice(0, 4);
  const last = ends[ends.length - 1]?.slice(0, 4);
  if (!first || !last) return '';
  return first === last ? first : `${first}–${last}`;
}

export function transformNonprofit527Dossier(
  spec: ArchetypeSpec,
  rollupMode: RollupMode,
  matched: RawDossierRow,
  reportRows: RawDossierRow[],
  contribRows: RawDossierRow[],
  expRows: RawDossierRow[],
  contribCoverage?: CoverageState,
  expCoverage?: CoverageState,
  reportsCoverage?: CoverageState
): LiveArchetypeDossier {
  const ein = s(matched.ein);
  const digits = einDigits(ein);
  const orgName = normalizeDisplayName(s(matched.organization_name)) || `Political group, EIN ${ein}`;

  const filings = reportRows.filter((r) => einDigits(r.ein) === digits);
  const reports = keepLatestFilingPerPeriod(filings);
  const replacedCount = filings.length - reports.length;
  const receipts = sumReported(reports, ['total_sched_a']);
  const spending = sumReported(reports, ['total_sched_b']);
  const span = describePeriodSpan(reports);
  const overlaps = countOverlappingPeriods(reports);
  const overlapNote =
    overlaps > 0
      ? `${overlaps.toLocaleString('en-US')} ${overlaps === 1 ? 'period overlaps' : 'periods overlap'} another, so some money may be counted twice.`
      : '';

  const contributions = selectItemizedRows(contribRows, digits, 'contribution_amount', contribCoverage);
  const expenditures = selectItemizedRows(expRows, digits, 'expenditure_amount', expCoverage);
  const tables: DataTableSection[] = [
    ...(reports.length > 0 ? [buildPeriodTable(reports, overlapNote)] : []),
    ...(contributions.rows.length > 0
      ? [buildContributionTable(contributions.rows, contributions.coverage)]
      : []),
    ...(expenditures.rows.length > 0
      ? [buildExpenditureTable(expenditures.rows, expenditures.coverage)]
      : []),
  ];

  const established = formatIsoDate(matched.established_date);
  const moneyScope = [span, overlapNote].filter(Boolean).join('. ');
  const moneySentence =
    receipts !== null || spending !== null
      ? ` It reported raising ${receipts === null ? 'an amount it did not give' : formatUsdCompact(receipts)} and spending ${spending === null ? 'an amount it did not give' : formatUsdCompact(spending)}${span ? ` in ${span}` : ''}.`
      : ' No report of its money was found.';

  return {
    key: ein,
    archetype: 'nonprofit-527',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: orgName,
    subtitle: [
      'IRS Section 527 political organization',
      [normalizeDisplayName(s(matched.mailing_address_city)), s(matched.mailing_address_state)]
        .filter(Boolean)
        .join(', '),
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
    plainSummary: `${orgName} is a political group that reports to the IRS under Section 527${established ? `, set up ${established}` : ''}.${isUnreadCoverage(reportsCoverage) ? '' : moneySentence}`,
    whyItMatters:
      'Section 527 groups report their fundraising and political spending to the IRS rather than the Federal Election Commission.',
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
      ...(established ? [{ label: 'Established', value: established, system: 'plain' }] : []),
    ],
    stats: [
      buildMoneyStat({
        label: 'Reported receipts',
        total: receipts,
        verb: 'raised',
        sourceColumn: 'total_sched_a',
        scopeNote: moneyScope,
        reportsCoverage,
      }),
      buildMoneyStat({
        label: 'Reported spending',
        total: spending,
        verb: 'spent',
        sourceColumn: 'total_sched_b',
        scopeNote: moneyScope,
        reportsCoverage,
      }),
      {
        label: 'Form 8872 periods',
        value: reports.length.toLocaleString('en-US'),
        numericValue: reports.length,
        unitKind: 'count',
        scopeNote:
          replacedCount > 0
            ? `${filings.length.toLocaleString('en-US')} filings; ${replacedCount.toLocaleString('en-US')} replaced by a later one`
            : undefined,
        coverage: countCoverage(reportsCoverage, reports.length),
        targetSectionId: reports.length > 0 ? 'irs527-reports' : undefined,
        plainNote: 'Reporting periods covered, counting the last filing for each.',
        stafferNote: 'irs527_form8872, one row per EIN, period_begin_date and period_end_date.',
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

/** One row per group: its latest notice, since each amendment repeats the group. */
export function latestNoticePerEin(notices: RawDossierRow[]): RawDossierRow[] {
  const latest = new Map<string, RawDossierRow>();
  for (const notice of notices) {
    const ein = einDigits(notice.ein);
    const current = latest.get(ein);
    if (!current || s(notice.insert_datetime_raw) > s(current.insert_datetime_raw)) {
      latest.set(ein, notice);
    }
  }
  return Array.from(latest.values());
}

/** Matches an EIN exactly, else every group with that name; partial names only suggest. */
export function find527Candidates(
  notices: RawDossierRow[],
  key: string
): { matches: RawDossierRow[]; exact: boolean } {
  if (/^\d{2}-?\d{7}$/.test(key.trim())) {
    const digits = einDigits(key);
    return { matches: latestNoticePerEin(notices.filter((o) => einDigits(o.ein) === digits)), exact: true };
  }
  const wanted = foldName(key);
  const sameName = notices.filter((o) => foldName(s(o.organization_name)) === wanted);
  if (wanted && sameName.length > 0) return { matches: latestNoticePerEin(sameName), exact: true };
  return {
    matches: latestNoticePerEin(notices.filter((o) => containsAllNameWords(s(o.organization_name), key))),
    exact: false,
  };
}

/** Notices by EIN or name. Part of a name is looked up by its words. */
async function readNotices(key: string): Promise<{ rows: RawDossierRow[]; incomplete: boolean }> {
  const isEin = /^\d{2}-?\d{7}$/.test(key.trim());
  const found = await readFiledRows(POLITICAL_GROUPS, [isEin ? einDigits(key) : `name:${foldName(key)}`]);
  requireReadableSource(found, 'IRS political group notices');
  if (isEin || found.rows.length > 0 || !isNameSearch(key)) return { rows: found.rows, incomplete: false };
  const byWord = await readRowsByWord(POLITICAL_GROUPS_BY_WORD, nameWordKeys(key));
  requireReadableSource(byWord, 'IRS political group notices');
  return byWord;
}

export async function buildNonprofit527Dossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const { rows, incomplete } = await readNotices(key);
  const { matches, exact } = find527Candidates(rows, key);
  if (matches.length === 0) return null;
  if (!exact || matches.length > 1) {
    return buildSameNameChoicesDossier({
      spec,
      rollupMode,
      requestedName: key,
      noun: { singular: 'political group', plural: 'political groups' },
      exactName: exact,
      incomplete,
      choices: matches.map((o) => ({
        key: s(o.ein),
        name: normalizeDisplayName(s(o.organization_name)),
        detail: [
          [normalizeDisplayName(s(o.mailing_address_city)), s(o.mailing_address_state)].filter(Boolean).join(', '),
          `EIN ${s(o.ein)}`,
          formatIsoDate(o.established_date) ? `set up ${formatIsoDate(o.established_date)}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      })),
      sourceTable: 'irs527_form8871',
      sourceRole: 'IRS Section 527 political organization notices of status',
    });
  }

  const ein = einDigits(matches[0].ein);
  const [reports, contributions, expenditures] = await Promise.all([
    readFiledRows(POLITICAL_GROUP_REPORTS, [ein]),
    readFiledRows(POLITICAL_GROUP_GIFTS, [ein]),
    readFiledRows(POLITICAL_GROUP_SPENDING, [ein]),
  ]);

  return transformNonprofit527Dossier(
    spec,
    rollupMode,
    matches[0],
    reports.rows,
    contributions.rows,
    expenditures.rows,
    contributions.coverage,
    expenditures.coverage,
    reports.coverage
  );
}
