import type { CivicDestination } from '../../../types/navigation.ts';
import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asNumber as n,
  asOptionalNumber,
  asString as s,
  sanitizeExternalUrl,
  truncateText,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
  normalizeJudgeLookupName,
} from '../../../utils/displayNormalization.ts';
import type { ExplorerDataset, ExplorerLoaderContext, ExplorerRow } from '../explorerCore.ts';
import {
  newestFirstFilterOptions,
  NOT_REPORTED,
  readWholeTable,
  sortKeyOrEmpty,
} from './explorerDatasetHelpers.ts';

const JUDICIAL_TABS: DashboardExplorerTab[] = [
  { id: 'reimbursements', label: 'Travel and seminar reimbursements', sourceTable: 'court_financial_disclosure_reimbursements' },
  { id: 'gifts', label: 'Reported gifts', sourceTable: 'court_financial_disclosure_gifts' },
];

const UNREADABLE = 'Unreadable in source';
const SCAN_NOTE = 'The text was read by computer from scanned forms, so spelling can be wrong. Open the original filing from the year.';

interface JudgeFiling {
  judge: string;
  year: string;
  destination?: CivicDestination;
  filingUrl?: string;
}

function personName(p: Record<string, unknown>): string {
  return normalizeJudgeLookupName(
    normalizeDisplayName(
      [s(p.name_first), s(p.name_middle), s(p.name_last), s(p.name_suffix)].filter(Boolean).join(' ')
    )
  );
}

function lowerWords(...parts: string[]): string[] {
  return parts.join(' ').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
}

/**
 * Judge pages open by Federal Judicial Center ID, or by CourtListener slug for judges
 * without one. The judge page compares a slug with FJC names before it looks for the
 * slug itself, so a slug that could pass for an FJC judge's name gets no link: it
 * could open the wrong person.
 */
function buildJudgeDestinations(
  peopleRows: Record<string, unknown>[],
  personIds: Set<string>
): Map<string, CivicDestination> {
  const fjcFirstLast = new Set<string>();
  const fjcFullNames: string[] = [];
  for (const p of peopleRows) {
    if (!s(p.fjc_id)) continue;
    fjcFirstLast.add(lowerWords(s(p.name_first), s(p.name_last)).join(' '));
    fjcFullNames.push(lowerWords(s(p.name_first), s(p.name_middle), s(p.name_last)).join(' '));
  }
  const allFjcNames = fjcFullNames.join('|');
  const isSafeSlug = (slug: string): boolean => {
    const words = lowerWords(slug);
    if (words.length < 2) return false;
    return (
      !fjcFirstLast.has(`${words[0]} ${words[words.length - 1]}`) && !allFjcNames.includes(words.join(' '))
    );
  };

  const byPerson = new Map<string, CivicDestination>();
  for (const p of peopleRows) {
    const personId = s(p.person_id);
    if (!personIds.has(personId)) continue;
    const slug = s(p.slug);
    const key = s(p.fjc_id) || (isSafeSlug(slug) ? slug : '');
    if (key) byPerson.set(personId, { kind: 'archetype', archetype: 'federal-judge', key });
  }
  return byPerson;
}

function buildFilingLookup(
  discRows: Record<string, unknown>[],
  peopleRows: Record<string, unknown>[]
): Map<string, JudgeFiling> {
  const nameByPerson = new Map(peopleRows.map((p) => [s(p.person_id), personName(p)]));
  const destinations = buildJudgeDestinations(peopleRows, new Set(discRows.map((d) => s(d.person_id))));
  const filings = new Map<string, JudgeFiling>();
  for (const d of discRows) {
    const personId = s(d.person_id);
    filings.set(s(d.financial_disclosure_id), {
      judge: nameByPerson.get(personId) || 'Judge not identified',
      year: s(d.year) || NOT_REPORTED,
      destination: destinations.get(personId),
      filingUrl: sanitizeExternalUrl(s(d.download_filepath)) ?? undefined,
    });
  }
  return filings;
}

const UNKNOWN_FILING: JudgeFiling = { judge: 'Judge not identified', year: NOT_REPORTED };

function filingLinks(filing: JudgeFiling): Pick<ExplorerRow, 'cellDestinations' | 'cellHrefs'> {
  return {
    ...(filing.destination ? { cellDestinations: { judge: filing.destination } } : {}),
    ...(filing.filingUrl
      ? { cellHrefs: { year: { url: filing.filingUrl, label: 'Open the original filing (PDF)', external: true } } }
      : {}),
  };
}

/** Text a judge wrote to say there is nothing to report, or that the entry is exempt. */
function isBlankEntry(raw: string): boolean {
  return !raw || /^[-—–.\s]+$/.test(raw) || /^(?:n\/?a|none|blank|exempt|not\s+reported)\.?$/i.test(raw);
}

/** A name needs at least two letters in a row; stray list numbers such as "5." are not names. */
function hasName(raw: string): boolean {
  return !isBlankEntry(raw) && /[a-z]{2}/i.test(raw);
}

function describeSource(row: Record<string, unknown>): string {
  const raw = s(row.source);
  if (hasName(raw)) return normalizeDisplayName(raw);
  return row.redacted === true ? 'Redacted' : NOT_REPORTED;
}

/**
 * Drops entries that repeat another entry of the same filing word for word. The scan reader
 * sometimes returns a filing's list twice, which would double a judge's gifts or trips.
 */
function dropRepeatedEntries(rows: Record<string, unknown>[], fields: string[]): Record<string, unknown>[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = [row.financial_disclosure_id, ...fields.map((field) => row[field])].map((v) => s(v)).join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const GIFT_AMOUNT = /^(?:over|under|approx\.?|about|~)?\s*\$?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s*(?:[-–]|to)\s*\$?\s*[\d,]+(?:\.\d{1,2})?)?$/i;

/**
 * Reads a gift value as dollars (the lower end of a range). Returns null for text that is
 * not an amount, and for five or more digits with no comma or decimal point: there the
 * scan has lost the punctuation ("$491700"), so the size is unknown.
 */
export function parseJudicialGiftValue(raw: unknown): number | null {
  const match = s(raw).match(GIFT_AMOUNT);
  if (!match || /^\d{5,}$/.test(match[1])) return null;
  return asOptionalNumber(match[1]);
}

export function formatJudicialGiftValue(raw: unknown): string {
  const txt = s(raw);
  if (isBlankEntry(txt)) return NOT_REPORTED;
  return parseJudicialGiftValue(txt) === null ? UNREADABLE : txt;
}

/** True when the row reports a gift: it names a source, a gift or a value. */
export function isReportedJudicialGift(row: Record<string, unknown>): boolean {
  return hasName(s(row.source)) || hasName(s(row.description)) || !isBlankEntry(s(row.value));
}

export function transformJudicialGiftRows(
  giftRows: Record<string, unknown>[],
  discRows: Record<string, unknown>[],
  peopleRows: Record<string, unknown>[]
): ExplorerRow[] {
  const filings = buildFilingLookup(discRows, peopleRows);
  return dropRepeatedEntries(giftRows, ['source', 'description', 'value'])
    .filter(isReportedJudicialGift)
    .map((r, i) => {
      const filing = filings.get(s(r.financial_disclosure_id)) ?? UNKNOWN_FILING;
      const amount = parseJudicialGiftValue(r.value);
      const description = s(r.description);
      const row: ExplorerRow = {
        id: `j-gift-${s(r.gift_id) || i}`,
        _filterVal: filing.year,
        cells: {
          judge: filing.judge,
          source: describeSource(r),
          description: hasName(description) ? description : NOT_REPORTED,
          value: formatJudicialGiftValue(r.value),
          year: filing.year,
        },
        ...filingLinks(filing),
        sortValues: { year: n(filing.year), value: sortKeyOrEmpty(amount) },
      };
      // Complete rows first, so the first page is not a list of unreadable scans.
      const completeness = (hasName(s(r.source)) ? 2 : 0) + (amount !== null ? 2 : 0) + (description.length > 12 ? 1 : 0);
      return { row, completeness, year: n(filing.year) };
    })
    .sort((a, b) => b.completeness - a.completeness || b.year - a.year)
    .map((entry) => entry.row);
}

/** True when a reimbursement row says anything about a trip; fully blank and "exempt" rows do not. */
function isReportedReimbursement(row: Record<string, unknown>): boolean {
  return [row.source, row.location, row.purpose].some((field) => hasName(s(field)));
}

export function transformJudicialReimbursementRows(
  reimbRows: Record<string, unknown>[],
  discRows: Record<string, unknown>[],
  peopleRows: Record<string, unknown>[]
): ExplorerRow[] {
  const filings = buildFilingLookup(discRows, peopleRows);
  return dropRepeatedEntries(reimbRows, ['source', 'location', 'purpose', 'date_raw', 'items_paid_or_provided'])
    .filter(isReportedReimbursement)
    .map((r, i): ExplorerRow => {
      const filing = filings.get(s(r.financial_disclosure_id)) ?? UNKNOWN_FILING;
      const purpose = s(r.purpose);
      return {
        id: `j-reimb-${s(r.reimbursement_id) || i}`,
        _filterVal: filing.year,
        cells: {
          judge: filing.judge,
          source: describeSource(r),
          location: normalizeDisplayName(s(r.location)) || NOT_REPORTED,
          purpose: hasName(purpose) ? truncateText(purpose, 120) : NOT_REPORTED,
          year: filing.year,
        },
        ...filingLinks(filing),
        sortValues: { year: n(filing.year) },
      };
    })
    .sort((a, b) => Number(b.sortValues?.year) - Number(a.sortValues?.year));
}

function loadJudgeIdentityRows(ctx: ExplorerLoaderContext) {
  return Promise.all([
    readWholeTable(ctx, 'court_financial_disclosures', [
      'financial_disclosure_id',
      'person_id',
      'year',
      'download_filepath',
    ]),
    readWholeTable(ctx, 'court_people', [
      'person_id',
      'name_first',
      'name_middle',
      'name_last',
      'name_suffix',
      'slug',
      'fjc_id',
    ]),
  ]);
}

async function loadJudgeGiftsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [[discRows, peopleRows], giftRows] = await Promise.all([
    loadJudgeIdentityRows(ctx),
    readWholeTable(ctx, 'court_financial_disclosure_gifts', [
      'gift_id',
      'financial_disclosure_id',
      'source',
      'description',
      'value',
      'redacted',
    ]),
  ]);
  const rows = transformJudicialGiftRows(giftRows, discRows, peopleRows);
  return {
    title: 'Explore federal judge travel and gift disclosures',
    subtitle: `Gifts that federal judges listed on their yearly financial disclosure forms. ${SCAN_NOTE}`,
    searchPlaceholder: 'Search judge name, gift source, or description…',
    sourceTable: 'court_financial_disclosure_gifts',
    tabs: JUDICIAL_TABS,
    activeTab: 'gifts',
    filterLabel: 'Filing year',
    filterOptions: newestFirstFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('court_financial_disclosure_gifts'),
    scannedRows: giftRows.length,
    columns: [
      { key: 'judge', label: 'Federal judge' },
      { key: 'source', label: 'Gift source' },
      { key: 'description', label: 'Description' },
      { key: 'value', label: 'Reported value', align: 'right', mono: true },
      { key: 'year', label: 'Year', align: 'right', mono: true },
    ],
    rows,
  };
}

async function loadJudgeReimbursementsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [[discRows, peopleRows], reimbRows] = await Promise.all([
    loadJudgeIdentityRows(ctx),
    readWholeTable(ctx, 'court_financial_disclosure_reimbursements', [
      'reimbursement_id',
      'financial_disclosure_id',
      'source',
      'location',
      'purpose',
      'date_raw',
      'items_paid_or_provided',
      'redacted',
    ]),
  ]);
  const rows = transformJudicialReimbursementRows(reimbRows, discRows, peopleRows);
  return {
    title: 'Explore federal judge travel and gift disclosures',
    subtitle: `Reimbursed travel and seminars reported by federal judges. ${SCAN_NOTE}`,
    searchPlaceholder: 'Search judge name, law school, sponsor, or location…',
    sourceTable: 'court_financial_disclosure_reimbursements',
    tabs: JUDICIAL_TABS,
    activeTab: 'reimbursements',
    filterLabel: 'Filing year',
    filterOptions: newestFirstFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('court_financial_disclosure_reimbursements'),
    scannedRows: reimbRows.length,
    columns: [
      { key: 'judge', label: 'Federal judge' },
      { key: 'source', label: 'Reimbursed by' },
      { key: 'location', label: 'Location' },
      { key: 'purpose', label: 'Purpose' },
      { key: 'year', label: 'Year', align: 'right', mono: true },
    ],
    rows,
  };
}

export async function loadJudicialRecusalExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  return ctx.requestedTab === 'gifts' ? loadJudgeGiftsTab(ctx) : loadJudgeReimbursementsTab(ctx);
}
