/**
 * Legal-posture banners, inline docket comment digests, RIN-matched LDA lobbying,
 * and the shareable Rule-to-State Action Card (ss-g3dv, ss-cuo4, ss-u9tb).
 */
import type { CoverageState } from '../../../types/coverage.ts';
import type {
  RuleActionCard,
  RuleActionCardCommenter,
  RulePostureBanner,
} from '../../../types/entities.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import {
  asOptionalNumber,
  asString as s,
  formatIsoDate,
  formatUtcShortDate,
  sanitizeExternalUrl,
  truncateText,
} from '../../../utils/civicPrimitives.ts';
import { isOrganizationParty } from '../../../utils/organizationNames.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { docketUrl, type OpenDocket } from '../../openCommentPeriods.ts';
import { dossierIsoDay, linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { NOT_REPORTED } from '../../reportedText.ts';
import {
  classifyRuleAction,
  extractPhasedComplianceDates,
  resolveCommentCloseDate,
  type LaterCfrAction,
  type RuleDocument,
  type RuleHistoryItem,
} from './ruleDocuments.ts';

const MAX_RULE_COMMENTERS = 40;
const MAX_LOBBYING_ROWS = 50;
const STATE_NAMES: Readonly<Record<string, string>> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA',
  hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
  kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD',
  massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
  montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ',
  'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH',
  oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
  'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY',
  'district of columbia': 'DC',
};

/** Reuses the existing published `comments_index` lookup (`docket.ts`). */
export const RULE_COMMENT_COUNTS_READ: LookupTable = {
  table: 'comments_index',
  keyColumn: 'docket_id',
  columns: ['docket_id', 'year', 'month', 'row_count'],
  onlyFromLookup: true,
};

/** Reuses the existing published org-only `comments` lookup (`docket.ts`) — zero personal names/emails. */
export const RULE_COMMENTERS_READ: LookupTable = {
  table: 'comments',
  keyColumn: 'docket_id',
  columns: ['comment_id', 'docket_id', 'organization', 'posted_date'],
  mostRowsPerKey: MAX_RULE_COMMENTERS,
  onlyFromLookup: true,
};

/** Extracts RINs and agency file codes mentioned in Senate LDA lobbying activity descriptions. */
export function extractLobbyingRuleKeys(description: unknown): string[] {
  const text = s(description).toUpperCase();
  if (!text) return [];
  const keys = new Set<string>();
  for (const m of text.matchAll(/\b(\d{4}-[A-Z]{2}\d{2})\b/g)) keys.add(m[1]);
  for (const m of text.matchAll(/\b([A-Z]{2,5}-\d{3,5}-[A-Z0-9]{1,4})\b/g)) keys.add(m[1]);
  return [...keys];
}

/** Optional pre-built lookup of Senate LDA activity descriptions indexed by RIN / agency file code. */
export const RULE_LOBBYING_READ: LookupTable = {
  table: 'lobbying_activities',
  keyColumn: 'rin',
  columns: ['filing_uuid', 'general_issue_code', 'general_issue_code_display', 'description', 'filing_year'],
  keysOf: (row) => extractLobbyingRuleKeys(row.description),
  shape: {
    columns: ['filingUuid', 'year', 'issue', 'description', 'registrant', 'client', 'income', 'expenses', 'posted', 'url'],
    of: (row) => ({
      filingUuid: s(row.filing_uuid),
      year: s(row.filing_year),
      issue: s(row.general_issue_code_display) || s(row.general_issue_code),
      description: truncateText(s(row.description), 260),
      registrant: s(row.registrant_name),
      client: s(row.client_name),
      income: asOptionalNumber(row.income),
      expenses: asOptionalNumber(row.expenses),
      posted: formatIsoDate(row.dt_posted),
      url: s(row.filing_url),
    }),
  },
  onlyFromLookup: true,
  optional: true,
};

/** Optional posture/CRA records matching `ss-2hld`'s locked schema contract. */
export interface RulePostureRecord {
  fr_document_number: string;
  current_posture: string;
  posture_reason?: string;
  superseded_by_fr_doc?: string;
  cra_resolution_ids_json?: string;
  litigation_disposition?: string | null;
  as_of_date?: string;
}

export interface CraDisapprovalRecord {
  resolution_bill_id: string;
  law_number?: string;
  resolution_status?: string;
  target_fr_document_number?: string;
  target_rin?: string;
}

/** Returns true when an OIRA row is an unpublished draft whose stage has no matching published FR rule. */
export function isUnpublishedOiraDraft(
  matchedReviews: readonly RawDossierRow[],
  document: RuleDocument | undefined,
  history: readonly RuleHistoryItem[]
): { draftStage: string; receivedDate: string } | null {
  const latest = matchedReviews[0];
  if (!latest) return null;
  if (!/under review/i.test(s(latest.review_status))) return null;
  const stage = s(latest.stage).trim();
  if (!stage) return null;
  const receivedDate = dossierIsoDay(latest.received_date);
  const allDocs = [...(document ? [document] : []), ...history];
  if (/final/i.test(stage)) {
    const hasPublishedFinal = allDocs.some(
      (doc) => doc.kind === 'final' && (!receivedDate || doc.date >= receivedDate)
    );
    if (!hasPublishedFinal) return { draftStage: stage, receivedDate };
  }
  if (/proposed|nprm/i.test(stage)) {
    const hasPublishedProposal = allDocs.some(
      (doc) => doc.kind === 'proposed' && (!receivedDate || doc.date >= receivedDate)
    );
    if (!hasPublishedProposal) return { draftStage: stage, receivedDate };
  }
  return null;
}

/** Computes a truthful stage label that never presents an Under Review OIRA draft as a published Final Rule. */
export function deriveHonestRuleStage(
  document: RuleDocument | undefined,
  history: readonly RuleHistoryItem[],
  matchedReviews: readonly RawDossierRow[],
  isSharedNumber: boolean
): string {
  if (isSharedNumber) return '';
  const draft = isUnpublishedOiraDraft(matchedReviews, document, history);
  const hasPriorProposal =
    document?.kind === 'proposed' || history.some((item) => item.kind === 'proposed');
  if (draft) {
    if (hasPriorProposal && /final/i.test(draft.draftStage)) {
      return `Proposed Rule (Draft ${draft.draftStage} under White House OIRA review — unpublished)`;
    }
    return `Draft ${draft.draftStage} under White House OIRA review — unpublished`;
  }
  if (document) return '';
  return s(matchedReviews[0]?.stage);
}

/** Detects explicit U.S. state names in an organization name (used only for Rule-to-State filtering). */
export function inferOrganizationState(orgName: string): string | undefined {
  const lower = orgName.toLowerCase();
  for (const [name, abbr] of Object.entries(STATE_NAMES)) {
    const pattern = new RegExp(`\\b${name}\\b`, 'i');
    if (pattern.test(lower)) return abbr;
  }
  return undefined;
}

/** Keeps strictly deduplicated organizational commenters with Comment IDs — zero personal names/emails/phones. */
export function normalizeRuleCommenters(rows: readonly RawDossierRow[]): RuleActionCardCommenter[] {
  const seen = new Set<string>();
  const out: RuleActionCardCommenter[] = [];
  for (const row of rows) {
    const organization = s(row.organization).replace(/\s+/g, ' ').trim();
    const commentId = s(row.comment_id).trim();
    if (!organization || !commentId || organization.length > 150) continue;
    if (!isOrganizationParty(organization)) continue;
    if (/@|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/.test(organization)) continue;
    const dedupeKey = organization.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const state = inferOrganizationState(organization);
    out.push({
      organization,
      commentId,
      postedDate: formatIsoDate(row.posted_date),
      url: `https://www.regulations.gov/comment/${encodeURIComponent(commentId)}`,
      ...(state ? { state } : {}),
    });
    if (out.length >= MAX_RULE_COMMENTERS) break;
  }
  return out;
}

const GUARDRAIL =
  'Historical Federal Register publication — check eCFR and court dockets for subsequent vacaturs, stays, or repeals.';
const DRAFT_GUARDRAIL =
  'Not yet published in the Federal Register — check Regulations.gov and OIRA for publication status.';

function agencyCourtsLink(agencyName: string): { label: string; destination: ReturnType<typeof linkTo> } | null {
  if (!agencyName) return null;
  return {
    label: `View ${agencyName} court challenges`,
    destination: {
      kind: 'dashboard',
      insightId: 'agency-court-challenges',
      explorer: { query: agencyName },
      label: `View court challenges involving ${agencyName}`,
    },
  };
}

function postureBadgeFromRecord(posture: RulePostureRecord): { tone: 'err' | 'warn' | 'info'; label: string } | null {
  switch (posture.current_posture) {
    case 'cra_disapproved':
      return { tone: 'err', label: 'CRA disapproved (5 U.S.C. § 801)' };
    case 'superseded_rescinded':
      return { tone: 'err', label: 'Superseded / rescinded' };
    case 'withdrawn':
      return { tone: 'err', label: 'Withdrawn' };
    case 'draft_under_oira_review':
      return { tone: 'warn', label: 'Unpublished draft under OIRA review' };
    case 'corrected':
      return { tone: 'warn', label: 'Corrected' };
    default:
      return null;
  }
}

/** Builds the mandatory top-of-page legal-posture banner present on every Federal Rule page. */
export function buildRuleLegalPostureBanner(params: {
  document?: RuleDocument;
  history: readonly RuleHistoryItem[];
  laterCfrActions: readonly LaterCfrAction[];
  matchedReviews: readonly RawDossierRow[];
  agencyName: string;
  posture?: RulePostureRecord;
  craLinks?: readonly CraDisapprovalRecord[];
}): RulePostureBanner {
  const { document, history, laterCfrActions, matchedReviews, agencyName, posture, craLinks = [] } = params;
  const links: NonNullable<RulePostureBanner['links']> = [];
  if (document?.cfr[0]) {
    const [title, part] = document.cfr[0].split(' CFR Part ');
    if (title && part) {
      links.push({
        label: `Check ${document.cfr[0]} on eCFR.gov`,
        href: `https://www.ecfr.gov/current/title-${encodeURIComponent(title)}/part-${encodeURIComponent(part)}`,
      });
    }
  }
  const courts = agencyCourtsLink(agencyName);
  if (courts) links.push({ label: courts.label, destination: courts.destination });

  if (craLinks.length > 0 || posture?.current_posture === 'cra_disapproved') {
    const ids = craLinks.map((c) => c.law_number || c.resolution_bill_id).filter(Boolean).join(', ');
    return {
      tone: 'err',
      badgeLabel: 'CRA disapproved (5 U.S.C. § 801)',
      heading: 'Disapproved under the Congressional Review Act',
      message: `${ids ? `Congress disapproved this rule (${ids}). ` : ''}${posture?.posture_reason ? `${posture.posture_reason} ` : ''}${GUARDRAIL}`,
      links,
    };
  }

  const recordBadge = posture && postureBadgeFromRecord(posture);
  if (recordBadge && recordBadge.tone === 'err') {
    return {
      tone: 'err',
      badgeLabel: recordBadge.label,
      heading: `Rule posture: ${recordBadge.label}`,
      message: `${posture.posture_reason || 'Subsequent rulemaking replaced, rescinded, or withdrew this document.'} ${posture.superseded_by_fr_doc ? `See document ${posture.superseded_by_fr_doc}. ` : ''}${GUARDRAIL}`,
      links: [
        ...(posture.superseded_by_fr_doc
          ? [{ label: `Open ${posture.superseded_by_fr_doc}`, destination: linkTo('federal-rule', posture.superseded_by_fr_doc) }]
          : []),
        ...links,
      ],
    };
  }

  const draft = isUnpublishedOiraDraft(matchedReviews, document, history);
  if (draft) {
    return {
      tone: 'warn',
      badgeLabel: 'Unpublished draft',
      heading: `Draft ${draft.draftStage} under White House OIRA review — not yet published or in effect`,
      message: `OIRA received an unpublished draft ${draft.receivedDate ? `on ${formatUtcShortDate(draft.receivedDate)}` : 'recently'}. An unpublished draft cannot be cited as binding law. ${DRAFT_GUARDRAIL}`,
      links,
    };
  }

  const disrupting = laterCfrActions.filter((item) =>
    item.actionKind && ['repeal', 'rescission', 'withdrawal', 'stay', 'delay', 'extension', 'ifr'].includes(item.actionKind)
  );
  const severe = disrupting.filter((item) =>
    item.actionKind && ['repeal', 'rescission', 'withdrawal', 'stay'].includes(item.actionKind)
  );
  if (disrupting.length > 0) {
    const highlighted = (severe.length > 0 ? severe : disrupting).slice(0, 3);
    const names = highlighted.map((item) => `${item.number} (${item.kindLabel}, ${formatUtcShortDate(item.date)})`).join('; ');
    return {
      tone: severe.length > 0 ? 'err' : 'warn',
      badgeLabel: severe.length > 0 ? 'Later repeal or change' : 'Subsequent action',
      heading:
        severe.length > 0
          ? 'Warning: later rulemaking repeals, rescinds, stays, or withdraws this rule or part'
          : 'Subsequent rulemaking affects this rule or CFR part',
      message: `Later actions recorded: ${names}. ${GUARDRAIL}`,
      links: [
        ...highlighted.map((item) => ({
          label: `Open ${item.number}`,
          destination: linkTo('federal-rule', item.number),
        })),
        ...links,
      ],
    };
  }

  const selfDisruption = history.find((item) => item.number !== document?.number && classifyRuleAction(item) === 'repeal');
  if (selfDisruption) {
    return {
      tone: 'err',
      badgeLabel: 'Repeal action',
      heading: 'A related Federal Register document reports a repeal action',
      message: `See ${selfDisruption.number} (${formatUtcShortDate(selfDisruption.date)}). ${GUARDRAIL}`,
      links: [{ label: `Open ${selfDisruption.number}`, destination: linkTo('federal-rule', selfDisruption.number) }, ...links],
    };
  }

  return {
    tone: 'info',
    badgeLabel: 'Check current status',
    heading: 'Legal status notice',
    message: GUARDRAIL,
    links,
  };
}

/** Builds inline comment counts & deduplicated organizational commenters table (never punting to AI). */
export function buildRuleCommentersTable(
  totalComments: number | undefined,
  commenters: readonly RuleActionCardCommenter[],
  docketId?: string
): DataTableSection[] {
  if (!totalComments && commenters.length === 0) return [];
  const countText = totalComments ? totalComments.toLocaleString('en-US') : `${commenters.length}`;
  return [
    {
      id: 'rule-commenters',
      title: 'Public comments and top organizational commenters',
      subtitle: `${countText} public ${totalComments === 1 ? 'comment' : 'comments'} recorded${docketId ? ` on docket ${docketId}` : ''}. Personal names and contact details are excluded.`,
      sourceTable: 'comments',
      coverage:
        totalComments !== undefined && totalComments > commenters.length
          ? {
              state: 'partial_sample',
              loadedRows: commenters.length,
              sourceTotalRows: totalComments,
              matchedInSample: commenters.length,
              reason: `Shows up to ${MAX_RULE_COMMENTERS} deduplicated organizational commenters; personal comments are excluded.`,
            }
          : { state: 'complete', count: commenters.length },
      totalMatches: totalComments ?? commenters.length,
      scopeNote: `Shows up to ${MAX_RULE_COMMENTERS} deduplicated organizational commenters with exact Comment IDs. Form-letter campaigns may inflate total comment volume.`,
      columns: [
        { key: 'organization', label: 'Organization' },
        { key: 'commentId', label: 'Comment ID', mono: true },
        { key: 'posted', label: 'Posted', mono: true },
      ],
      rows: commenters.map((item) => ({
        id: `comment-${item.commentId}`,
        cells: {
          organization: item.organization,
          commentId: item.commentId,
          posted: item.postedDate || NOT_REPORTED,
        },
        cellHrefs: {
          commentId: { url: item.url, label: `Open comment ${item.commentId} on Regulations.gov`, external: true },
        },
      })),
    },
  ];
}

/** Builds RIN / file-code matched Senate LDA lobbying filings table (emits only when filings match). */
export function buildRuleLobbyingTable(
  rows: readonly RawDossierRow[],
  rin: string,
  fileCode: string,
  coverage?: CoverageState
): DataTableSection[] {
  const matched = rows.slice(0, MAX_LOBBYING_ROWS);
  if (matched.length === 0) return [];
  return [
    {
      id: 'rule-lobbying',
      title: 'Lobbying filings mentioning this rule',
      subtitle: `Senate Lobbying Disclosure Act (LDA) reports whose activity descriptions explicitly cite ${[rin, fileCode].filter(Boolean).join(' or ')}.`,
      sourceTable: 'lobbying_activities',
      coverage: coverage ?? { state: 'complete', count: matched.length },
      totalMatches: matched.length,
      scopeNote: 'Matched by exact RIN or file code in LDA issue text. Amounts reflect whole quarterly filing totals (Method A vs. B/C), not spending solely on this rule.',
      columns: [
        { key: 'year', label: 'Year', mono: true },
        { key: 'client', label: 'Client' },
        { key: 'registrant', label: 'Lobbying firm' },
        { key: 'amount', label: 'Filing amount', align: 'right', mono: true },
        { key: 'issue', label: 'Reported activity' },
      ],
      rows: matched.map((row, idx) => {
        const income = asOptionalNumber(row.income);
        const expenses = asOptionalNumber(row.expenses);
        const amount = income !== null ? formatUsdCompact(income) : expenses !== null ? formatUsdCompact(expenses) : NOT_REPORTED;
        const url = sanitizeExternalUrl(s(row.url));
        return {
          id: `lda-${s(row.filingUuid) || idx}`,
          cells: {
            year: s(row.year) || NOT_REPORTED,
            client: s(row.client) || NOT_REPORTED,
            registrant: s(row.registrant) || NOT_REPORTED,
            amount,
            issue: s(row.description) || s(row.issue) || NOT_REPORTED,
          },
          ...(url ? { cellHrefs: { client: { url, label: 'Open LDA filing on lda.senate.gov', external: true } } } : {}),
        };
      }),
    },
  ];
}

/** Builds the compact shareable Rule-to-State Action Card (ss-u9tb). */
export function buildRuleActionCardData(params: {
  rin: string;
  document?: RuleDocument;
  history: readonly RuleHistoryItem[];
  matchedReviews: readonly RawDossierRow[];
  agencyName: string;
  openDocket?: OpenDocket;
  today: string;
  banner: RulePostureBanner;
  docketId?: string;
  totalComments?: number;
  commenters: readonly RuleActionCardCommenter[];
  gaoRows: readonly RawDossierRow[];
}): RuleActionCard {
  const { rin, document, history, matchedReviews, agencyName, openDocket, today, banner, docketId, totalComments, commenters, gaoRows } = params;
  const closeDate = document ? resolveCommentCloseDate(document, history, openDocket) : (openDocket?.closes ?? '');
  const draft = isUnpublishedOiraDraft(matchedReviews, document, history);
  const postureTone: RuleActionCard['postureTone'] =
    banner.tone === 'err' ? 'err' : banner.tone === 'warn' || draft ? 'warn' : 'info';
  const postureLabel =
    banner.badgeLabel ||
    (draft ? 'Unpublished draft under OIRA review' : document?.kind === 'proposed' ? 'Proposed rule' : 'Published rule');
  const firstCfr = document?.cfr[0];
  const ecfrUrl = firstCfr
    ? (() => {
        const [title, part] = firstCfr.split(' CFR Part ');
        return title && part
          ? `https://www.ecfr.gov/current/title-${encodeURIComponent(title)}/part-${encodeURIComponent(part)}`
          : undefined;
      })()
    : undefined;
  const gaoDates = gaoRows
    .filter((r) => Array.isArray(r.major_rule_rins) && r.major_rule_rins.some((x) => s(x).toUpperCase() === rin))
    .map((r) => dossierIsoDay(r.published_date))
    .filter(Boolean)
    .sort();
  const craCue = gaoDates.length > 0
    ? `GAO major-rule report published ${formatUtcShortDate(gaoDates[gaoDates.length - 1])} — CRA 60-session-day window applies (verify chamber receipt dates; no session-day estimate calculated).`
    : undefined;
  const stateOptions = [...new Set(commenters.map((c) => c.state).filter((x): x is string => Boolean(x)))].sort();
  return {
    ...(rin ? { rin } : {}),
    ...(document?.number ? { documentNumber: document.number } : {}),
    ...(document?.frCitation ? { frCitation: document.frCitation } : {}),
    ...(docketId ? { docketId } : {}),
    ...(agencyName ? { agencyName } : {}),
    postureLabel,
    postureTone,
    ...(document?.effective ? { effectiveDate: document.effective } : {}),
    ...(closeDate ? { commentCloseDate: closeDate, commentPeriodOpen: closeDate >= today } : {}),
    phasedComplianceDates: document ? extractPhasedComplianceDates(document.abstract, document.effective) : [],
    ...(ecfrUrl ? { ecfrUrl } : {}),
    ...(document?.url ? { frUrl: document.url } : {}),
    ...(docketId ? { regulationsUrl: docketUrl(docketId) } : {}),
    ...(craCue ? { craCue } : {}),
    ...(totalComments !== undefined ? { totalComments } : {}),
    commenters: [...commenters],
    stateOptions,
    caveat: 'Organizations and exact Comment IDs only — no personal commenter names or contact info. Verify binding text in eCFR and court dockets.',
  };
}
