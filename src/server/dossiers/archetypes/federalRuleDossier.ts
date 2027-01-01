import { cfrKeyOf } from '../../../data/cfrCitations.ts';
import { SITE_NAME } from '../../../data/siteName.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { findDocketNumbers } from '../../../data/docketNumbers.ts';
import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asOptionalNumber,
  asString as s,
  formatUtcShortDate,
  isPlaceholderEntityKey,
} from '../../../utils/civicPrimitives.ts';
import { formatCleanDateToken } from '../../../utils/civicLabelFormatters.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import {
  dossierIsoDay,
  linkTo,
  requireReadableSource,
  type RawDossierRow,
} from '../dossierHelpers.ts';
import type { FiledTable } from '../../core/lookupFiles.ts';
import { warnEmpty } from '../../logger.ts';
import { docketUrl, loadPublishedOpenDockets, OPEN_COMMENT_SOURCES, openDocketOfRule, type OpenDocket } from '../../openCommentPeriods.ts';
import { readFiledRows, readKeyedRows, type KeyedRows } from '../keyedReads.ts';
import { findMeetingLogSpan, OIRA_MEETINGS, type MeetingLogSpan } from './oiraMeetings.ts';
import {
  buildRuleBackground,
  MAJOR_RULE_REPORTS,
  RULE_AGENDA,
  type RuleBackground,
} from './ruleAgenda.ts';
import {
  openDocketOfDocument,
  readRuleDocument,
  readRuleHistory,
  RULE_DOCUMENTS,
  RULE_HISTORY,
  summarizeRuleDocument,
  type RuleDocument,
} from './ruleDocuments.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

export const OIRA_REVIEWS: FiledTable = {
  table: 'oira_reviews',
  keyColumn: 'rin',
  columns: [
    'rin', 'agency_name', 'title', 'stage', 'received_date', 'concluded_date', 'review_status', 'review_days',
    'economically_significant',
  ],
  // Thousands of reviews have "UNKNOWN" for a rule number
  keysOf: (row) => (isPlaceholderEntityKey(s(row.rin)) ? [] : [s(row.rin)]),
};

function describeLogYears({ first, last }: MeetingLogSpan): string {
  const [firstYear, lastYear] = [first.slice(0, 4), last.slice(0, 4)];
  return firstYear === lastYear ? firstYear : `${firstYear}–${lastYear}`;
}

/** Meetings happen while a review is open, so only an overlapping review could have one logged. */
function wasOpenDuring(review: RawDossierRow, span: MeetingLogSpan): boolean {
  const received = dossierIsoDay(review.received_date);
  if (!received) return false;
  if (received > span.last) return false;
  if (s(review.review_status).toLowerCase() === 'under review') return true;
  // A finished review with no end date is known only to have been open on the day it arrived.
  return (dossierIsoDay(review.concluded_date) || received) >= span.first;
}

/** The log also keeps requests where nobody came or the meeting had not happened yet. */
function wasMeetingHeld(meeting: RawDossierRow): boolean {
  const status = s(meeting.meeting_status).toLowerCase();
  return !status || status === 'completed';
}

function getMeetingsCoverage(
  reviews: RawDossierRow[],
  heldMeetings: RawDossierRow[],
  span: MeetingLogSpan | null,
  sourceCoverage?: CoverageState
): CoverageState {
  if (
    sourceCoverage?.state === 'partial_sample' ||
    sourceCoverage?.state === 'failed' ||
    sourceCoverage?.state === 'not_loaded'
  ) {
    return sourceCoverage;
  }
  if (heldMeetings.length > 0) return { state: 'complete', count: heldMeetings.length };
  if (!span) return { state: 'not_loaded', reason: 'The meeting log is empty.' };
  if (!reviews.some((review) => wasOpenDuring(review, span))) {
    return {
      state: 'not_covered',
      reason: 'The meeting log does not reach the dates this rule was reviewed',
      coveredRange: describeLogYears(span),
    };
  }
  return { state: 'confirmed_empty', reason: `The meeting log covers ${describeLogYears(span)} only.` };
}

function buildReviewsTable(reviews: RawDossierRow[], coverage: CoverageState): DataTableSection {
  // Some old rule numbers were reused for many rules, so the title tells the rows apart.
  const hasSeveralTitles = new Set(reviews.map((r) => s(r.title))).size > 1;
  return {
    id: 'rule-oira-reviews',
    title: 'White House review history',
    subtitle:
      'Each time the Office of Information and Regulatory Affairs (OIRA) reviewed a draft under this rule number.',
    sourceTable: 'oira_reviews',
    coverage,
    columns: [
      { key: 'stage', label: 'Rulemaking stage' },
      ...(hasSeveralTitles ? [{ key: 'title', label: 'Title at the time' }] : []),
      { key: 'received', label: 'Received', mono: true },
      { key: 'days', label: 'Review days', align: 'right', mono: true },
      { key: 'significant', label: 'Economically significant' },
      { key: 'status', label: 'Status' },
    ],
    rows: reviews.map((r, idx) => {
      const days = asOptionalNumber(r.review_days);
      return {
        id: `rev-${idx}`,
        cells: {
          stage: s(r.stage) || NOT_REPORTED,
          ...(hasSeveralTitles ? { title: s(r.title) || NOT_REPORTED } : {}),
          received: formatCleanDateToken(s(r.received_date)) || NOT_REPORTED,
          days: days === null ? '—' : Math.round(days).toLocaleString('en-US'),
          significant: formatYesNo(r.economically_significant),
          status: s(r.review_status) || NOT_REPORTED,
        },
      };
    }),
  };
}

function formatYesNo(value: unknown): string {
  const text = s(value).toLowerCase();
  if (text === 'yes' || text === 'true') return 'Yes';
  if (text === 'no' || text === 'false') return 'No';
  return NOT_REPORTED;
}

function buildMeetingsTable(meetings: RawDossierRow[], coverage: CoverageState): DataTableSection {
  return {
    id: 'rule-oira-meetings',
    title: 'Outside groups that met White House reviewers',
    subtitle: 'Organizations and people who asked to meet White House reviewers about this rule.',
    sourceTable: 'oira_meetings',
    coverage,
    columns: [
      { key: 'date', label: 'Meeting date', mono: true },
      { key: 'org', label: 'Requesting organization' },
      { key: 'requestor', label: 'Representative' },
      { key: 'status', label: 'Status' },
    ],
    rows: meetings.map((m, idx) => {
      const url = s(m.url);
      return {
        id: `mtg-${idx}`,
        cells: {
          date: formatCleanDateToken(s(m.meeting_date)) || '—',
          org: normalizeDisplayName(s(m.requestor_organization)) || NOT_REPORTED,
          requestor: normalizeDisplayName(s(m.requestor_name)) || NOT_REPORTED,
          status: s(m.meeting_status) || NOT_REPORTED,
        },
        cellHrefs: url.startsWith('https://www.reginfo.gov/')
          ? { date: { url, label: 'Open meeting record on Reginfo.gov', external: true } }
          : undefined,
      };
    }),
  };
}

/**
 * A rule is identified by its RIN, or by the document number of its text in the Federal Register.
 * Words from a title belong in search. A page needs a White House review or a published document.
 */
export function transformFederalRuleDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  reviewRows: RawDossierRow[],
  meetingRows: RawDossierRow[],
  reviewsCoverage?: CoverageState,
  meetingsCoverage?: CoverageState,
  background?: RuleBackground,
  openDocket?: OpenDocket,
  meetingSpan: MeetingLogSpan | null = findMeetingLogSpan(meetingRows)
): LiveArchetypeDossier | null {
  const { document, history = [], isSharedNumber = false } = background ?? {};
  const rin = document ? (document.rins[0] ?? '').toUpperCase() : key.trim().toUpperCase();
  if (!document && isPlaceholderEntityKey(rin)) return null;
  const matchedReviews = reviewRows
    .filter((r) => s(r.rin).toUpperCase() === rin)
    .sort((a, b) => s(b.received_date).localeCompare(s(a.received_date)));
  const hasReviews = matchedReviews.length > 0;
  const newest = document ?? history[0];
  if (!hasReviews && !newest) return null;

  const latest = matchedReviews[0];
  const matchedMeetings = meetingRows
    .filter((m) => s(m.rin).toUpperCase() === rin)
    .sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)));
  const heldMeetings = matchedMeetings.filter(wasMeetingHeld);
  const effReviewsCoverage: CoverageState =
    reviewsCoverage?.state === 'partial_sample'
      ? { ...reviewsCoverage, matchedInSample: matchedReviews.length }
      : { state: 'complete', count: matchedReviews.length };
  const effMeetingsCoverage = getMeetingsCoverage(
    matchedReviews,
    heldMeetings,
    meetingSpan,
    meetingsCoverage
  );
  const reviewsFmt = formatCoverageStatDisplay(effReviewsCoverage);
  const meetingsFmt = formatCoverageStatDisplay(effMeetingsCoverage);
  const notCovered = effMeetingsCoverage.state === 'not_covered';

  const agencyName = document?.agency || s(latest?.agency_name) || newest?.agency || '';
  const stage = document || isSharedNumber ? '' : s(latest?.stage);
  // Searches the Federal Register by rule number, so it works for a rule of any year.
  const registerLink = rin ? composeOfficialSourceLink(rin, 'rin') : null;
  const reviewPhrase = countOf(
    matchedReviews.length,
    'White House review',
    'White House reviews'
  );
  const meetingPhrase =
    heldMeetings.length > 0
      ? ` Outside groups had ${countOf(heldMeetings.length, 'logged meeting', 'logged meetings')} with reviewers.`
      : notCovered && meetingSpan
        ? ` Our log of outside meetings covers ${describeLogYears(meetingSpan)} only, so it cannot show any for this rule.`
        : '';

  const { passage, first, last } = buildRuleBackground(rin, background);
  const tables = [...first, ...(hasReviews ? [buildReviewsTable(matchedReviews, effReviewsCoverage)] : [])];
  if (matchedMeetings.length > 0) {
    tables.push(buildMeetingsTable(matchedMeetings, effMeetingsCoverage));
  }
  tables.push(...last);

  const documents = countOf(history.length, 'document', 'documents');
  const summary = document
    ? summarizeRuleDocument(document, new Date().toISOString().slice(0, 10))
    : isSharedNumber
      ? `${agencyName ? `The ${agencyName.replace(/^the\s+/i, '')}` : 'An agency'} uses this number for many separate rules. The ${reviewPhrase} listed here can each be of a different one.`
      : `This federal rule${agencyName ? ` from the ${agencyName.replace(/^the\s+/i, '')}` : ''} has ${hasReviews ? `${reviewPhrase} on record` : `${documents} in the Federal Register`}.${meetingPhrase}${openDocket ? ` You can comment on it until ${formatUtcShortDate(openDocket.closes)}.` : ''}`;

  return {
    key: document?.number ?? rin,
    archetype: 'federal-rule',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: isSharedNumber ? `Rule number ${rin}, used for many rules` : document?.title || s(latest?.title) || newest?.title || `Federal rule ${rin || key}`,
    subtitle: [agencyName, document ? `Document ${document.number}` : `RIN ${rin}`, stage].filter(Boolean).join(' · '),
    catalogSources: ['spicygov'],
    servingTable: hasReviews && !document ? 'oira_reviews' : 'federal_register_documents',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: summary,
    passage,
    whyItMatters: '',
    externalLinks: [
      ...(openDocket ? [{ label: 'Comment on this rule at Regulations.gov', url: docketUrl(openDocket.id) }] : []),
      ...(document?.url ? [{ label: 'Read the full text in the Federal Register', url: document.url }] : []),
      ...(registerLink && !document ? [{ label: 'Find this rule in the Federal Register', url: registerLink.url }] : []),
    ],
    identifiersHeading: 'Rule facts',
    identifiers: [
      ...(document
        ? [
            { label: 'Document number', value: document.number, system: 'federal_register', href: document.url || undefined },
            ...describeCfrParts(document),
            ...describeDockets(document.dockets),
          ]
        : []),
      ...(rin ? [{ label: 'Rule RIN', value: rin, system: 'federal_register', href: registerLink?.url }] : []),
      ...(agencyName ? [{ label: 'Agency', value: agencyName, system: 'plain', destination: linkTo('federal-agency', agencyName) }] : []),
      ...(isSharedNumber ? [{ label: 'Used for', value: 'Many separate rules', system: 'plain' }] : []),
      ...(stage ? [{ label: 'Latest stage', value: stage, system: 'plain' }] : []),
    ],
    stats: [
      ...(openDocket
        ? [
            {
              label: 'Comments so far',
              value: openDocket.comments.toLocaleString('en-US'),
              numericValue: openDocket.comments,
              scopeNote: `Open until ${formatUtcShortDate(openDocket.closes)}`,
              plainNote: `Public comments since the period opened on ${formatUtcShortDate(openDocket.opened)}. Many can come from one campaign.`,
              stafferNote: 'docket_daily_comment_volume by docket, from comment_periods by rin.',
            },
          ]
        : []),
      ...(hasReviews
        ? [
            {
              label: 'White House reviews',
              value: reviewsFmt.displayValue,
              scopeNote: reviewsFmt.scopeNote,
              coverage: effReviewsCoverage,
              targetSectionId: 'rule-oira-reviews',
              plainNote: `Times the White House regulatory office (OIRA) received a draft ${isSharedNumber ? 'under this rule number' : 'of this rule'}.`,
              stafferNote: 'oira_reviews by rin (full table read).',
            },
            {
              label: 'Meetings with outside groups',
              value: meetingsFmt.displayValue,
              scopeNote: meetingSpan ? `Meeting log covers ${describeLogYears(meetingSpan)} only` : meetingsFmt.scopeNote,
              coverage: effMeetingsCoverage,
              targetSectionId: matchedMeetings.length > 0 ? 'rule-oira-meetings' : undefined,
              plainNote:
                notCovered && meetingSpan
                  ? `${SITE_NAME} has no meeting records outside ${describeLogYears(meetingSpan)}.`
                  : 'Meetings that outside groups held with White House reviewers.',
              stafferNote: 'oira_meetings by rin (full table read).',
            },
          ]
        : []),
    ],
    relationships: [],
    tables,
    ddkTables: [
      ...(newest
        ? [
            {
              tableName: 'federal_register_documents',
              plainRole: 'Rules and notices as published',
              ...(document ? { filterHint: `document_number = '${document.number}'` } : {}),
            },
          ]
        : []),
      ...(hasReviews
        ? [
            { tableName: 'oira_reviews', plainRole: 'White House reviews of draft rules', filterHint: `rin = '${rin}'` },
            { tableName: 'oira_meetings', plainRole: 'Outside groups that met White House reviewers', filterHint: `rin = '${rin}'` },
          ]
        : []),
      ...(rin && (!document || background?.history)
        ? [
            { tableName: 'unified_agenda', plainRole: 'Agencies’ descriptions of planned rules', filterHint: `rin = '${rin}'` },
            { tableName: 'gao_reports', plainRole: 'GAO reports to Congress on major rules' },
          ]
        : []),
      ...(openDocket ? OPEN_COMMENT_SOURCES : []),
    ],
  };
}

const RIN_SHAPE = /^\d{4}-[a-z]{2}\d{2}$/i;
const CFR_PARTS_NAMED = 3;
const DOCKETS_NAMED = 2;

/** Each part opens our page for it, or the official text when it is no longer in the rule book. */
function describeCfrParts({ cfr, cfrPages }: Pick<RuleDocument, 'cfr' | 'cfrPages'>): LiveArchetypeDossier['identifiers'] {
  const more = cfr.length - CFR_PARTS_NAMED;
  return [
    ...cfr.slice(0, CFR_PARTS_NAMED).map((value) => {
      const [title, part] = value.split(' CFR Part ');
      const key = cfrKeyOf(value);
      return {
        label: 'Regulation changed',
        value,
        system: 'plain' as const,
        ...(key && cfrPages.includes(key)
          ? { destination: linkTo('cfr-part', key) }
          : { href: `https://www.ecfr.gov/current/title-${encodeURIComponent(title)}/part-${encodeURIComponent(part)}` }),
      };
    }),
    ...(more > 0 ? [{ label: 'Also changed', value: `${more} more ${more === 1 ? 'part' : 'parts'}`, system: 'plain' as const }] : []),
  ];
}

/** Only dockets on Regulations.gov have a page here. */
function describeDockets(dockets: string[]): LiveArchetypeDossier['identifiers'] {
  return dockets
    .flatMap(findDocketNumbers)
    .slice(0, DOCKETS_NAMED)
    .map((id) => ({ label: 'Docket', value: id, system: 'plain', destination: linkTo('docket', id) }));
}

/**
 * What the page of a rule number is made of. Both are empty when the number has no page of its own,
 * or stands for many unrelated rules, so a link to it would not lead to one rule.
 */
export async function readRuleOfNumber(rin: string): Promise<{ documents: KeyedRows; reviews: KeyedRows }> {
  const none: KeyedRows = { rows: [], coverage: { state: 'complete', count: 0 } };
  if (!RIN_SHAPE.test(rin)) return { documents: none, reviews: none };
  const [documents, reviews] = await Promise.all([readKeyedRows(RULE_HISTORY, [rin]), readFiledRows(OIRA_REVIEWS, [rin])]);
  return readRuleHistory(documents.rows) ? { documents, reviews } : { documents: none, reviews: none };
}

async function readDocument(number: string): Promise<RuleDocument | undefined> {
  const published = await readKeyedRows(RULE_DOCUMENTS, [number]);
  requireReadableSource(published, 'Federal Register rules');
  return readRuleDocument(published.rows, number);
}

export async function buildFederalRuleDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const wanted = key.trim();
  const document = RIN_SHAPE.test(wanted) ? undefined : await readDocument(wanted);
  const rin = document ? (document.rins[0] ?? '') : wanted;
  const reading = readKeyedRows(RULE_HISTORY, [rin]);
  // What is on file under a number that many rules share is not about this document.
  const isSharedNumber = !readRuleHistory((await reading).rows);
  const keys = document && isSharedNumber ? [] : [rin];
  const keysOfOneRule = isSharedNumber ? [] : [rin];
  const [published, reviewsSlice, meetingsSlice, agenda, gaoReports, dockets] = await Promise.all([
    reading,
    readFiledRows(OIRA_REVIEWS, keys),
    readFiledRows(OIRA_MEETINGS, keys),
    readKeyedRows(RULE_AGENDA, keysOfOneRule),
    readFiledRows(MAJOR_RULE_REPORTS, keysOfOneRule),
    loadPublishedOpenDockets().catch(warnEmpty('federalRuleDossier', 'comment_periods')),
  ]);
  if (!document) requireReadableSource(reviewsSlice, 'White House rule reviews');

  return transformFederalRuleDossier(
    spec,
    key,
    rollupMode,
    reviewsSlice.rows,
    meetingsSlice.rows,
    reviewsSlice.coverage,
    meetingsSlice.coverage,
    { agenda, gaoReports, document, history: readRuleHistory(published.rows), isSharedNumber: !document && isSharedNumber },
    document
      ? openDocketOfDocument(dockets, document, new Date().toISOString().slice(0, 10))
      : isSharedNumber ? undefined : openDocketOfRule(dockets, rin),
    meetingsSlice.summary
  );
}
