import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import {
  asOptionalNumber as optNum,
  asString as s,
  formatIsoDate,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import { formatCleanDateToken } from '../../../utils/civicLabelFormatters.ts';
import {
  parseDossierSortableDate,
  type DossierSliceResult,
  type RawDossierRow,
} from '../dossierHelpers.ts';
import {
  createMemberSeatLookup,
  parseStateDistrict,
  resolveHouseFiler,
  type MemberLookup,
  type SeatPerson,
} from '../../memberSeatLookup.ts';
import { readCompleteDossierTable } from '../fullTableReads.ts';
import { isUnreadCoverage } from '../reportedValues.ts';
import { foldName } from '../sameNameChoices.ts';
import { loadSiteFile, shardOf } from '../../../utils/siteData.ts';
import { logDegradedRead } from '../../logger.ts';

const TRADES_SHOWN = 40;
/** Members of Congress have had to report trades only since the STOCK Act of 2012. */
const STOCK_ACT_YEAR = '2012';
/** House index code for a periodic transaction report (a stock trade report). */
const HOUSE_TRADE_REPORT_TYPE = 'P';

type DisclosureChamber = 'house' | 'senate';

/** An ISO day from the source's own date or from the "12/18/2023" that filers write. */
function isoDay(raw: unknown): string {
  const ms = parseDossierSortableDate(s(raw));
  return ms > 0 ? new Date(ms).toISOString().slice(0, 10) : '';
}

interface TradeReport {
  reportId: string;
  filedMs: number;
  url: string;
  /** False when the filing is a scan or layout the source could not turn into rows. */
  readable: boolean;
}

export interface MemberTradeDisclosures {
  table: DataTableSection | null;
  stat: KeyStat | null;
}

export interface MemberTradeSources {
  chamber: DisclosureChamber;
  /** House only: the Clerk's index of filings, which names the filer and seat. */
  filings: RawDossierRow[];
  reports: RawDossierRow[];
  transactions: RawDossierRow[];
}

function surnameWords(raw: string): string[] {
  return foldName(raw)
    .split(' ')
    .filter((w) => w.length > 1 && !/^(?:jr|sr|ii|iii|iv|md|facs|phd|dds|dr|mr|mrs|ms|hon)$/.test(w));
}

function shareSurname(a: string, b: string): boolean {
  const words = new Set(surnameWords(b));
  return surnameWords(a).some((w) => words.has(w));
}

function termCovers(term: RawDossierRow, dateMs: number): boolean {
  const start = parseDossierSortableDate(s(term.term_start));
  const end = parseDossierSortableDate(s(term.term_end));
  return start > 0 && start <= dateMs && (end === 0 || dateMs <= end);
}

function tradeEraTerms(terms: RawDossierRow[], termType: 'rep' | 'sen'): RawDossierRow[] {
  return terms.filter(
    (t) => s(t.term_end) >= STOCK_ACT_YEAR && s(t.term_type).toLowerCase() === termType
  );
}

/**
 * The filings carry no member ID, so the filer is identified by office: who held that
 * seat on the filing date. The surname then has to agree. A filing is used only when
 * exactly one member fits, so two people who share a name are never mixed.
 */
function isOnlyOfficeHolder(
  bioguideId: string,
  filerSurname: string,
  dateMs: number,
  officeTerms: RawDossierRow[],
  membersById: Map<string, RawDossierRow>,
  filerFirstName?: string
): boolean {
  const holders = Array.from(
    new Set(officeTerms.filter((t) => termCovers(t, dateMs)).map((t) => s(t.bioguide_id)))
  );
  let fits = holders.filter((id) =>
    shareSurname(filerSurname, s(membersById.get(id)?.name_last))
  );
  if (fits.length > 1 && filerFirstName) {
    const first = foldName(filerFirstName).split(' ')[0];
    fits = fits.filter((id) => foldName(s(membersById.get(id)?.name_first)).split(' ')[0] === first);
  }
  return fits.length === 1 && fits[0] === bioguideId;
}

/** The House terms as the shared seat lookup reads them. */
function houseSeatLookup(terms: RawDossierRow[], membersById: Map<string, RawDossierRow>): MemberLookup {
  const byId = new Map<string, SeatPerson>();
  for (const term of tradeEraTerms(terms, 'rep')) {
    const bioguide = s(term.bioguide_id);
    const member = membersById.get(bioguide);
    const person = byId.get(bioguide) ?? {
      bioguide,
      name: [s(member?.name_first), s(member?.name_last)].join(' ').trim(),
      terms: [],
    };
    person.terms.push({
      chamber: 'House',
      state: s(term.term_state).toUpperCase(),
      district: optNum(term.term_district),
      party: '',
      start: formatIsoDate(term.term_start),
      end: formatIsoDate(term.term_end) || '9999-12-31',
    });
    byId.set(bioguide, person);
  }
  return createMemberSeatLookup({ people: { byId } }, 'House');
}

/** The member's reports, and how many others under this name and state fit no single member. */
function findHouseTradeReports(
  bioguideId: string,
  sources: MemberTradeSources,
  terms: RawDossierRow[],
  membersById: Map<string, RawDossierRow>
): { reports: TradeReport[]; unmatched: number } {
  const lookup = houseSeatLookup(terms, membersById);
  const ownStates = new Set(
    terms.filter((t) => s(t.bioguide_id) === bioguideId).map((t) => s(t.term_state).toUpperCase())
  );
  const surname = s(membersById.get(bioguideId)?.name_last);
  const reportByFiling = new Map(sources.reports.map((r) => [s(r.filing_id), r]));
  const datesByReport = new Map<string, Set<string>>();
  for (const tx of sources.transactions) {
    const id = s(tx.report_id);
    const date = isoDay(tx.transaction_date || tx.transaction_date_raw);
    if (date) datesByReport.set(id, (datesByReport.get(id) ?? new Set()).add(date));
  }
  const reports: TradeReport[] = [];
  let unmatched = 0;
  for (const filing of sources.filings) {
    if (s(filing.filing_type).toUpperCase() !== HOUSE_TRADE_REPORT_TYPE) continue;
    const stateDistrict = s(filing.state_district);
    const name = s(filing.last);
    const filedOn = isoDay(filing.filing_date);
    // Reading the surname first keeps this quick: most of the filings are other members'.
    if (!filedOn || !shareSurname(name, surname)) continue;
    if (!ownStates.has(parseStateDistrict(stateDistrict).state ?? '')) continue;
    const report = reportByFiling.get(s(filing.filing_id));
    const tradeDates = [...(datesByReport.get(s(report?.report_id)) ?? [])].filter((d) => d <= filedOn);
    const filer = resolveHouseFiler(lookup, { name, stateDistrict, filedOn, tradeDates });
    if (!filer) unmatched += 1;
    if (filer?.kind !== 'archetype' || filer.key !== bioguideId) continue;
    reports.push({
      reportId: s(report?.report_id),
      filedMs: parseDossierSortableDate(filedOn),
      url: s(report?.source_uri) || s(filing.report_url),
      readable: Boolean(report) && s(report?.extraction_status) !== 'refused',
    });
  }
  return { reports, unmatched };
}

function findSenateTradeReports(
  bioguideId: string,
  sources: MemberTradeSources,
  terms: RawDossierRow[],
  membersById: Map<string, RawDossierRow>
): TradeReport[] {
  const senateTerms = tradeEraTerms(terms, 'sen');
  return sources.reports
    .filter((r) =>
      isOnlyOfficeHolder(
        bioguideId,
        s(r.last_name),
        parseDossierSortableDate(s(r.submitted_date)),
        senateTerms,
        membersById,
        s(r.first_name)
      )
    )
    .map((r) => ({
      reportId: s(r.report_id),
      filedMs: parseDossierSortableDate(s(r.submitted_date)),
      url: s(r.source_url),
      readable: s(r.parse_status) === 'parsed',
    }));
}

function filingYears(sources: MemberTradeSources): { first: number; last: number } | null {
  const dates =
    sources.chamber === 'house'
      ? sources.filings
          .filter((f) => s(f.filing_type).toUpperCase() === HOUSE_TRADE_REPORT_TYPE)
          .map((f) => parseDossierSortableDate(s(f.filing_date)))
      : sources.reports.map((r) => parseDossierSortableDate(s(r.submitted_date)));
  let min = Infinity;
  let max = 0;
  for (const d of dates) {
    if (d <= 0) continue;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  if (max === 0) return null;
  return { first: new Date(min).getUTCFullYear(), last: new Date(max).getUTCFullYear() };
}

const HOUSE_ACTIONS: Record<string, string> = {
  P: 'Purchase',
  S: 'Sale',
  'S (partial)': 'Sale (partial)',
  E: 'Exchange',
};

function describeAsset(tx: RawDossierRow, chamber: DisclosureChamber): string {
  if (chamber === 'house') {
    // The House form ends each asset with a two-letter type code in brackets.
    return s(tx.asset_raw).replace(/\s*\[[A-Z]{2}\]$/, '') || 'Asset not named';
  }
  const name = s(tx.asset_name) || 'Asset not named';
  const ticker = s(tx.ticker);
  return ticker && ticker !== '--' ? `${name} (${ticker})` : name;
}

function isAmendedEntry(tx: RawDossierRow): boolean {
  return s(tx.filing_status_raw) === 'Amended';
}

function buildTradeTable(
  chamber: DisclosureChamber,
  trades: { tx: RawDossierRow; report: TradeReport; tradeMs: number }[],
  scopeNote: string
): DataTableSection {
  const isHouse = chamber === 'house';
  return {
    id: isHouse ? 'member-house-trades' : 'member-senate-trades',
    title: isHouse ? 'Stock trades reported to the House' : 'Stock trades reported to the Senate',
    subtitle:
      'Trades by the member or their family, from the reports the STOCK Act requires. Amounts are ranges because the form asks for a range.',
    sourceTable: isHouse ? 'house_disclosure_transactions' : 'senate_disclosure_transactions',
    totalMatches: trades.length,
    scopeNote,
    columns: [
      { key: 'date', label: 'Trade date', mono: true },
      { key: 'asset', label: 'Asset' },
      { key: 'action', label: 'Type' },
      { key: 'amount', label: 'Amount range', align: 'right', mono: true },
    ],
    rows: trades.slice(0, TRADES_SHOWN).map(({ tx, report, tradeMs }, idx) => {
      const rawAction = s(isHouse ? tx.action_raw : tx.transaction_type);
      const subtext: Record<string, string> = {};
      if (tradeMs > report.filedMs) subtext.date = 'As printed; later than the filing date';
      if (isAmendedEntry(tx)) subtext.action = 'Amended entry';
      return {
        id: `m-tx-${idx}`,
        cells: {
          date:
            tradeMs > 0
              ? formatCleanDateToken(s(tx.transaction_date))
              : s(tx.transaction_date_raw) || 'Not reported',
          asset: clip(describeAsset(tx, chamber), 110),
          action: (isHouse ? HOUSE_ACTIONS[rawAction] : undefined) ?? (rawAction || 'Not reported'),
          amount: s(tx.amount_raw) || 'Not reported',
        },
        ...(Object.keys(subtext).length > 0 ? { cellSubtext: subtext } : {}),
        cellHrefs: report.url.startsWith('http')
          ? { asset: { url: report.url, label: 'Open the filed report', external: true } }
          : undefined,
      };
    }),
  };
}

function joinReportsToTrades(sources: MemberTradeSources, reports: TradeReport[]) {
  const reportById = new Map(reports.filter((r) => r.reportId).map((r) => [r.reportId, r]));
  return sources.transactions
    .flatMap((tx) => {
      const report = reportById.get(s(tx.report_id));
      const tradeMs = parseDossierSortableDate(s(tx.transaction_date || tx.transaction_date_raw));
      return report ? [{ tx, report, tradeMs }] : [];
    })
    .sort((a, b) => {
      // A trade date after its own filing date is a typing error; list those last.
      const aBad = a.tradeMs === 0 || a.tradeMs > a.report.filedMs ? 1 : 0;
      const bBad = b.tradeMs === 0 || b.tradeMs > b.report.filedMs ? 1 : 0;
      return aBad - bBad || b.tradeMs - a.tradeMs;
    });
}

/**
 * Builds the stock-trade section for one chamber, with a count that always says how many
 * of the member's reports could be read. Returns nothing when the member did not serve
 * in that chamber during the years the source covers.
 */
export function buildMemberTradeDisclosures(
  bioguideId: string,
  sources: MemberTradeSources,
  terms: RawDossierRow[],
  members: RawDossierRow[],
  /** The years that the whole source covers, when `sources` holds only part of it. */
  years = filingYears(sources)
): MemberTradeDisclosures {
  const termType = sources.chamber === 'house' ? 'rep' : 'sen';
  const servedInRange =
    years !== null &&
    terms.some((t) => {
      if (s(t.bioguide_id) !== bioguideId || s(t.term_type).toLowerCase() !== termType) return false;
      const start = parseDossierSortableDate(s(t.term_start));
      const end = parseDossierSortableDate(s(t.term_end)) || Infinity;
      return start <= Date.UTC(years.last, 11, 31) && end >= Date.UTC(years.first, 0, 1);
    });
  if (!years || !servedInRange) return { table: null, stat: null };

  const membersById = new Map(members.map((m) => [s(m.bioguide_id), m]));
  const { reports, unmatched } =
    sources.chamber === 'house'
      ? findHouseTradeReports(bioguideId, sources, terms, membersById)
      : { reports: findSenateTradeReports(bioguideId, sources, terms, membersById), unmatched: 0 };
  const unmatchedNote =
    unmatched > 0
      ? `${unmatched.toLocaleString('en-US')} more ${unmatched === 1 ? 'report has' : 'reports have'} this last name and state, but a district that this member did not hold then, so ${unmatched === 1 ? 'it is' : 'they are'} not counted.`
      : '';
  const yearText = years.first === years.last ? `${years.first}` : `${years.first}–${years.last}`;
  const chamberName = sources.chamber === 'house' ? 'House' : 'Senate';
  const statBase = {
    label: `${chamberName} stock trades`,
    stafferNote: `${sources.chamber}_disclosure_transactions joined by report_id; filer resolved by office, filing date and surname.`,
  };
  if (reports.length === 0) {
    return {
      table: null,
      stat: {
        ...statBase,
        value: 'None found',
        scopeNote: `${chamberName} reports filed in ${yearText}`,
        plainNote: ['No stock trade report was found under this member’s office for these years.', unmatchedNote]
          .filter(Boolean)
          .join(' '),
      },
    };
  }

  const readable = reports.filter((r) => r.readable).length;
  const unread = reports.length - readable;
  const reportText = `${readable.toLocaleString('en-US')} of ${reports.length.toLocaleString('en-US')} trade reports filed in ${yearText}`;
  const trades = joinReportsToTrades(sources, reports);
  if (trades.length === 0) {
    return {
      table: null,
      stat: {
        ...statBase,
        value: 'Not readable',
        scopeNote: `Read ${reportText}`,
        plainNote: 'Trade reports were filed, but none could be turned into a list of trades.',
      },
    };
  }

  // The form does not say which entry a correction replaces, so both are listed and the reader is told.
  const amended = trades.filter(({ tx }) => isAmendedEntry(tx)).length;
  const amendedNote =
    amended > 0
      ? `${amended.toLocaleString('en-US')} ${amended === 1 ? 'entry corrects' : 'entries correct'} an earlier one, so a trade can be listed twice.`
      : '';
  const notes = [
    trades.length > TRADES_SHOWN
      ? `Showing the ${TRADES_SHOWN} most recent of ${trades.length.toLocaleString('en-US')} trades.`
      : '',
    `Read from ${reportText}.`,
    unread > 0
      ? `The other ${unread.toLocaleString('en-US')} could not be read by machine, so their trades are missing here.`
      : '',
    amendedNote,
    unmatchedNote,
  ];
  return {
    table: buildTradeTable(sources.chamber, trades, notes.filter(Boolean).join(' ')),
    stat: {
      ...statBase,
      value: trades.length.toLocaleString('en-US'),
      numericValue: trades.length,
      unitKind: 'count',
      unit: trades.length === 1 ? 'trade' : 'trades',
      scopeNote: [`From ${reportText}`, amendedNote].filter(Boolean).join('. '),
      targetSectionId: sources.chamber === 'house' ? 'member-house-trades' : 'member-senate-trades',
      plainNote:
        unread > 0
          ? 'Trades in the reports that could be read. The member may have reported more.'
          : 'Trades reported by the member or their family under the STOCK Act.',
    },
  };
}

function unavailableTrades(chamber: DisclosureChamber): MemberTradeDisclosures {
  const chamberName = chamber === 'house' ? 'House' : 'Senate';
  return {
    table: null,
    stat: {
      label: `${chamberName} stock trades`,
      value: 'Couldn’t load',
      coverage: { state: 'failed', reason: 'The trade reports could not be read right now.' },
      plainNote: 'Trades were not checked for this visit. Try again later.',
      stafferNote: `${chamber}_disclosure_transactions read failed.`,
    },
  };
}

function anyUnread(slices: DossierSliceResult[]): boolean {
  return slices.some((r) => isUnreadCoverage(r.coverage));
}

async function loadTradeSources(
  chamber: DisclosureChamber
): Promise<{ sources: MemberTradeSources; failed: boolean }> {
  if (chamber === 'senate') {
    const [reports, transactions] = await Promise.all([
      readCompleteDossierTable('senate_disclosure_reports', [
        'report_id', 'first_name', 'last_name', 'submitted_date', 'parse_status', 'source_url',
      ]),
      readCompleteDossierTable('senate_disclosure_transactions', [
        'report_id', 'transaction_date', 'transaction_date_raw', 'asset_name', 'ticker', 'transaction_type', 'amount_raw',
      ]),
    ]);
    return {
      sources: { chamber, filings: [], reports: reports.rows, transactions: transactions.rows },
      failed: anyUnread([reports, transactions]),
    };
  }
  const [filings, reports, transactions] = await Promise.all([
    readCompleteDossierTable('house_disclosure_filings', [
      'filing_id', 'filing_type', 'last', 'state_district', 'filing_date', 'report_url',
    ]),
    readCompleteDossierTable('house_disclosure_reports', [
      'report_id', 'filing_id', 'extraction_status', 'source_uri',
    ]),
    readCompleteDossierTable('house_disclosure_transactions', [
      'report_id', 'transaction_date', 'transaction_date_raw', 'asset_raw', 'action_raw', 'amount_raw', 'filing_status_raw',
    ]),
  ]);
  return {
    sources: { chamber, filings: filings.rows, reports: reports.rows, transactions: transactions.rows },
    failed: anyUnread([filings, reports, transactions]),
  };
}

export const HOUSE_TRADE_FILES = 64;

/** House trades by Bioguide ID. */
export type HouseTradeFile = Record<string, MemberTradeDisclosures>;

const houseTradeFileOf = (bioguideId: string): string =>
  `house-trades/${shardOf(bioguideId, HOUSE_TRADE_FILES)}`;

/**
 * Every member's House trades, for the build to publish. The Clerk's files name filers only by
 * surname and seat, so finding one member's trades takes all of them: 13 MB in a browser.
 */
export async function buildAllHouseTrades(): Promise<Map<string, MemberTradeDisclosures>> {
  const [{ sources, failed }, terms, members] = await Promise.all([
    loadTradeSources('house'),
    readCompleteDossierTable('member_terms', [
      'bioguide_id', 'term_type', 'term_start', 'term_end', 'term_state', 'term_party', 'term_district',
    ]),
    readCompleteDossierTable('members', ['bioguide_id', 'name_first', 'name_last']),
  ]);
  if (failed || anyUnread([terms, members])) throw new Error('The House trade reports could not be read');
  const years = filingYears(sources);
  const groupRows = (rows: RawDossierRow[], keysOf: (row: RawDossierRow) => string[]) => {
    const groups = new Map<string, RawDossierRow[]>();
    for (const row of rows) {
      for (const key of keysOf(row)) {
        const group = groups.get(key);
        if (group) group.push(row);
        else groups.set(key, [row]);
      }
    }
    return groups;
  };
  const tradeFilings = sources.filings.filter((f) => s(f.filing_type).toUpperCase() === HOUSE_TRADE_REPORT_TYPE);
  const filingsByWord = groupRows(tradeFilings, (f) => [...new Set(surnameWords(s(f.last)))]);
  const reportsByFiling = groupRows(sources.reports, (r) => [s(r.filing_id)]);
  const tradesByReport = groupRows(sources.transactions, (t) => [s(t.report_id)]);

  const built = new Map<string, MemberTradeDisclosures>();
  const servedIds = new Set(tradeEraTerms(terms.rows, 'rep').map((t) => s(t.bioguide_id)));
  for (const member of members.rows) {
    const id = s(member.bioguide_id);
    if (!servedIds.has(id)) continue;
    const filings = [...new Set(surnameWords(s(member.name_last)).flatMap((word) => filingsByWord.get(word) ?? []))];
    const reports = filings.flatMap((f) => reportsByFiling.get(s(f.filing_id)) ?? []);
    const transactions = reports.flatMap((r) => tradesByReport.get(s(r.report_id)) ?? []);
    const own: MemberTradeSources = { chamber: 'house', filings, reports, transactions };
    built.set(id, buildMemberTradeDisclosures(id, own, terms.rows, members.rows, years));
  }
  return built;
}

async function readHouseTrades(bioguideId: string): Promise<MemberTradeDisclosures> {
  try {
    const trades = await loadSiteFile<HouseTradeFile>(houseTradeFileOf(bioguideId));
    return trades[bioguideId] ?? { table: null, stat: null };
  } catch (err) {
    logDegradedRead('memberDisclosures', 'house_disclosure_transactions', err);
    return unavailableTrades('house');
  }
}

/** Loads and builds trades for each chamber the member served in since trade reports began. */
export async function loadMemberTradeDisclosures(
  bioguideId: string,
  terms: RawDossierRow[],
  members: RawDossierRow[]
): Promise<MemberTradeDisclosures[]> {
  const ownTerms = terms.filter((t) => s(t.bioguide_id) === bioguideId);
  const chambers: DisclosureChamber[] = [];
  if (tradeEraTerms(ownTerms, 'rep').length > 0) chambers.push('house');
  if (tradeEraTerms(ownTerms, 'sen').length > 0) chambers.push('senate');
  const built = await Promise.all(
    chambers.map(async (chamber) => {
      if (chamber === 'house') return readHouseTrades(bioguideId);
      const { sources, failed } = await loadTradeSources(chamber);
      if (failed) return unavailableTrades(chamber);
      return buildMemberTradeDisclosures(bioguideId, sources, terms, members);
    })
  );
  return built.filter((b) => b.table || b.stat);
}
