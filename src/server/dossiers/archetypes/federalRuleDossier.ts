import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
  isPlaceholderEntityKey,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import {
  formatCoverageStatDisplay,
} from '../../../utils/coverageDisplay.ts';
import {
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

export function transformFederalRuleDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  reviewRows: RawDossierRow[],
  meetingRows: RawDossierRow[],
  reviewsCoverage?: CoverageState,
  meetingsCoverage?: CoverageState
): LiveArchetypeDossier | null {
  const trimmed = key.trim();
  if (isPlaceholderEntityKey(trimmed)) return null;
  const lower = trimmed.toLowerCase();

  const matchedReviews = reviewRows
    .filter(
      (r) =>
        (!isPlaceholderEntityKey(r.rin) && s(r.rin).toLowerCase() === lower) ||
        (lower.length >= 6 && s(r.title).toLowerCase().includes(lower))
    )
    .sort((a, b) => s(b.received_date).localeCompare(s(a.received_date)));

  if (!matchedReviews.length) return null;

  const latest = matchedReviews[0];
  const latestRin = s(latest.rin);
  const rin = !isPlaceholderEntityKey(latestRin) ? latestRin : trimmed.toUpperCase();
  const matchedMeetings = isPlaceholderEntityKey(rin)
    ? []
    : meetingRows
        .filter((m) => s(m.rin).toLowerCase() === rin.toLowerCase())
        .sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)));

  const effReviewsCoverage: CoverageState =
    reviewsCoverage?.state === 'partial_sample' || reviewsCoverage?.state === 'failed' || reviewsCoverage?.state === 'not_loaded'
      ? reviewsCoverage
      : { state: 'complete', count: matchedReviews.length };
  const effMeetingsCoverage: CoverageState =
    meetingsCoverage?.state === 'partial_sample' || meetingsCoverage?.state === 'failed' || meetingsCoverage?.state === 'not_loaded'
      ? meetingsCoverage
      : matchedMeetings.length > 0
        ? { state: 'complete', count: matchedMeetings.length }
        : { state: 'confirmed_empty' };

  const meetingYears = meetingRows
    .map((m) => s(m.meeting_date).slice(0, 4))
    .filter((y) => /^\d{4}$/.test(y))
    .sort();
  const meetingSpan =
    meetingYears.length > 0
      ? meetingYears[0] === meetingYears[meetingYears.length - 1]
        ? meetingYears[0]
        : `${meetingYears[0]}–${meetingYears[meetingYears.length - 1]}`
      : '';
  const reviewYears = matchedReviews
    .map((r) => s(r.received_date).slice(0, 4))
    .filter((y) => /^\d{4}$/.test(y))
    .sort();
  const hasOutsideMeetingSpan =
    matchedMeetings.length === 0 &&
    Boolean(meetingSpan) &&
    reviewYears.length > 0 &&
    (reviewYears[reviewYears.length - 1] < meetingYears[0] ||
      reviewYears[0] > meetingYears[meetingYears.length - 1]);

  const reviewsFmt = formatCoverageStatDisplay(effReviewsCoverage);
  const meetingsFmt = formatCoverageStatDisplay(effMeetingsCoverage);

  const title = s(latest.title) || `Federal rulemaking RIN ${rin}`;
  const agencyName = s(latest.agency_name) || 'Federal agency';
  const reginfoUrl = `https://www.reginfo.gov/public/do/eAgendaViewRule?pubId=202410&RIN=${encodeURIComponent(rin)}`;
  const frSearchUrl = `https://www.federalregister.gov/documents/search?conditions%5Bterm%5D=${encodeURIComponent(rin)}`;

  const tables: DataTableSection[] = [
    {
      id: 'rule-oira-reviews',
      title: 'OIRA regulatory review history',
      subtitle: 'White House Office of Information and Regulatory Affairs (EO 12866) reviews for this RIN.',
      sourceTable: 'oira_reviews',
      coverage: effReviewsCoverage,
      columns: [
        { key: 'stage', label: 'Rulemaking stage' },
        { key: 'received', label: 'Received', mono: true },
        { key: 'days', label: 'Review days', align: 'right', mono: true },
        { key: 'significant', label: 'Major rule' },
        { key: 'status', label: 'Status' },
      ],
      rows: matchedReviews.map((r, idx) => ({
        id: `rev-${idx}`,
        cells: {
          stage: s(r.stage) || '—',
          received: formatCleanDateToken(s(r.received_date)) || '—',
          days: n(r.review_days) > 0 ? `${Math.round(n(r.review_days))}d` : '—',
          significant:
            s(r.economically_significant).toLowerCase() === 'yes' || r.economically_significant === true
              ? 'Economically significant'
              : 'Standard',
          status: s(r.review_status) || 'Reviewed',
        },
      })),
    },
  ];

  if (matchedMeetings.length > 0) {
    tables.push({
      id: 'rule-oira-meetings',
      title: 'Outside stakeholder meetings at OIRA',
      subtitle: 'External organizations and representatives who met with White House regulatory reviewers on this rule.',
      sourceTable: 'oira_meetings',
      coverage: effMeetingsCoverage,
      columns: [
        { key: 'date', label: 'Meeting date', mono: true },
        { key: 'org', label: 'Requesting organization' },
        { key: 'requestor', label: 'Representative' },
      ],
      rows: matchedMeetings.map((m, idx) => ({
        id: `mtg-${idx}`,
        cells: {
          date: formatCleanDateToken(s(m.meeting_date)) || '—',
          org: normalizeDisplayName(s(m.requestor_organization)) || '—',
          requestor: normalizeDisplayName(s(m.requestor_name)) || '—',
        },
      })),
    });
  }

  return {
    key: rin,
    archetype: 'federal-rule',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title,
    subtitle: `${agencyName} · RIN ${rin} · ${s(latest.stage) || 'Rulemaking'}`,
    catalogSources: ['spicygov'],
    servingTable: 'oira_reviews',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `Federal rulemaking docket RIN ${rin} issued by ${agencyName}. Tracked across ${matchedReviews.length} White House OIRA ${matchedReviews.length === 1 ? 'review' : 'reviews'}${
      matchedMeetings.length > 0
        ? ` and ${matchedMeetings.length} disclosed stakeholder ${matchedMeetings.length === 1 ? 'meeting' : 'meetings'}.`
        : hasOutsideMeetingSpan
          ? `. Stakeholder meeting logs in this catalog cover ${meetingSpan} only.`
          : ' with no stakeholder meetings logged in the covered window.'
    }`,
    whyItMatters:
      'Significant federal regulations undergo White House OIRA review under Executive Order 12866 before taking effect, and outside stakeholder meetings are logged publicly.',
    externalLinks: [
      { label: 'View on Reginfo.gov', url: reginfoUrl },
      { label: 'Search FederalRegister.gov', url: frSearchUrl },
    ],
    identifiersHeading: 'Rulemaking docket',
    identifiers: [
      { label: 'Rule RIN', value: rin, system: 'federal_register', href: reginfoUrl },
      { label: 'Agency', value: agencyName, system: 'plain' },
      { label: 'Latest stage', value: s(latest.stage) || '—', system: 'plain' },
    ],
    stats: [
      {
        label: 'OIRA reviews',
        value: reviewsFmt.displayValue,
        scopeNote: reviewsFmt.scopeNote,
        coverage: effReviewsCoverage,
        targetSectionId: 'rule-oira-reviews',
        plainNote: 'EO 12866 review cycles recorded for this RIN.',
        stafferNote: 'oira_reviews by rin (full table read).',
      },
      {
        label: 'Stakeholder meetings',
        value: hasOutsideMeetingSpan ? 'Not reported' : meetingsFmt.displayValue,
        scopeNote: meetingSpan
          ? `Meeting log covers ${meetingSpan}${meetingsFmt.scopeNote ? ` · ${meetingsFmt.scopeNote}` : ''}`
          : meetingsFmt.scopeNote,
        coverage: effMeetingsCoverage,
        targetSectionId: matchedMeetings.length > 0 ? 'rule-oira-meetings' : undefined,
        plainNote: hasOutsideMeetingSpan
          ? `No meeting data is loaded outside ${meetingSpan}.`
          : 'Outside meetings logged with OIRA reviewers.',
        stafferNote: 'oira_meetings by rin (full table read).',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'oira_reviews', plainRole: 'White House OIRA regulatory review history', filterHint: `rin = '${rin}'` },
      { tableName: 'oira_meetings', plainRole: 'EO 12866 outside stakeholder meetings at OIRA', filterHint: `rin = '${rin}'` },
    ],
  };
}

export async function buildFederalRuleDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [reviewsSlice, meetingsSlice] = await Promise.all([
    readCachedDossierSlice(
      'oira_reviews',
      [
        'rin',
        'agency_name',
        'agency_code',
        'title',
        'stage',
        'received_date',
        'review_status',
        'review_days',
        'economically_significant',
      ],
      100000,
      false
    ),
    readCachedDossierSlice(
      'oira_meetings',
      ['rin', 'meeting_date', 'requestor_name', 'requestor_organization', 'title'],
      10000
    ),
  ]);

  return transformFederalRuleDossier(
    spec,
    key,
    rollupMode,
    reviewsSlice.rows,
    meetingsSlice.rows,
    reviewsSlice.coverage,
    meetingsSlice.coverage
  );
}
