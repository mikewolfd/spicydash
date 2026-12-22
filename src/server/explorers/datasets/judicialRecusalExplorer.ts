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
import {
  hasReadableName,
  isBlankEntry,
  readableSourceName,
  reportedJudicialGifts,
  reportedJudicialTrips,
} from '../../judicialDisclosureRules.ts';
import { courtListenerJudgeKey } from '../../dossiers/archetypes/judgeIdentity.ts';
import type { ExplorerDataset, ExplorerLoaderContext, ExplorerRow } from '../explorerCore.ts';
import {
  newestFirstFilterOptions,
  readWholeTable,
  sortKeyOrEmpty,
} from './explorerDatasetHelpers.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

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

/**
 * Judge pages open by Federal Judicial Center ID, or by CourtListener number for judges
 * without one. CourtListener slugs are not used: 153 of them are shared by two people.
 */
function judgeDestination(person: Record<string, unknown>): CivicDestination {
  const key = s(person.fjc_id) || courtListenerJudgeKey(s(person.person_id));
  return { kind: 'archetype', archetype: 'federal-judge', key };
}

function buildFilingLookup(
  discRows: Record<string, unknown>[],
  peopleRows: Record<string, unknown>[]
): Map<string, JudgeFiling> {
  const judges = new Map(
    peopleRows.map((p) => [s(p.person_id), { name: personName(p), destination: judgeDestination(p) }])
  );
  const filings = new Map<string, JudgeFiling>();
  for (const d of discRows) {
    const judge = judges.get(s(d.person_id));
    filings.set(s(d.financial_disclosure_id), {
      judge: judge?.name || 'Judge not identified',
      year: s(d.year) || NOT_REPORTED,
      destination: judge?.destination,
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

function describeSource(row: Record<string, unknown>): string {
  return readableSourceName(row.source) ?? (row.redacted === true ? 'Redacted' : NOT_REPORTED);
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

export function transformJudicialGiftRows(
  giftRows: Record<string, unknown>[],
  discRows: Record<string, unknown>[],
  peopleRows: Record<string, unknown>[]
): ExplorerRow[] {
  const filings = buildFilingLookup(discRows, peopleRows);
  return reportedJudicialGifts(giftRows)
    .entries.map((r, i) => {
      const filing = filings.get(s(r.financial_disclosure_id)) ?? UNKNOWN_FILING;
      const amount = parseJudicialGiftValue(r.value);
      const description = s(r.description);
      const row: ExplorerRow = {
        id: `j-gift-${s(r.gift_id) || i}`,
        _filterVal: filing.year,
        cells: {
          judge: filing.judge,
          source: describeSource(r),
          description: hasReadableName(description) ? description : NOT_REPORTED,
          value: formatJudicialGiftValue(r.value),
          year: filing.year,
        },
        ...filingLinks(filing),
        sortValues: { year: n(filing.year), value: sortKeyOrEmpty(amount) },
      };
      // Complete rows first, so the first page is not a list of unreadable scans.
      const completeness = (hasReadableName(s(r.source)) ? 2 : 0) + (amount !== null ? 2 : 0) + (description.length > 12 ? 1 : 0);
      return { row, completeness, year: n(filing.year) };
    })
    .sort((a, b) => b.completeness - a.completeness || b.year - a.year)
    .map((entry) => entry.row);
}

export function transformJudicialReimbursementRows(
  reimbRows: Record<string, unknown>[],
  discRows: Record<string, unknown>[],
  peopleRows: Record<string, unknown>[]
): ExplorerRow[] {
  const filings = buildFilingLookup(discRows, peopleRows);
  return reportedJudicialTrips(reimbRows)
    .entries.map((r, i): ExplorerRow => {
      const filing = filings.get(s(r.financial_disclosure_id)) ?? UNKNOWN_FILING;
      const purpose = s(r.purpose);
      const sponsor = readableSourceName(r.source);
      return {
        id: `j-reimb-${s(r.reimbursement_id) || i}`,
        _filterVal: filing.year,
        ...(sponsor ? { _extraFilterVals: [sponsor] } : {}),
        cells: {
          judge: filing.judge,
          source: describeSource(r),
          location: normalizeDisplayName(s(r.location)) || NOT_REPORTED,
          purpose: hasReadableName(purpose) ? truncateText(purpose, 120) : NOT_REPORTED,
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
