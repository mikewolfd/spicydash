import { isServingInCongress, type Person } from '../../directory.ts';
import { readFecProfiles } from './fecProfiles.ts';
import {
  awaitsNewMemberList,
  congressionalDay,
  congressOn,
  congressStart,
  describeEndedCongress,
  isCongressSettling,
  NO_NEW_MEMBER_LIST,
} from '../../../utils/congressCalendar.ts';
import { formatRecordDate } from '../../../utils/recordDates.ts';
import { serviceSpans, yearsServed } from '../../../utils/serviceSpans.ts';
import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type {
  LiveArchetypeDossier,
  MemberCampaignSection,
  RecordOpening,
  ShowOpening,
} from '../../../types/entities.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import {
  asNumber as n,
  asOptionalNumber as optNum,
  asString as s,
  formatBillCode,
  formatOrdinal,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import { formatCleanDateToken } from '../../../utils/civicLabelFormatters.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { logDegradedRead } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import { requireReadableSource, type RawDossierRow } from '../dossierHelpers.ts';
import { readRequiredDossierTable } from '../fullTableReads.ts';
import { countCoverage } from '../reportedValues.ts';
import {
  buildSameNameChoicesDossier,
  containsAllNameWords,
  foldName,
} from '../sameNameChoices.ts';
import { loadMemberTradeDisclosures, MEMBER_TERM_COLUMNS, type MemberTradeDisclosures } from './memberDisclosures.ts';
import { addOfficeSpending, readOfficeSpending } from './memberOfficeSpending.ts';
import {
  buildMemberCampaignMoney,
  principalCommitteeIds,
  type MemberCampaignMoney,
} from './memberCampaignMoney.ts';
import { resolveCurrentFecCandidateId } from './memberFecId.ts';
import {
  describeScoreScale,
  readMemberScorecards,
  type MemberScorecardRating,
  type MemberScorecards,
} from './memberScorecards.ts';

function memberFullName(m: RawDossierRow): string {
  return s(m.name_official_full) || `${s(m.name_first)} ${s(m.name_last)}`.trim();
}

/**
 * Finds the members a key can mean. A Bioguide ID means one person. A name means every
 * member with that exact name; partial names only ever produce a list to choose from.
 */
export function findMemberCandidates(
  members: RawDossierRow[],
  key: string
): { matches: RawDossierRow[]; exact: boolean } {
  const lower = key.trim().toLowerCase();
  const byId = members.find((m) => s(m.bioguide_id).toLowerCase() === lower);
  if (byId) return { matches: [byId], exact: true };

  const wanted = foldName(key);
  if (!wanted) return { matches: [], exact: false };
  const sameName = members.filter(
    (m) =>
      foldName(s(m.name_official_full)) === wanted ||
      foldName(`${s(m.name_first)} ${s(m.name_last)}`) === wanted ||
      (Boolean(s(m.name_nickname)) &&
        foldName(`${s(m.name_nickname)} ${s(m.name_last)}`) === wanted)
  );
  if (sameName.length > 0) return { matches: sameName, exact: true };
  return {
    matches: members.filter((m) =>
      containsAllNameWords(
        `${s(m.name_official_full)} ${s(m.name_first)} ${s(m.name_nickname)} ${s(m.name_last)}`,
        key
      )
    ),
    exact: false,
  };
}

/** Returns a member only when the key points at exactly one person. */
export function matchMemberRecord(members: RawDossierRow[], key: string): RawDossierRow | undefined {
  const { matches, exact } = findMemberCandidates(members, key);
  return exact && matches.length === 1 ? matches[0] : undefined;
}

export interface MemberSeat {
  label: string;
  /** Set only when the source gives a real district (0 means one at-large seat). */
  districtKey?: string;
}

/** The source uses -1 when an early House seat was at large or its number is unknown. */
export function describeMemberSeat(stateRaw: string, districtRaw: string): MemberSeat {
  const state = stateRaw.trim().toUpperCase();
  const district = optNum(districtRaw);
  if (!state) return { label: '' };
  if (district === null) return { label: state };
  if (district < 0) return { label: `${state} (at large or district not recorded)` };
  const districtKey = `${state}-${String(district).padStart(2, '0')}`;
  return { label: district === 0 ? `${state} (at large)` : districtKey, districtKey };
}

export function describeMemberChoice(m: RawDossierRow): string {
  const type = s(m.current_term_type).toLowerCase();
  const chamber = type === 'sen' ? 'U.S. Senate' : type === 'rep' ? 'U.S. House' : '';
  // Only the first and last day are known here, so a time away in between can't be ruled out.
  const first = s(m.first_term_start).slice(0, 4);
  const lastEnd = s(m.last_term_end);
  // A term that ran to the end of the last Congress may have been followed by one not listed yet.
  const ended =
    lastEnd !== '' &&
    (isCongressSettling() ? lastEnd < congressStart(congressOn()) : lastEnd <= congressionalDay());
  const last = ended ? lastEnd.slice(0, 4) : '';
  const years = !first
    ? ''
    : last && first === last
      ? `in Congress in ${first}`
      : `first in Congress in ${first}${last ? `, last in ${last}` : ''}`;
  return [
    chamber,
    describeMemberSeat(s(m.current_term_state), s(m.current_term_district)).label,
    s(m.current_term_party),
    years,
  ]
    .filter(Boolean)
    .join(' · ');
}

const SCORECARDS_SHOWN = 60;

function buildScorecardTable(ratings: MemberScorecardRating[]): DataTableSection {
  return {
    id: 'member-scorecards',
    title: 'Scores from advocacy groups',
    subtitle:
      'The main score each group published for this member. Groups pick the votes they count and use different scales, so scores from two groups cannot be compared.',
    sourceTable: 'scorecard_member_ratings',
    totalMatches: ratings.length,
    scopeNote:
      ratings.length > SCORECARDS_SHOWN
        ? `Showing the ${SCORECARDS_SHOWN} most recent of ${ratings.length.toLocaleString('en-US')} scorecards.`
        : undefined,
    columns: [
      { key: 'org', label: 'Published by' },
      { key: 'year', label: 'Session or year', mono: true },
      { key: 'score', label: 'Score', align: 'right', mono: true },
      { key: 'scale', label: 'Scale' },
    ],
    rows: ratings.slice(0, SCORECARDS_SHOWN).map((r) => ({
      id: `sc-${r.scorecardId}`,
      cells: {
        org: r.publisher || r.scorecardTitle,
        year: r.year,
        score: r.score,
        scale: describeScoreScale(r),
      },
      cellSubtext:
        r.publisher && r.publisher.toLowerCase() !== r.scorecardTitle.toLowerCase()
          ? { org: r.scorecardTitle }
          : undefined,
      cellHrefs: r.url.startsWith('http')
        ? { org: { url: r.url, label: `Open the ${r.publisher || r.scorecardTitle} scorecard`, external: true } }
        : undefined,
    })),
  };
}

export function buildMemberDossierTables(
  memberTerms: RawDossierRow[],
  sponsoredBills: RawDossierRow[],
  ratings: MemberScorecardRating[]
): DataTableSection[] {
  const tables: DataTableSection[] = [];

  if (sponsoredBills.length > 0) {
    tables.push({
      id: 'member-sponsored-bills',
      title: 'Sponsored legislation',
      subtitle: 'Bills this member introduced as the primary sponsor, newest first.',
      sourceTable: 'congress_bills',
      totalMatches: sponsoredBills.length,
      scopeNote:
        sponsoredBills.length > 60
          ? `Showing the 60 most recent of ${sponsoredBills.length.toLocaleString('en-US')} sponsored bills.`
          : undefined,
      columns: [
        { key: 'bill', label: 'Bill', mono: true },
        { key: 'title', label: 'Title' },
        { key: 'policy', label: 'Policy area' },
        { key: 'introduced', label: 'Introduced', mono: true },
        { key: 'cosponsors', label: 'Cosponsors', align: 'right', mono: true },
      ],
      rows: sponsoredBills.slice(0, 60).map((b, idx) => {
        const billId = s(b.bill_id);
        const bt = s(b.bill_type).toLowerCase();
        const billDisplay = `${formatBillCode(bt, s(b.bill_number))} (${formatOrdinal(s(b.congress))})`;
        return {
          id: `bill-${billId}-${idx}`,
          cells: {
            bill: billDisplay,
            title: clip(s(b.title) || billDisplay, 140),
            policy: s(b.policy_area) || 'Not assigned',
            introduced: formatCleanDateToken(s(b.introduced_date)) || 'Not reported',
            cosponsors: optNum(b.cosponsor_count)?.toLocaleString('en-US') ?? 'Not reported',
          },
          cellSubtext: s(b.latest_action_text)
            ? { title: `Latest: ${clip(s(b.latest_action_text), 110)}` }
            : undefined,
          cellDestinations: billId
            ? {
                bill: { kind: 'archetype', archetype: 'bill-diff', key: billId },
                title: { kind: 'archetype', archetype: 'bill-diff', key: billId },
              }
            : undefined,
        };
      }),
    });
  }

  if (memberTerms.length > 0) {
    tables.push({
      id: 'member-terms',
      title: 'Congressional terms served',
      subtitle: 'Official chamber, state, district, and party affiliations across congressional sessions.',
      sourceTable: 'member_terms',
      columns: [
        { key: 'chamber', label: 'Chamber' },
        { key: 'state', label: 'State or district' },
        { key: 'party', label: 'Party' },
        { key: 'dates', label: 'Term dates', mono: true },
      ],
      rows: memberTerms.slice(0, 60).map((t, idx) => {
        const seat = describeMemberSeat(s(t.term_state), s(t.term_district));
        return {
          id: `term-${idx}`,
          cells: {
            chamber:
              s(t.term_type).toLowerCase() === 'sen'
                ? 'U.S. Senate'
                : s(t.term_type).toLowerCase() === 'rep'
                  ? 'U.S. House'
                  : s(t.term_type) || 'Congress',
            state: seat.label || 'Not reported',
            party: s(t.term_party) || 'Not reported',
            dates: `${s(t.term_start) ? formatRecordDate(s(t.term_start), 'exact_day') : 'start not reported'} to ${s(t.term_end) ? formatRecordDate(s(t.term_end), 'exact_day') : 'present'}`,
          },
          sortValues: s(t.term_start) ? { dates: s(t.term_start).slice(0, 10) } : undefined,
          cellDestinations:
            seat.districtKey
              ? {
                  state: {
                    kind: 'archetype',
                    archetype: 'place-district',
                    key: seat.districtKey,
                  },
                }
              : undefined,
        };
      }),
    });
  }

  if (ratings.length > 0) {
    tables.push(buildScorecardTable(ratings));
  }

  return tables;
}

function describeServiceSpan(memberTerms: RawDossierRow[], listedOn = ''): string {
  const spans = serviceSpans(memberTerms.map((t) => ({ start: s(t.term_start), end: s(t.term_end) })));
  const served = spans
    .map(({ start, end }) => yearsServed(start, !end || end > congressionalDay() ? 'present' : end))
    .join(', ');
  const lastEnd = spans.at(-1)?.end;
  return lastEnd && awaitsNewMemberList(lastEnd, listedOn)
    ? `${served}, through ${formatOrdinal(congressOn(lastEnd) - 1)} Congress`
    : served;
}

function introducedYears(bills: RawDossierRow[]): string {
  const years = bills.map((b) => s(b.introduced_date).slice(0, 4)).filter((y) => /^\d{4}$/.test(y)).sort();
  if (years.length === 0) return '';
  const first = years[0];
  const last = years[years.length - 1];
  return first === last ? first : `${first}–${last}`;
}

const SPONSOR_GAP_NOTE = 'Most older bill records do not name a sponsor';

/** What heads a member's page: the name and the latest term, known before bills, ratings and money. */
function describeMember(spec: ArchetypeSpec, matched: RawDossierRow, termRows: RawDossierRow[], listedOn = '') {
  const bioguideId = s(matched.bioguide_id);
  const lowerId = bioguideId.toLowerCase();
  const memberTerms = termRows
    .filter((t) => s(t.bioguide_id).toLowerCase() === lowerId)
    .sort((a, b) => s(b.term_start).localeCompare(s(a.term_start)));

  const latestTerm = memberTerms[0];
  const rawChamber = s(latestTerm?.term_type || matched.current_term_type).toLowerCase();
  const latestChamber =
    rawChamber === 'sen'
      ? 'U.S. Senator'
      : rawChamber === 'rep'
        ? 'U.S. Representative'
        : 'Member of Congress';
  const latestState = s(latestTerm?.term_state || matched.current_term_state);
  const latestParty = s(latestTerm?.term_party || matched.current_term_party);
  const seat = describeMemberSeat(
    latestState,
    s(latestTerm ? latestTerm.term_district : matched.current_term_district)
  );
  const serviceSpan = describeServiceSpan(memberTerms, listedOn);
  const congressUrl = `https://www.congress.gov/member/${encodeURIComponent(bioguideId)}`;

  const opening: RecordOpening = {
    archetype: 'member-of-congress',
    archetypeLabel: spec.label,
    title: normalizeDisplayName(memberFullName(matched)) || bioguideId,
    ...(awaitsNewMemberList(s(latestTerm?.term_end), listedOn)
      ? { congressNote: `That was in ${describeEndedCongress(congressOn() - 1)}. ${NO_NEW_MEMBER_LIST}` }
      : {}),
    // The years cover both chambers, and the seat only the latest one
    subtitle: [latestChamber, latestParty, seat.label, serviceSpan && `in Congress ${serviceSpan}`].filter(Boolean).join(' · '),
    identifiersHeading: 'Member record',
    identifiers: [
      { label: 'Bioguide ID', value: bioguideId, system: 'congress_gov', href: congressUrl },
      ...(latestParty ? [{ label: 'Party', value: latestParty, system: 'plain' }] : []),
      ...(latestState ? [{ label: 'State', value: latestState, system: 'plain' }] : []),
      ...(serviceSpan ? [{ label: 'Service span', value: serviceSpan, system: 'plain' }] : []),
    ],
  };
  return { opening, memberTerms, latestParty, seat, serviceSpan, congressUrl };
}

/** Older bills lack a sponsor in the source, so a missing bill is never counted as zero. */
function buildBillsStat(
  sponsoredBills: RawDossierRow[],
  memberTerms: RawDossierRow[],
  coverage?: CoverageState
): KeyStat {
  const billsCov = countCoverage(coverage, sponsoredBills.length);
  const base = {
    label: 'Sponsored bills',
    plainNote: 'Bills introduced as the primary sponsor.',
    stafferNote: 'congress_bills matched on sponsor_bioguide_id (full key lookup).',
  };
  if (billsCov.state === 'confirmed_empty') {
    return { ...base, value: 'None found', scopeNote: `${SPONSOR_GAP_NOTE}, so earlier bills cannot be found here.` };
  }
  const years = introducedYears(sponsoredBills);
  const firstTermYear = Math.min(...memberTerms.map((t) => Number(s(t.term_start).slice(0, 4)) || Infinity));
  const mayMissEarlier = Number(years.slice(0, 4)) - firstTermYear >= 2;
  const formatted = formatCoverageStatDisplay(billsCov);
  return {
    ...base,
    value: formatted.displayValue,
    unit: billsCov.state === 'complete' ? (sponsoredBills.length === 1 ? 'bill' : 'bills') : undefined,
    scopeNote: years
      ? `Introduced ${years}${mayMissEarlier ? `. ${SPONSOR_GAP_NOTE}, so earlier bills may be missing.` : ''}`
      : formatted.scopeNote,
    coverage: billsCov,
    targetSectionId: sponsoredBills.length > 0 ? 'member-sponsored-bills' : undefined,
  };
}

function buildMemberStats(input: {
  memberTerms: RawDossierRow[];
  serviceSpan: string;
  sponsoredBills: RawDossierRow[];
  billsCoverage?: CoverageState;
  scorecards: MemberScorecards;
  trades: MemberTradeDisclosures[];
}): KeyStat[] {
  const { memberTerms, serviceSpan, sponsoredBills, trades } = input;
  const { ratings: scorecards, coverage } = input.scorecards;
  const scoresCov = countCoverage(coverage, scorecards.length);
  const scoresFmt = formatCoverageStatDisplay(scoresCov);
  const stats: KeyStat[] = [
    memberTerms.length > 0
      ? {
          label: 'Terms served',
          value: memberTerms.length.toLocaleString('en-US'),
          unit: memberTerms.length === 1 ? 'term' : 'terms',
          scopeNote: serviceSpan,
          coverage: { state: 'complete', count: memberTerms.length },
          targetSectionId: 'member-terms',
          plainNote: 'House terms last two years; Senate terms last six.',
          stafferNote: 'member_terms count by bioguide_id.',
        }
      : {
          label: 'Terms served',
          value: 'Not reported',
          plainNote: 'No term records were found for this member.',
          stafferNote: 'member_terms count by bioguide_id.',
        },
    buildBillsStat(sponsoredBills, memberTerms, input.billsCoverage),
  ];
  if (scoresCov.state !== 'confirmed_empty') {
    stats.push({
      label: 'Scorecards',
      value: scoresFmt.displayValue,
      unit: scoresCov.state === 'complete' ? (scorecards.length === 1 ? 'scorecard' : 'scorecards') : undefined,
      scopeNote: scoresFmt.scopeNote,
      coverage: scoresCov,
      targetSectionId: scorecards.length > 0 ? 'member-scorecards' : undefined,
      plainNote: 'Published scorecards that gave this member a score.',
      stafferNote: 'scorecard_member_ratings joined through scorecard_member_links, one main metric per scorecard.',
    });
  }
  for (const trade of trades) {
    if (trade.stat) stats.push(trade.stat);
  }
  return stats;
}

export function transformMemberOfCongressDossier(
  spec: ArchetypeSpec,
  rollupMode: RollupMode,
  matched: RawDossierRow,
  termRows: RawDossierRow[],
  billRows: RawDossierRow[],
  scorecards: MemberScorecards = { ratings: [] },
  billsCoverage?: CoverageState,
  trades: MemberTradeDisclosures[] = [],
  campaignMoney: MemberCampaignMoney = { tables: [], stats: [] },
  /** The day that the list of terms describes. */
  listedOn = ''
): LiveArchetypeDossier {
  const bioguideId = s(matched.bioguide_id);
  const lowerId = bioguideId.toLowerCase();
  const { opening, memberTerms, latestParty, seat, serviceSpan, congressUrl } = describeMember(spec, matched, termRows, listedOn);

  const sponsoredBills = billRows
    .filter((b) => s(b.sponsor_bioguide_id).toLowerCase() === lowerId)
    .sort(
      (a, b) =>
        n(b.congress) - n(a.congress) || s(b.introduced_date).localeCompare(s(a.introduced_date))
    );

  const tables = buildMemberDossierTables(memberTerms, sponsoredBills, scorecards.ratings);
  for (const trade of trades) {
    if (trade.table) tables.push(trade.table);
  }
  const latestTerm = memberTerms[0];
  const rawFecIds = Array.isArray(matched.fec_ids) ? matched.fec_ids.map((id) => s(id)).filter(Boolean) : [];
  const resolvedFec = resolveCurrentFecCandidateId({
    fecIds: rawFecIds,
    chamber: s(latestTerm?.term_type || matched.current_term_type),
    state: s(latestTerm?.term_state || matched.current_term_state),
    candidateHistoryRows: campaignMoney.candidateRows,
  });
  const campaignDdkTables =
    campaignMoney.tables.length > 0 || resolvedFec.currentCandidateId
      ? [
          ...(resolvedFec.currentCandidateId
            ? [{ tableName: 'fec_candidate_history', plainRole: 'FEC candidate registrations and principal committees' }]
            : []),
          ...(campaignMoney.tables.length > 0
            ? [{ tableName: 'fec_financial_profiles', plainRole: 'Campaign money by committee and election cycle' }]
            : []),
        ]
      : [];
  const campaignSection: MemberCampaignSection | undefined =
    resolvedFec.currentCandidateId || campaignMoney.tables.length > 0 || campaignMoney.stats.length > 0
      ? {
          candidateId: resolvedFec.currentCandidateId,
          priorCandidateIds: resolvedFec.priorCandidateIds,
          candidateUrl: resolvedFec.candidateUrl,
          isPriorOffice: resolvedFec.isPriorOffice,
          stats: campaignMoney.stats,
          tables: campaignMoney.tables,
          ddkTables: campaignDdkTables,
        }
      : undefined;
  const termCount = memberTerms.length;
  const bioguideUrl = `https://bioguide.congress.gov/search/bio/${encodeURIComponent(bioguideId)}`;

  return {
    ...opening,
    key: bioguideId,
    engineGroup: spec.engineGroup,
    catalogSources: ['spicygov'],
    servingTable: 'members',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${opening.title}${latestParty ? ` (${latestParty})` : ''}${seat.label ? `, ${seat.label},` : ''} ${
      termCount > 0
        ? `has ${termCount} ${termCount === 1 ? 'term' : 'terms'} in Congress on record (${serviceSpan}).`
        : 'is listed in the directory of members of Congress.'
    }`,
    whyItMatters: 'Brings together a member’s voting record, sponsored bills, terms, scorecards and stock trade reports.',
    externalLinks: [
      { label: 'Congress.gov member profile', url: congressUrl },
      { label: 'Bioguide directory', url: bioguideUrl },
    ],
    stats: buildMemberStats({
      memberTerms,
      serviceSpan,
      sponsoredBills,
      billsCoverage,
      scorecards,
      trades,
    }),
    relationships: [],
    tables,
    ...(campaignSection ? { campaignSection } : {}),
    ddkTables: [
      {
        tableName: 'members',
        plainRole: 'Historical and current members of Congress keyed by Bioguide ID',
        filterHint: `bioguide_id = '${bioguideId}'`,
      },
      {
        tableName: 'member_terms',
        plainRole: 'Individual House and Senate terms by chamber, state, district, and party',
        filterHint: `bioguide_id = '${bioguideId}'`,
      },
      {
        tableName: 'congress_bills',
        plainRole: 'Bills and resolutions sponsored in Congress',
        filterHint: `sponsor_bioguide_id = '${bioguideId}'`,
      },
    ],
  };
}

const TERM_TYPES: Readonly<Record<string, string>> = { Senate: 'sen', House: 'rep' };

function toTermRows({ bioguide, terms }: Person): RawDossierRow[] {
  return terms.map((term) => ({
    bioguide_id: bioguide,
    term_type: TERM_TYPES[term.chamber] ?? term.chamber,
    term_start: term.start,
    term_end: term.end,
    term_state: term.state,
    term_party: term.party,
    term_district: term.district,
  }));
}

export const MEMBER_COLUMNS = [
  'fec_ids',
  'bioguide_id',
  'name_official_full',
  'name_first',
  'name_last',
  'name_nickname',
  'first_term_start',
  'last_term_end',
  'current_term_type',
  'current_term_state',
  'current_term_party',
  'current_term_district',
];

export const SPONSORED_BILL_COLUMNS = [
  'bill_id',
  'congress',
  'bill_type',
  'bill_number',
  'title',
  'introduced_date',
  'latest_action_date',
  'latest_action_text',
  'policy_area',
  'sponsor_bioguide_id',
  'cosponsor_count',
];

export const CANDIDATE_COLUMNS = ['candidate_id', 'principal_committee_id'];

interface KeyedRead {
  rows: RawDossierRow[];
  coverage: CoverageState;
}

async function readRowsForKeys(
  tableName: string,
  keyColumn: string,
  keys: string[],
  columns: string[],
  failedReason: string
): Promise<KeyedRead> {
  try {
    const manifest = await getLiveManifest();
    return await readRowsByRowGroupKey<RawDossierRow>(manifest, tableName, keyColumn, keys, columns);
  } catch (err) {
    logDegradedRead('memberOfCongressDossier', tableName, err);
    return { rows: [], coverage: { state: 'failed', reason: failedReason } };
  }
}

/** Only a name needs the whole list of members, to find everyone who has it. */
async function readMembersForKey(key: string): Promise<RawDossierRow[]> {
  if (!/^[a-z]\d{6}$/i.test(key.trim())) {
    return (await readRequiredDossierTable('Members of Congress', 'members', MEMBER_COLUMNS)).rows;
  }
  const found = await readRowsForKeys('members', 'bioguide_id', [key], MEMBER_COLUMNS, 'This source could not be read right now.');
  requireReadableSource(found, 'Members of Congress');
  return found.rows;
}

async function loadCampaignMoney(
  rawFecIds: unknown
): Promise<MemberCampaignMoney & { candidateRows?: RawDossierRow[] }> {
  const fecIds = Array.isArray(rawFecIds) ? rawFecIds.map((id) => s(id)).filter(Boolean) : [];
  if (fecIds.length === 0) return { tables: [], stats: [] };
  const candidates = await readRowsForKeys(
    'fec_candidate_history',
    'candidate_id',
    fecIds,
    CANDIDATE_COLUMNS,
    'The candidate filings could not be read right now.'
  );
  const committeeIds = principalCommitteeIds(candidates.rows);
  if (committeeIds.length === 0) return { tables: [], stats: [], candidateRows: candidates.rows };
  const profiles = await readFecProfiles(committeeIds);
  return {
    ...buildMemberCampaignMoney(profiles.rows, profiles.coverage),
    candidateRows: candidates.rows,
  };
}

export async function buildMemberOfCongressDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  showOpening?: ShowOpening,
  /** From the people directory. The build refreshes its terms, so they replace the catalog's own. */
  person?: Person,
  /** Fallback lookup by Bioguide ID when the requested key is a member name rather than an ID. */
  lookupPerson?: (bioguideId: string) => Promise<Person | undefined> | Person | undefined
): Promise<LiveArchetypeDossier | null> {
  const directoryTerms = person ? toTermRows(person) : [];
  // The directory adds middle names to most past members, so only a serving member is named from it.
  if (person && isServingInCongress(person)) {
    const row = { bioguide_id: person.bioguide, name_official_full: person.name };
    showOpening?.(describeMember(spec, row, directoryTerms, person.asOf).opening);
  }
  const { matches, exact } = findMemberCandidates(await readMembersForKey(key), key);
  if (matches.length === 0) return null;
  if (!exact || matches.length > 1) {
    return buildSameNameChoicesDossier({
      spec,
      rollupMode,
      requestedName: key,
      noun: { singular: 'member of Congress', plural: 'members of Congress' },
      exactName: exact,
      choices: matches
        .slice()
        .sort((a, b) => s(b.last_term_end).localeCompare(s(a.last_term_end)))
        .map((m) => ({
          key: s(m.bioguide_id),
          name: normalizeDisplayName(memberFullName(m)),
          detail: describeMemberChoice(m),
        })),
      sourceTable: 'members',
      sourceRole: 'Historical and current members of Congress keyed by Bioguide ID',
    });
  }

  const matched = matches[0];
  const bioguideId = s(matched.bioguide_id);
  const resolvedPerson = person ?? (await lookupPerson?.(bioguideId));
  const resolvedTerms = resolvedPerson ? toTermRows(resolvedPerson) : [];
  showOpening?.(describeMember(spec, matched, resolvedTerms, resolvedPerson?.asOf).opening);
  const [terms, bills, scores] = await Promise.all([
    readRowsForKeys(
      'member_terms',
      'bioguide_id',
      [bioguideId],
      MEMBER_TERM_COLUMNS,
      'The terms could not be read right now.'
    ),
    readRowsForKeys(
      'congress_bills',
      'sponsor_bioguide_id',
      [bioguideId],
      SPONSORED_BILL_COLUMNS,
      'The bills could not be read right now.'
    ),
    readMemberScorecards(bioguideId),
  ]);
  const memberTerms = resolvedTerms.length > 0 ? resolvedTerms : terms.rows;
  const [trades, campaignMoney, officeSpending] = await Promise.all([
    loadMemberTradeDisclosures(bioguideId, terms.rows),
    loadCampaignMoney(matched.fec_ids),
    readOfficeSpending(bioguideId),
  ]);

  const dossier = transformMemberOfCongressDossier(
    spec,
    rollupMode,
    matched,
    memberTerms,
    bills.rows,
    scores,
    bills.coverage,
    trades,
    campaignMoney,
    resolvedPerson?.asOf
  );
  return addOfficeSpending(dossier, officeSpending);
}
