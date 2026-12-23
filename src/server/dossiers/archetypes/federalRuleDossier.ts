import { countOf } from '../../../utils/joinNames.ts';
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
  readWholeDossierTable,
  requireReadableSource,
  type RawDossierRow,
} from '../dossierHelpers.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { logDegradedRead, warnEmpty } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import { docketUrl, loadOpenDockets, OPEN_COMMENT_SOURCES, openDocketOfRule, type OpenDocket } from '../../openCommentPeriods.ts';
import { readCompleteDossierTable } from '../fullTableReads.ts';
import {
  buildRuleBackgroundTables,
  MAJOR_RULE_REPORT_COLUMNS,
  RULE_AGENDA_COLUMNS,
  type RuleBackground,
} from './ruleAgenda.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

interface MeetingLogSpan {
  first: string;
  last: string;
  label: string;
}

function getMeetingLogSpan(meetingRows: RawDossierRow[]): MeetingLogSpan | null {
  const days = meetingRows.map((m) => dossierIsoDay(m.meeting_date)).filter(Boolean).sort();
  if (days.length === 0) return null;
  const first = days[0];
  const last = days[days.length - 1];
  const [firstYear, lastYear] = [first.slice(0, 4), last.slice(0, 4)];
  return { first, last, label: firstYear === lastYear ? firstYear : `${firstYear}–${lastYear}` };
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
      coveredRange: span.label,
    };
  }
  return { state: 'confirmed_empty', reason: `The meeting log covers ${span.label} only.` };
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

/** A rule is identified only by its RIN. Words from a title belong in search. */
export function transformFederalRuleDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  reviewRows: RawDossierRow[],
  meetingRows: RawDossierRow[],
  reviewsCoverage?: CoverageState,
  meetingsCoverage?: CoverageState,
  background?: RuleBackground,
  openDocket?: OpenDocket
): LiveArchetypeDossier | null {
  const rin = key.trim().toUpperCase();
  if (isPlaceholderEntityKey(rin)) return null;
  const matchedReviews = reviewRows
    .filter((r) => s(r.rin).toUpperCase() === rin)
    .sort((a, b) => s(b.received_date).localeCompare(s(a.received_date)));
  if (!matchedReviews.length) return null;

  const latest = matchedReviews[0];
  const matchedMeetings = meetingRows
    .filter((m) => s(m.rin).toUpperCase() === rin)
    .sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)));
  const heldMeetings = matchedMeetings.filter(wasMeetingHeld);
  const effReviewsCoverage: CoverageState =
    reviewsCoverage?.state === 'partial_sample'
      ? { ...reviewsCoverage, matchedInSample: matchedReviews.length }
      : { state: 'complete', count: matchedReviews.length };
  const meetingSpan = getMeetingLogSpan(meetingRows);
  const effMeetingsCoverage = getMeetingsCoverage(
    matchedReviews,
    heldMeetings,
    meetingSpan,
    meetingsCoverage
  );
  const reviewsFmt = formatCoverageStatDisplay(effReviewsCoverage);
  const meetingsFmt = formatCoverageStatDisplay(effMeetingsCoverage);
  const notCovered = effMeetingsCoverage.state === 'not_covered';

  const agencyName = s(latest.agency_name);
  const stage = s(latest.stage);
  // Searches the Federal Register by rule number, so it works for a rule of any year.
  const registerLink = composeOfficialSourceLink(rin, 'rin');
  const reviewPhrase = countOf(
    matchedReviews.length,
    'White House review',
    'White House reviews'
  );
  const meetingPhrase =
    heldMeetings.length > 0
      ? ` Outside groups had ${countOf(heldMeetings.length, 'logged meeting', 'logged meetings')} with reviewers.`
      : notCovered && meetingSpan
        ? ` Our log of outside meetings covers ${meetingSpan.label} only, so it cannot show any for this rule.`
        : '';

  const { first, last } = buildRuleBackgroundTables(rin, background);
  const tables = [...first, buildReviewsTable(matchedReviews, effReviewsCoverage)];
  if (matchedMeetings.length > 0) {
    tables.push(buildMeetingsTable(matchedMeetings, effMeetingsCoverage));
  }
  tables.push(...last);

  return {
    key: rin,
    archetype: 'federal-rule',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: s(latest.title) || `Federal rule ${rin}`,
    subtitle: [agencyName, `RIN ${rin}`, stage].filter(Boolean).join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'oira_reviews',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `This federal rule${agencyName ? ` from the ${agencyName.replace(/^the\s+/i, '')}` : ''} has ${reviewPhrase} on record.${meetingPhrase}${openDocket ? ` You can comment on it until ${formatUtcShortDate(openDocket.closes)}.` : ''}`,
    whyItMatters: '',
    externalLinks: [
      ...(openDocket ? [{ label: 'Comment on this rule at Regulations.gov', url: docketUrl(openDocket.id) }] : []),
      ...(registerLink ? [{ label: 'Find this rule in the Federal Register', url: registerLink.url }] : []),
    ],
    identifiersHeading: 'Rulemaking docket',
    identifiers: [
      { label: 'Rule RIN', value: rin, system: 'federal_register', href: registerLink?.url },
      ...(agencyName ? [{ label: 'Agency', value: agencyName, system: 'plain' }] : []),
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
      {
        label: 'White House reviews',
        value: reviewsFmt.displayValue,
        scopeNote: reviewsFmt.scopeNote,
        coverage: effReviewsCoverage,
        targetSectionId: 'rule-oira-reviews',
        plainNote: 'Times the White House regulatory office (OIRA) received a draft of this rule.',
        stafferNote: 'oira_reviews by rin (full table read).',
      },
      {
        label: 'Meetings with outside groups',
        value: meetingsFmt.displayValue,
        scopeNote: meetingSpan ? `Meeting log covers ${meetingSpan.label} only` : meetingsFmt.scopeNote,
        coverage: effMeetingsCoverage,
        targetSectionId: matchedMeetings.length > 0 ? 'rule-oira-meetings' : undefined,
        plainNote:
          notCovered && meetingSpan
            ? `We hold no meeting records outside ${meetingSpan.label}.`
            : 'Meetings that outside groups held with White House reviewers.',
        stafferNote: 'oira_meetings by rin (full table read).',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'oira_reviews', plainRole: 'White House reviews of draft rules', filterHint: `rin = '${rin}'` },
      { tableName: 'oira_meetings', plainRole: 'Outside groups that met White House reviewers', filterHint: `rin = '${rin}'` },
      { tableName: 'unified_agenda', plainRole: 'Agencies’ descriptions of planned rules', filterHint: `rin = '${rin}'` },
      { tableName: 'gao_reports', plainRole: 'GAO reports to Congress on major rules' },
      ...(openDocket ? OPEN_COMMENT_SOURCES : []),
    ],
  };
}

/** The agenda lists each rule once per edition, so a rule has at most a few dozen rows of 240,000. */
async function readRuleAgenda(rin: string): Promise<RuleBackground['agenda']> {
  try {
    const manifest = await getLiveManifest();
    return await readRowsByRowGroupKey<RawDossierRow>(
      manifest, 'unified_agenda', 'rin', [rin], RULE_AGENDA_COLUMNS, { twoPhaseKeyScan: true }
    );
  } catch (err) {
    logDegradedRead('federalRuleDossier', 'unified_agenda', err);
    return { rows: [], coverage: { state: 'failed', reason: 'The rule agenda could not be read right now.' } };
  }
}

export async function buildFederalRuleDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [reviewsSlice, meetingsSlice, agenda, gaoReports, openDockets] = await Promise.all([
    readWholeDossierTable('oira_reviews', [
      'rin',
      'agency_name',
      'title',
      'stage',
      'received_date',
      'concluded_date',
      'review_status',
      'review_days',
      'economically_significant',
    ]),
    readWholeDossierTable('oira_meetings', [
      'rin',
      'meeting_date',
      'meeting_status',
      'requestor_name',
      'requestor_organization',
      'url',
    ]),
    readRuleAgenda(key.trim().toUpperCase()),
    readCompleteDossierTable('gao_reports', MAJOR_RULE_REPORT_COLUMNS),
    getLiveManifest().then((manifest) => loadOpenDockets(manifest)).catch(warnEmpty('federalRuleDossier', 'comment_periods')),
  ]);
  requireReadableSource(reviewsSlice, 'White House rule reviews');

  return transformFederalRuleDossier(
    spec,
    key,
    rollupMode,
    reviewsSlice.rows,
    meetingsSlice.rows,
    reviewsSlice.coverage,
    meetingsSlice.coverage,
    { agenda, gaoReports },
    openDocketOfRule(openDockets, key.trim())
  );
}
