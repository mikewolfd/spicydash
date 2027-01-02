import { SITE_NAME } from '../../../data/siteName.ts';
import { countOf } from '../../../utils/joinNames.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { DdkTableRef } from '../../../types/navigation.ts';
import type {
  DataTableSection,
  KeyStat,
} from '../../../types/visualizations.ts';
import {
  asOptionalNumber,
  asString as s,
  isPlaceholderEntityKey,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import { formatCleanDateToken } from '../../../utils/civicLabelFormatters.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatReadableDate } from '../../../utils/homepageFormatting.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { logDegradedRead } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import {
  readWholeDossierTable,
  type DossierSliceResult,
  type RawDossierRow,
} from '../dossierHelpers.ts';
import {
  buildFederalAwardTotals,
  readFederalAwardTotals,
  type AwardTotalsRead,
} from './federalAwardTotals.ts';
import { NOT_REPORTED, reportedAmounts } from '../../reportedText.ts';
import { readCompanyEnforcement } from './companyEnforcement.ts';
import { readCompanyInsiderTrades } from './companyInsiderTrades.ts';
import { LOBBYING_TABLE, readCompanyLobbying, YEARS_TABLE_ID } from './companyLobbying.ts';
import { readCompanyUsdaHousing } from './companyUsdaHousing.ts';
import { gseConservatorshipNotice, normalizeLegalName } from './legalNames.ts';
import { readFiledRows, readKeyedRows } from '../keyedReads.ts';
import { isUnreadCoverage } from '../reportedValues.ts';
import { findMeetingLogSpan, OIRA_MEETINGS, type MeetingLogSpan } from './oiraMeetings.ts';

const MAX_ROWS_SHOWN = 30;

const cikOf = (raw: unknown): string => s(raw).replace(/^0+/, '');

export const SEC_FILINGS: LookupTable = {
  table: 'sec_filings',
  keyColumn: 'cik',
  inKeyOrder: true,
  columns: ['cik', 'accession', 'form', 'filing_date', 'filing_url'],
};

export const COMPANY_KINDS: ReadonlySet<string> = new Set([
  'sec_registrant',
  'sam_registrant',
  'fdic_insured_institution',
  'lda_client',
  'lda_registrant',
]);

export interface CorporateIdentity {
  name: string;
  secCik?: string;
  uei?: string;
  /** A lobbying firm: it files reports about its clients, so it is not looked up as one. */
  isLobbyingFirm?: boolean;
}

interface CorporateEnrichment {
  tables: DataTableSection[];
  stats: KeyStat[];
  ddkTables: DdkTableRef[];
}

interface CorporateCoverage {
  sec?: CoverageState;
  awards?: CoverageState;
  meetings?: CoverageState;
}

const spanLabel = ({ first, last }: MeetingLogSpan): string => (first === last ? first : `${first} to ${last}`);

/** First and last non-empty date of the rows. */
function describeDateSpan(rows: RawDossierRow[], column: string): string {
  const dates = rows
    .map((row) => s(row[column]).slice(0, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  return dates.length > 0 ? spanLabel({ first: dates[0], last: dates[dates.length - 1] }) : '';
}

function countDistinct(rows: RawDossierRow[], column: string): number {
  return new Set(rows.map((row) => s(row[column])).filter(Boolean)).size;
}

function shownOf(total: number, noun: string): string {
  return total > MAX_ROWS_SHOWN
    ? `Showing ${MAX_ROWS_SHOWN} of ${total.toLocaleString('en-US')} ${noun}. `
    : '';
}

function buildSecFilings(
  identity: CorporateIdentity,
  secRows: RawDossierRow[],
  coverage?: CoverageState
): Partial<CorporateEnrichment> {
  const cik = cikOf(identity.secCik);
  if (!cik) return {};
  const matches = secRows
    .filter((f) => cikOf(f.cik) === cik)
    .sort((a, b) => s(b.filing_date).localeCompare(s(a.filing_date)));
  if (matches.length === 0) return {};

  const span = describeDateSpan(matches, 'filing_date');
  const scope = `What ${SITE_NAME} has starts in 2023 and leaves out most other forms${span ? `. These were filed ${span}` : ''}. SEC.gov has the full list.`;
  return {
    tables: [
      {
        id: 'corp-sec-filings',
        title: 'Reports to the SEC',
        subtitle: 'Reports this company filed with the Securities and Exchange Commission, such as yearly and quarterly results and major events.',
        sourceTable: 'sec_filings',
        totalMatches: matches.length,
        scopeNote: `${shownOf(matches.length, 'filings')}${scope}`,
        ...(coverage ? { coverage } : {}),
        columns: [
          { key: 'form', label: 'Form', mono: true },
          { key: 'date', label: 'Filed', mono: true },
          { key: 'accession', label: 'Accession number', mono: true },
        ],
        rows: matches.slice(0, MAX_ROWS_SHOWN).map((f, idx) => ({
          id: `sec-${idx}`,
          cells: {
            form: s(f.form) || '—',
            date: formatCleanDateToken(s(f.filing_date)) || '—',
            accession: s(f.accession) || '—',
          },
          cellHrefs: s(f.filing_url).startsWith('https://')
            ? { accession: { url: s(f.filing_url), label: 'Open SEC filing', external: true } }
            : undefined,
        })),
      },
    ],
    stats: [
      {
        label: `SEC filings on ${SITE_NAME}`,
        value: matches.length.toLocaleString('en-US'),
        scopeNote: span ? `Filed ${span}` : undefined,
        targetSectionId: 'corp-sec-filings',
        plainNote: 'Not every filing the company has made.',
        stafferNote: 'sec_filings by CIK.',
      },
    ],
    ddkTables: [
      { tableName: 'sec_filings', plainRole: 'SEC EDGAR corporate disclosure filings' },
    ],
  };
}

interface AwardDetails {
  agency: string;
  description: string;
  url: string;
}

/** The award table keeps readable names only inside the publisher's original record. */
function parseAwardDetails(rawJson: unknown): AwardDetails {
  const empty: AwardDetails = { agency: '', description: '', url: '' };
  if (typeof rawJson !== 'string' || !rawJson) return empty;
  try {
    const cells = JSON.parse(rawJson) as Record<string, unknown>;
    const url = s(cells.usaspending_permalink);
    return {
      agency: s(cells.awarding_agency_name),
      description: s(cells.transaction_description) || s(cells.cfda_title),
      url: url.startsWith('https://www.usaspending.gov/') ? url : '',
    };
  } catch {
    /* Expected: a malformed publisher record leaves the names unreported; the amounts still show. */
    return empty;
  }
}

function buildFederalAwards(
  identity: CorporateIdentity,
  awardRows: RawDossierRow[],
  coverage?: CoverageState
): Partial<CorporateEnrichment> {
  const uei = (identity.uei ?? '').trim().toUpperCase();
  if (!uei) return {};
  const amountOf = (row: RawDossierRow) => asOptionalNumber(row.federal_action_obligation);
  const matches = awardRows
    .filter((a) => s(a.recipient_uei).toUpperCase() === uei)
    .sort((a, b) => (amountOf(b) ?? -Infinity) - (amountOf(a) ?? -Infinity));
  if (matches.length === 0) return {};

  const agencies = countDistinct(awardRows, 'awarding_agency_code');
  const span = describeDateSpan(awardRows, 'action_date');
  // No dollar total: a sum over an extract would read as everything the company received.
  const extract = `${SITE_NAME} has ${countOf(awardRows.length, 'USAspending transaction', 'USAspending transactions')} from ${countOf(agencies, 'agency', 'agencies')}${span ? `, ${span}` : ''}, so other awards to this company may exist.`;
  return {
    tables: [
      {
        id: 'corp-federal-awards',
        title: 'Individual federal awards in our small USAspending extract',
        subtitle: 'Award transactions recorded under this organization’s federal registration number.',
        sourceTable: 'usaspending_transactions',
        totalMatches: matches.length,
        sourceTotalRows: awardRows.length,
        scopeNote: `${shownOf(matches.length, 'transactions')}${extract}`,
        ...(coverage ? { coverage } : {}),
        columns: [
          { key: 'agency', label: 'Awarding agency' },
          { key: 'purpose', label: 'What it was for' },
          { key: 'date', label: 'Action date', mono: true },
          { key: 'amount', label: 'Obligated', align: 'right', mono: true },
        ],
        rows: matches.slice(0, MAX_ROWS_SHOWN).map((a, idx) => {
          const details = parseAwardDetails(a.raw_cells_json);
          const amount = amountOf(a);
          return {
            id: `awd-${idx}`,
            cells: {
              agency: normalizeDisplayName(details.agency) || NOT_REPORTED,
              purpose: clip(normalizeDisplayName(details.description), 160) || NOT_REPORTED,
              date: formatCleanDateToken(s(a.action_date)) || '—',
              amount: amount === null ? NOT_REPORTED : formatUsdCompact(amount),
            },
            sortValues: reportedAmounts({ amount }),
            cellHrefs: details.url
              ? {
                  purpose: { url: details.url, label: 'Open award on USAspending.gov', external: true },
                }
              : undefined,
          };
        }),
      },
    ],
    ddkTables: [
      { tableName: 'usaspending_transactions', plainRole: 'USAspending federal contracts and grants' },
    ],
  };
}

/** Silence would read as "never met", so the page says what was searched and which days the log covers. */
function buildNoMeetingsStat({ first, last }: MeetingLogSpan): KeyStat {
  return {
    label: 'White House meetings',
    value: 'None found',
    scopeNote: `The log covers ${spanLabel({ first: formatReadableDate(first), last: formatReadableDate(last) })}`,
    plainNote: 'Meetings about draft federal rules, requested under this name. Staff or a trade group may have asked under another name.',
    stafferNote: 'oira_meetings by normalized requestor_organization.',
  };
}

function buildReviewMeetings(
  identity: CorporateIdentity,
  meetingRows: RawDossierRow[],
  logSpan: MeetingLogSpan | null,
  coverage?: CoverageState,
  namesNone = false
): Partial<CorporateEnrichment> {
  const wanted = normalizeLegalName(identity.name);
  if (!wanted) return {};
  const span = logSpan && spanLabel(logSpan);
  const matches = meetingRows
    .filter((m) => normalizeLegalName(s(m.requestor_organization)) === wanted)
    .sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)));
  if (matches.length === 0) {
    const wasRead = !coverage || !isUnreadCoverage(coverage);
    return namesNone && logSpan && wasRead ? { stats: [buildNoMeetingsStat(logSpan)] } : {};
  }

  return {
    tables: [
      {
        id: 'corp-oira-meetings',
        title: 'White House rule-review meetings requested under this name',
        subtitle:
          'Meetings about draft federal rules, requested by an organization with exactly this name.',
        sourceTable: 'oira_meetings',
        totalMatches: matches.length,
        scopeNote: `${shownOf(matches.length, 'meetings')}The meeting log names organizations but gives no ID, so another organization with the same name could be included.${span ? ` The log covers ${span}.` : ''}`,
        ...(coverage ? { coverage } : {}),
        columns: [
          { key: 'date', label: 'Meeting date', mono: true },
          { key: 'rule', label: 'Rule discussed' },
          { key: 'org', label: 'Requested by' },
          { key: 'rep', label: 'Representative' },
          { key: 'status', label: 'Status' },
        ],
        rows: matches.slice(0, MAX_ROWS_SHOWN).map((m, idx) => {
          const rin = isPlaceholderEntityKey(m.rin) ? '' : s(m.rin);
          const title = clip(s(m.title), 120);
          return {
            id: `cmtg-${idx}`,
            cells: {
              date: formatCleanDateToken(s(m.meeting_date)) || '—',
              rule: title || NOT_REPORTED,
              org: s(m.requestor_organization),
              rep: normalizeDisplayName(s(m.requestor_name)) || '—',
              status: s(m.meeting_status) || NOT_REPORTED,
            },
            cellDestinations:
              rin && title
                ? {
                    rule: {
                      kind: 'archetype',
                      archetype: 'federal-rule',
                      key: rin,
                      label: `Open rule: ${title}`,
                    },
                  }
                : undefined,
          };
        }),
      },
    ],
    ddkTables: [
      { tableName: 'oira_meetings', plainRole: 'White House OIRA stakeholder meetings' },
    ],
  };
}

export function transformCorporateFamilyEnrichment(
  identity: CorporateIdentity,
  secRows: RawDossierRow[],
  awardRows: RawDossierRow[],
  meetingRows: RawDossierRow[],
  coverage?: CorporateCoverage,
  awardTotals?: AwardTotalsRead,
  meetingLogSpan: MeetingLogSpan | null = findMeetingLogSpan(meetingRows),
  lobbies = false
): CorporateEnrichment {
  const parts: Partial<CorporateEnrichment>[] = [
    ...(awardTotals ? [buildFederalAwardTotals(identity.uei ?? '', awardTotals)] : []),
    buildSecFilings(identity, secRows, coverage?.sec),
    buildFederalAwards(identity, awardRows, coverage?.awards),
    buildReviewMeetings(identity, meetingRows, meetingLogSpan, coverage?.meetings, lobbies),
  ];
  return {
    tables: parts.flatMap((p) => p.tables ?? []),
    stats: parts.flatMap((p) => p.stats ?? []),
    ddkTables: parts.flatMap((p) => p.ddkTables ?? []),
  };
}

const AWARD_COLUMNS = [
  'awarding_agency_code',
  'recipient_uei',
  'federal_action_obligation',
  'action_date',
];

/**
 * Reads the award extract, plus the bulky publisher record for this organization only.
 */
async function readAwards(uei: string): Promise<DossierSliceResult> {
  const slice = await readWholeDossierTable('usaspending_transactions', AWARD_COLUMNS);
  const isOwn = (row: RawDossierRow) => s(row.recipient_uei).toUpperCase() === uei;
  if (!slice.rows.some(isOwn)) return slice;
  try {
    const own = await readRowsByRowGroupKey<RawDossierRow>(
      await getLiveManifest(),
      'usaspending_transactions',
      'recipient_uei',
      [uei],
      [...AWARD_COLUMNS, 'raw_cells_json']
    );
    return { ...slice, rows: [...slice.rows.filter((row) => !isOwn(row)), ...own.rows] };
  } catch (err) {
    logDegradedRead('corporateFamilyEnricher', 'usaspending_transactions', err);
    return slice;
  }
}

async function readLobbying(name: string): Promise<CorporateEnrichment | undefined> {
  try {
    return await readCompanyLobbying(name);
  } catch (err) {
    logDegradedRead('corporateFamilyEnricher', LOBBYING_TABLE, err);
    return undefined;
  }
}

export async function enrichCorporateFamilyDossier(
  identity: CorporateIdentity
): Promise<CorporateEnrichment> {
  const skipped: DossierSliceResult = {
    rows: [],
    totalRows: 0,
    sampled: false,
    coverage: { state: 'not_loaded' },
  };
  const uei = (identity.uei ?? '').trim().toUpperCase();
  const [secSlice, awardsSlice, meetingsSlice, awardTotals, lobbying, insiders, enforcement, usdaHousing] = await Promise.all([
    identity.secCik
      ? readKeyedRows(SEC_FILINGS, [cikOf(identity.secCik).padStart(10, '0')])
      : skipped,
    uei ? readAwards(uei) : skipped,
    readFiledRows(OIRA_MEETINGS, [`org:${normalizeLegalName(identity.name)}`]),
    uei ? readFederalAwardTotals(uei) : undefined,
    identity.isLobbyingFirm ? undefined : readLobbying(identity.name),
    identity.secCik ? readCompanyInsiderTrades(identity.secCik) : undefined,
    readCompanyEnforcement(identity.name),
    readCompanyUsdaHousing(identity.name),
  ]);

  const enrichment = transformCorporateFamilyEnrichment(
    identity,
    secSlice.rows,
    awardsSlice.rows,
    meetingsSlice.rows,
    {
      sec: secSlice.coverage,
      awards: awardsSlice.coverage,
      meetings: meetingsSlice.coverage,
    },
    awardTotals,
    meetingsSlice.summary,
    // For a company that lobbies, a reader expects to see meetings.
    lobbying?.tables.some(({ id }) => id === YEARS_TABLE_ID)
  );
  const conservatorship = gseConservatorshipNotice(identity.name);
  const conservatorshipStat: KeyStat[] = conservatorship
    ? [
        {
          label: 'Statutory status',
          value: 'FHFA conservatorship',
          scopeNote: 'Since September 6, 2008',
          plainNote: conservatorship,
          stafferNote: 'FHFA conservatorship / Treasury Senior Preferred Stock Purchase Agreement (PSPA).',
        },
      ]
    : [];
  return {
    tables: [
      ...(lobbying?.tables ?? []),
      ...(insiders?.tables ?? []),
      ...(enforcement?.tables ?? []),
      ...(usdaHousing?.tables ?? []),
      ...enrichment.tables,
    ],
    stats: [
      ...conservatorshipStat,
      ...(lobbying?.stats ?? []),
      ...(insiders?.stats ?? []),
      ...(enforcement?.stats ?? []),
      ...(usdaHousing?.stats ?? []),
      ...enrichment.stats,
    ],
    ddkTables: [
      ...enrichment.ddkTables,
      ...(insiders?.ddkTables ?? []),
      ...(enforcement?.ddkTables ?? []),
      ...(usdaHousing?.ddkTables ?? []),
      ...(lobbying?.ddkTables ?? []),
    ],
  };
}
