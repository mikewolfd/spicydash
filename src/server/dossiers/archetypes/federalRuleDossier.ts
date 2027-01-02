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
  asNumber,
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
import { describeMeetingLogYears, elapsedDaysBetween, findMeetingLogSpan, OIRA_MEETINGS, type MeetingLogSpan } from './oiraMeetings.ts';
import {
  buildRuleActionCardData,
  buildRuleCommentersTable,
  buildRuleLegalPostureBanner,
  buildRuleLobbyingTable,
  deriveHonestRuleStage,
  normalizeRuleCommenters,
  RULE_COMMENT_COUNTS_READ,
  RULE_COMMENTERS_READ,
  RULE_LOBBYING_READ,
  type CraDisapprovalRecord,
  type RulePostureRecord,
} from './ruleActionCard.ts';
import {
  buildRuleBackground,
  MAJOR_RULE_REPORTS,
  RULE_AGENDA,
  type RuleBackground,
} from './ruleAgenda.ts';
import {
  buildLaterCfrActionsTable,
  CFR_PART_HISTORY_READ,
  extractRuleFileCode,
  findLaterCfrActions,
  openDocketOfDocument,
  readRuleDocument,
  readRuleHistory,
  resolveCommentCloseDate,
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
      coveredRange: describeMeetingLogYears(span),
    };
  }
  return { state: 'confirmed_empty', reason: `The meeting log covers ${describeMeetingLogYears(span)} only.` };
}

function formatMeetingStatValue(
  coverage: CoverageState,
  span: MeetingLogSpan | null
): string {
  if (coverage.state === 'not_covered' && span) {
    return `Not in ${describeMeetingLogYears(span)} log`;
  }
  if (coverage.state === 'confirmed_empty' && span) {
    return `0 (${describeMeetingLogYears(span)} only)`;
  }
  return formatCoverageStatDisplay(coverage).displayValue;
}

function formatOpenReviewDays(days: number | null, status: string, received: string, asOf: string): string {
  if (days !== null) return Math.round(days).toLocaleString('en-US');
  if (/under review/i.test(status)) {
    const elapsed = elapsedDaysBetween(dossierIsoDay(received), asOf);
    return elapsed !== null ? `${elapsed.toLocaleString('en-US')} (open)` : 'Still open';
  }
  return '—';
}

function buildReviewsTable(reviews: RawDossierRow[], coverage: CoverageState, asOf: string): DataTableSection {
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
      const status = s(r.review_status) || NOT_REPORTED;
      const received = s(r.received_date);
      const elapsed =
        days !== null
          ? Math.round(days)
          : /under review/i.test(status)
            ? elapsedDaysBetween(dossierIsoDay(received), asOf)
            : null;
      return {
        id: `rev-${idx}`,
        cells: {
          stage: s(r.stage) || NOT_REPORTED,
          ...(hasSeveralTitles ? { title: s(r.title) || NOT_REPORTED } : {}),
          received: formatCleanDateToken(received) || NOT_REPORTED,
          days: formatOpenReviewDays(days, status, received, asOf),
          significant: formatYesNo(r.economically_significant),
          status,
        },
        ...(elapsed !== null ? { sortValues: { days: elapsed } } : {}),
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

export interface RuleDossierExtras {
  cfrRows?: readonly RawDossierRow[];
  totalComments?: number;
  commenterRows?: readonly RawDossierRow[];
  lobbyingRows?: readonly RawDossierRow[];
  lobbyingCoverage?: CoverageState;
  posture?: RulePostureRecord;
  craLinks?: readonly CraDisapprovalRecord[];
  today?: string;
}

function buildRuleIdentifiers(params: {
  document?: RuleDocument;
  closeDate: string;
  today: string;
  docketIds: readonly string[];
  rin: string;
  registerLink: ReturnType<typeof composeOfficialSourceLink>;
  agencyName: string;
  isSharedNumber: boolean;
  stage: string;
}): LiveArchetypeDossier['identifiers'] {
  const { document, closeDate, today, docketIds, rin, registerLink, agencyName, isSharedNumber, stage } = params;
  return [
    ...(document
      ? [
          { label: 'Document number', value: document.number, system: 'federal_register', href: document.url || undefined },
          ...(document.frCitation ? [{ label: 'FR citation', value: document.frCitation, system: 'plain' }] : []),
          ...(closeDate ? [{ label: closeDate >= today ? 'Comments close' : 'Comments closed', value: formatUtcShortDate(closeDate), system: 'plain' }] : []),
          ...describeCfrParts(document),
          ...describeDockets(docketIds),
        ]
      : []),
    ...(rin ? [{ label: 'Rule RIN', value: rin, system: 'federal_register', href: registerLink?.url }] : []),
    ...(agencyName ? [{ label: 'Agency', value: agencyName, system: 'plain', destination: linkTo('federal-agency', agencyName) }] : []),
    ...(isSharedNumber ? [{ label: 'Used for', value: 'Many separate rules', system: 'plain' }] : []),
    ...(stage ? [{ label: 'Latest stage', value: stage, system: 'plain' }] : []),
  ];
}

function buildRuleStats(params: {
  totalComments?: number;
  openDocket?: OpenDocket;
  primaryDocketId: string;
  commentersCount: number;
  hasReviews: boolean;
  reviewsFmt: ReturnType<typeof formatCoverageStatDisplay>;
  effReviewsCoverage: CoverageState;
  isSharedNumber: boolean;
  meetingsDisplayValue: string;
  meetingSpan: MeetingLogSpan | null;
  meetingsFmt: ReturnType<typeof formatCoverageStatDisplay>;
  effMeetingsCoverage: CoverageState;
  matchedMeetingsCount: number;
  notCovered: boolean;
}): LiveArchetypeDossier['stats'] {
  const {
    totalComments, openDocket, primaryDocketId, commentersCount, hasReviews,
    reviewsFmt, effReviewsCoverage, isSharedNumber, meetingsDisplayValue,
    meetingSpan, meetingsFmt, effMeetingsCoverage, matchedMeetingsCount, notCovered,
  } = params;
  const stats: LiveArchetypeDossier['stats'] = [];
  if (totalComments !== undefined && totalComments > 0) {
    stats.push({
      label: openDocket ? 'Comments so far' : 'Public comments',
      value: totalComments.toLocaleString('en-US'),
      numericValue: totalComments,
      scopeNote: openDocket ? `Open until ${formatUtcShortDate(openDocket.closes)}` : primaryDocketId ? `Docket ${primaryDocketId}` : undefined,
      plainNote: openDocket
        ? `Public comments since the period opened on ${formatUtcShortDate(openDocket.opened)}. Many can come from one campaign.`
        : 'Comments counted on Regulations.gov for this docket. Many can come from one campaign.',
      targetSectionId: commentersCount > 0 ? 'rule-commenters' : undefined,
      stafferNote: 'comments_index / docket_daily_comment_volume by docket_id.',
    });
  }
  if (hasReviews) {
    stats.push(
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
        value: meetingsDisplayValue,
        scopeNote: meetingSpan ? `Meeting log covers ${describeMeetingLogYears(meetingSpan)} only` : meetingsFmt.scopeNote,
        coverage: effMeetingsCoverage,
        targetSectionId: matchedMeetingsCount > 0 ? 'rule-oira-meetings' : undefined,
        plainNote:
          notCovered && meetingSpan
            ? `${SITE_NAME} has no meeting records outside ${describeMeetingLogYears(meetingSpan)}.`
            : 'Meetings that outside groups held with White House reviewers.',
        stafferNote: 'oira_meetings by rin (full table read).',
      }
    );
  }
  return stats;
}

function buildRuleSummary(params: {
  document?: RuleDocument;
  today: string;
  history: readonly import('./ruleDocuments.ts').RuleHistoryItem[];
  openDocket?: OpenDocket;
  isSharedNumber: boolean;
  agencyName: string;
  reviewPhrase: string;
  stage: string;
  hasReviews: boolean;
  meetingPhrase: string;
}): string {
  const { document, today, history, openDocket, isSharedNumber, agencyName, reviewPhrase, stage, hasReviews, meetingPhrase } = params;
  if (document) return summarizeRuleDocument(document, today, history, openDocket);
  const agency = agencyName ? ` from the ${agencyName.replace(/^the\s+/i, '')}` : '';
  if (isSharedNumber) {
    return `${agencyName ? `The ${agencyName.replace(/^the\s+/i, '')}` : 'An agency'} uses this number for many separate rules. The ${reviewPhrase} listed here can each be of a different one.`;
  }
  if (stage.includes('unpublished')) {
    return `This rule${agency} is a ${stage}. It is not yet published in the Federal Register or in effect.${meetingPhrase}`;
  }
  const documents = countOf(history.length, 'document', 'documents');
  return `This federal rule${agency} has ${hasReviews ? `${reviewPhrase} on record` : `${documents} in the Federal Register`}.${meetingPhrase}${openDocket ? ` You can comment on it until ${formatUtcShortDate(openDocket.closes)}.` : ''}`;
}

function buildRuleExternalLinks(params: {
  commentUrl: string;
  document?: RuleDocument;
  registerLink: ReturnType<typeof composeOfficialSourceLink>;
  hasLobbyingRows: boolean;
  ldaSearchTerm: string;
  isSharedNumber: boolean;
  hasLobbyingCoverage: boolean;
}): NonNullable<LiveArchetypeDossier['externalLinks']> {
  const { commentUrl, document, registerLink, hasLobbyingRows, ldaSearchTerm, isSharedNumber, hasLobbyingCoverage } = params;
  return [
    ...(commentUrl ? [{ label: 'Submit comment on Regulations.gov', url: commentUrl, primary: true }] : []),
    ...(document?.url ? [{ label: 'Read the full text in the Federal Register', url: document.url }] : []),
    ...(registerLink && !document ? [{ label: 'Find this rule in the Federal Register', url: registerLink.url }] : []),
    ...(!hasLobbyingRows && ldaSearchTerm && !isSharedNumber && hasLobbyingCoverage
      ? [{ label: 'Search Senate LDA filings', url: `https://lda.senate.gov/filings/public/filing/search/?specific_issues=${encodeURIComponent(ldaSearchTerm)}` }]
      : []),
  ];
}

function buildRuleDdkTables(params: {
  newest?: import('./ruleDocuments.ts').RuleHistoryItem;
  document?: RuleDocument;
  laterCfrCount: number;
  hasReviews: boolean;
  rin: string;
  hasHistory: boolean;
  openDocket?: OpenDocket;
}): LiveArchetypeDossier['ddkTables'] {
  const { newest, document, laterCfrCount, hasReviews, rin, hasHistory, openDocket } = params;
  return [
    ...(newest
      ? [{
          tableName: 'federal_register_documents',
          plainRole: 'Rules and notices as published',
          ...(document ? { filterHint: `document_number = '${document.number}'` } : {}),
        }]
      : []),
    ...(laterCfrCount > 0
      ? [{ tableName: 'federal_register_cfr_references', plainRole: 'Later rules and notices affecting the same CFR part' }]
      : []),
    ...(hasReviews
      ? [
          { tableName: 'oira_reviews', plainRole: 'White House reviews of draft rules', filterHint: `rin = '${rin}'` },
          { tableName: 'oira_meetings', plainRole: 'Outside groups that met White House reviewers', filterHint: `rin = '${rin}'` },
        ]
      : []),
    ...(rin && (!document || hasHistory)
      ? [
          { tableName: 'unified_agenda', plainRole: 'Agencies’ descriptions of planned rules', filterHint: `rin = '${rin}'` },
          { tableName: 'gao_reports', plainRole: 'GAO reports to Congress on major rules' },
        ]
      : []),
    ...(openDocket ? OPEN_COMMENT_SOURCES : []),
  ];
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
  meetingSpan: MeetingLogSpan | null = findMeetingLogSpan(meetingRows),
  extras?: RuleDossierExtras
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

  const today = extras?.today ?? new Date().toISOString().slice(0, 10);
  const latest = matchedReviews[0];
  const matchedMeetings = meetingRows
    .filter((m) => s(m.rin).toUpperCase() === rin)
    .sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)));
  const heldMeetings = matchedMeetings.filter(wasMeetingHeld);
  const effReviewsCoverage: CoverageState =
    reviewsCoverage?.state === 'partial_sample'
      ? { ...reviewsCoverage, matchedInSample: matchedReviews.length }
      : { state: 'complete', count: matchedReviews.length };
  const effMeetingsCoverage = getMeetingsCoverage(matchedReviews, heldMeetings, meetingSpan, meetingsCoverage);
  const reviewsFmt = formatCoverageStatDisplay(effReviewsCoverage);
  const meetingsFmt = formatCoverageStatDisplay(effMeetingsCoverage);
  const meetingsDisplayValue = formatMeetingStatValue(effMeetingsCoverage, meetingSpan);
  const notCovered = effMeetingsCoverage.state === 'not_covered';

  const agencyName = document?.agency || s(latest?.agency_name) || newest?.agency || '';
  const stage = deriveHonestRuleStage(document, history, matchedReviews, isSharedNumber);
  const registerLink = rin ? composeOfficialSourceLink(rin, 'rin') : null;
  const reviewPhrase = countOf(matchedReviews.length, 'White House review', 'White House reviews');
  const meetingPhrase =
    heldMeetings.length > 0
      ? ` Outside groups had ${countOf(heldMeetings.length, 'logged meeting', 'logged meetings')} with reviewers.`
      : notCovered && meetingSpan
        ? ` Our log of outside meetings covers ${describeMeetingLogYears(meetingSpan)} only, so it cannot show any for this rule.`
        : '';

  const laterCfrActions = findLaterCfrActions(document, history, extras?.cfrRows ?? []);
  const legalPostureBanner = buildRuleLegalPostureBanner({
    document, history, laterCfrActions, matchedReviews, agencyName,
    posture: extras?.posture, craLinks: extras?.craLinks,
  });

  const docketIds = document
    ? [...new Set([...(document.regsDockets ?? []), ...document.dockets.flatMap(findDocketNumbers)])]
    : [];
  const primaryDocketId = openDocket?.id || docketIds[0] || '';
  const commenters = normalizeRuleCommenters(extras?.commenterRows ?? []);
  const totalComments = extras?.totalComments ?? openDocket?.comments;
  const fileCode = document
    ? extractRuleFileCode(document.title, document.abstract, document.dockets)
    : extractRuleFileCode(s(latest?.title), '', []);
  const closeDate = document ? resolveCommentCloseDate(document, history, openDocket) : (openDocket?.closes ?? '');
  const isCommentOpen = Boolean(openDocket || (closeDate && closeDate >= today && primaryDocketId));
  const reviewAsOf = today;

  const { passage, first, last } = buildRuleBackground(rin, background);
  const tables: DataTableSection[] = [
    ...first,
    ...buildLaterCfrActionsTable(laterCfrActions),
    ...buildRuleCommentersTable(totalComments, commenters, primaryDocketId || undefined),
    ...(hasReviews ? [buildReviewsTable(matchedReviews, effReviewsCoverage, reviewAsOf)] : []),
    ...(matchedMeetings.length > 0 ? [buildMeetingsTable(matchedMeetings, effMeetingsCoverage)] : []),
    ...buildRuleLobbyingTable(extras?.lobbyingRows ?? [], rin, fileCode, extras?.lobbyingCoverage),
    ...last,
  ];

  const ruleActionCard = buildRuleActionCardData({
    rin, document, history, matchedReviews, agencyName, openDocket, today,
    banner: legalPostureBanner, docketId: primaryDocketId || undefined,
    totalComments, commenters, gaoRows: background?.gaoReports.rows ?? [],
  });
  const commentUrl = openDocket ? docketUrl(openDocket.id) : primaryDocketId && isCommentOpen ? docketUrl(primaryDocketId) : '';
  const ldaSearchTerm = (rin || fileCode).trim();

  return {
    key: document?.number ?? rin,
    archetype: 'federal-rule',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: isSharedNumber ? `Rule number ${rin}, used for many rules` : document?.title || s(latest?.title) || newest?.title || `Federal rule ${rin || key}`,
    subtitle: [agencyName, document ? `Document ${document.number}` : `RIN ${rin}`, document?.frCitation, stage].filter(Boolean).join(' · '),
    catalogSources: ['spicygov'],
    servingTable: hasReviews && !document ? 'oira_reviews' : 'federal_register_documents',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: buildRuleSummary({ document, today, history, openDocket, isSharedNumber, agencyName, reviewPhrase, stage, hasReviews, meetingPhrase }),
    passage,
    whyItMatters: '',
    legalPostureBanner,
    ruleActionCard,
    externalLinks: buildRuleExternalLinks({
      commentUrl, document, registerLink,
      hasLobbyingRows: (extras?.lobbyingRows?.length ?? 0) > 0,
      ldaSearchTerm, isSharedNumber, hasLobbyingCoverage: Boolean(extras?.lobbyingCoverage),
    }),
    identifiersHeading: 'Rule facts',
    identifiers: buildRuleIdentifiers({ document, closeDate, today, docketIds, rin, registerLink, agencyName, isSharedNumber, stage }),
    stats: buildRuleStats({
      totalComments, openDocket, primaryDocketId, commentersCount: commenters.length,
      hasReviews, reviewsFmt, effReviewsCoverage, isSharedNumber,
      meetingsDisplayValue, meetingSpan, meetingsFmt, effMeetingsCoverage,
      matchedMeetingsCount: matchedMeetings.length, notCovered,
    }),
    relationships: [],
    tables,
    ddkTables: buildRuleDdkTables({
      newest, document, laterCfrCount: laterCfrActions.length,
      hasReviews, rin, hasHistory: Boolean(background?.history), openDocket,
    }),
  };
}

const RIN_SHAPE = /^\d{4}-[a-z]{2}\d{2}$/i;
const CFR_PARTS_NAMED = 10;
const DOCKETS_NAMED = 3;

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
function describeDockets(dockets: readonly string[]): LiveArchetypeDossier['identifiers'] {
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
  const today = new Date().toISOString().slice(0, 10);
  const cfrKeys = document ? document.cfr.flatMap((part) => cfrKeyOf(part) ?? []).slice(0, CFR_PARTS_NAMED) : [];
  const docketIds = document ? [...new Set([...(document.regsDockets ?? []), ...document.dockets.flatMap(findDocketNumbers)])] : [];
  const fileCode = document ? extractRuleFileCode(document.title, document.abstract, document.dockets) : '';
  const lobbyingKeys = [...new Set([rin, fileCode].filter(Boolean))];

  const [published, reviewsSlice, meetingsSlice, agenda, gaoReports, dockets, cfrSlice, countSlice, commenterSlice, lobbyingSlice] = await Promise.all([
    reading,
    readFiledRows(OIRA_REVIEWS, keys),
    readFiledRows(OIRA_MEETINGS, keys),
    readKeyedRows(RULE_AGENDA, keysOfOneRule),
    readFiledRows(MAJOR_RULE_REPORTS, keysOfOneRule),
    loadPublishedOpenDockets(today).catch(warnEmpty('federalRuleDossier', 'comment_periods')),
    cfrKeys.length > 0 ? readKeyedRows(CFR_PART_HISTORY_READ, cfrKeys) : Promise.resolve({ rows: [], coverage: { state: 'complete' as const, count: 0 } }),
    docketIds.length > 0 ? readKeyedRows(RULE_COMMENT_COUNTS_READ, docketIds.slice(0, 2)) : Promise.resolve({ rows: [], coverage: { state: 'complete' as const, count: 0 } }),
    docketIds.length > 0 ? readKeyedRows(RULE_COMMENTERS_READ, docketIds.slice(0, 2)) : Promise.resolve({ rows: [], coverage: { state: 'complete' as const, count: 0 } }),
    lobbyingKeys.length > 0 ? readKeyedRows(RULE_LOBBYING_READ, lobbyingKeys) : Promise.resolve({ rows: [], coverage: { state: 'not_loaded' as const, reason: 'No rule number.' } }),
  ]);
  if (!document) requireReadableSource(reviewsSlice, 'White House rule reviews');

  const totalFromCounts = countSlice.rows.reduce((sum, row) => sum + asNumber(row.row_count), 0);
  const openDocket = document
    ? openDocketOfDocument(dockets, document, today)
    : isSharedNumber ? undefined : openDocketOfRule(dockets, rin);

  return transformFederalRuleDossier(
    spec,
    key,
    rollupMode,
    reviewsSlice.rows,
    meetingsSlice.rows,
    reviewsSlice.coverage,
    meetingsSlice.coverage,
    { agenda, gaoReports, document, history: readRuleHistory(published.rows), isSharedNumber: !document && isSharedNumber },
    openDocket,
    meetingsSlice.summary,
    {
      cfrRows: cfrSlice.rows,
      totalComments: totalFromCounts > 0 ? totalFromCounts : openDocket?.comments,
      commenterRows: commenterSlice.rows,
      lobbyingRows: lobbyingSlice.rows,
      lobbyingCoverage: lobbyingSlice.coverage,
      today,
    }
  );
}
