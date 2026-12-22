import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  isPlaceholderEntityKey,
  truncateText,
} from '../../../utils/civicPrimitives.ts';
import { extractCfrNotation } from '../../../utils/federalAgencyProfile.ts';
import {
  composeFccFilingUrl,
  composeFccProceedingUrl,
  composeOfficialSourceLink,
} from '../../../utils/officialUrlComposer.ts';
import type {
  AgencyActivitySlices,
  AgencyFccFilingRow,
  AgencyGaoRecRow,
  AgencyOiraReviewRow,
  ExecutiveOrderArchiveRow,
  RefspecAtlasConceptRow,
} from '../../graph/graphTypes.ts';
import type { AgencyBudgetAccountItem } from './federalAgencyMatching.ts';

const MAX_RULES_SHOWN = 100;
const MAX_GAO_SHOWN = 150;
const MAX_LEGAL_SHOWN = 120;
const MAX_ACCOUNTS_SHOWN = 100;
const MAX_ORDERS_SHOWN = 100;

/** Says how many rows are listed: "Showing the 100 most recent of 3,865 rules." */
function describeShown(
  total: number,
  limit: number,
  noun: [singular: string, plural: string],
  order: 'first' | 'most recent' = 'first'
): string {
  const listed = order === 'first' ? `first ${limit}` : `${limit} most recent`;
  return total > limit
    ? `Showing the ${listed} of ${total.toLocaleString('en-US')} ${noun[1]}.`
    : `${total.toLocaleString('en-US')} ${total === 1 ? noun[0] : noun[1]}.`;
}

/** A link to the dashboard table that lists every record of the agency, with their number. */
function linkToAllRows(
  insightId: string,
  explorer: { tab?: string; filter: string },
  count: number,
  noun: string
): NonNullable<LiveArchetypeDossier['tables'][number]['allRows']> {
  return {
    destination: { kind: 'dashboard', insightId, explorer },
    text: `See all ${count.toLocaleString('en-US')} ${noun}`,
  };
}

export function buildAgencyOiraTable(
  uniqueOira: AgencyOiraReviewRow[],
  oiraExactCount: number | null,
  activitySlices: AgencyActivitySlices,
  recordsFilter?: string
): LiveArchetypeDossier['tables'][number] {
  const { oiraSampleSize, oiraTableTotalRows } = activitySlices;
  const isSampled = oiraSampleSize < oiraTableTotalRows;
  const shown = describeShown(uniqueOira.length, MAX_RULES_SHOWN, ['rule', 'rules'], 'most recent');
  const scope = isSampled
    ? ` Only ${oiraSampleSize.toLocaleString('en-US')} of ${oiraTableTotalRows.toLocaleString('en-US')} reviews were checked, so there may be more.`
    : oiraExactCount != null && oiraExactCount > uniqueOira.length
      ? ` They went through ${oiraExactCount.toLocaleString('en-US')} reviews, because a rule can be reviewed more than once.`
      : '';
  return {
    id: 'agency-oira-rules',
    title: 'White House rule reviews',
    subtitle:
      'Draft rules reviewed by the Office of Information and Regulatory Affairs (OIRA). Open a title for the rule’s history, or a RIN for its Federal Register documents.',
    sourceTable: 'oira_reviews',
    totalMatches: uniqueOira.length,
    sampleSize: oiraSampleSize,
    sourceTotalRows: oiraTableTotalRows,
    isSampled,
    scopeNote: `${shown}${scope}`,
    // The dashboard lists reviews, not rules, so the link gives the number of reviews.
    ...(recordsFilter && oiraExactCount != null && uniqueOira.length > MAX_RULES_SHOWN
      ? { allRows: linkToAllRows('federal-rulemaking', { tab: 'reviews', filter: recordsFilter }, oiraExactCount, 'reviews') }
      : {}),
    columns: [
      { key: 'rin', label: 'RIN', mono: true },
      { key: 'title', label: 'Rule title' },
      { key: 'stage', label: 'Stage' },
      { key: 'status', label: 'Status' },
      { key: 'date', label: 'Received', mono: true },
    ],
    rows: uniqueOira.slice(0, MAX_RULES_SHOWN).map((r, i) => {
      const validRin = isPlaceholderEntityKey(r.rin) ? '' : r.rin;
      const rinLink = validRin ? composeOfficialSourceLink(validRin, 'rin') : null;
      return {
        id: `oira-${validRin || i}-${i}`,
        cells: {
          rin: validRin || '—',
          title: r.title,
          stage: r.econSignificant ? `${r.stage} (economically significant)` : r.stage,
          status: r.status,
          date: r.receivedDate || '—',
        },
        cellHrefs: rinLink
          ? { rin: { url: rinLink.url, label: rinLink.label, external: true } }
          : undefined,
        cellDestinations: validRin
          ? {
              title: {
                kind: 'archetype' as const,
                archetype: 'federal-rule' as const,
                key: validRin,
                label: `Open rule: ${r.title}`,
              },
            }
          : undefined,
      };
    }),
  };
}

export function buildAgencyGaoTable(
  matchedGao: AgencyGaoRecRow[],
  activitySlices: AgencyActivitySlices,
  recordsFilter?: string
): LiveArchetypeDossier['tables'][number] {
  const distinctReports = new Set(
    matchedGao.map((r) => (r.reportId || r.pubNum || r.title).toLowerCase()).filter(Boolean)
  ).size;
  const openGaoCount = matchedGao.filter((r) => r.listedOpen).length;
  const gaoShown =
    matchedGao.length > MAX_GAO_SHOWN ? `Showing the ${MAX_GAO_SHOWN} most recent. ` : '';
  const gaoScopeNote = activitySlices.gaoIsExact
    ? `${gaoShown}${matchedGao.length.toLocaleString('en-US')} individual GAO recommendations across ${distinctReports.toLocaleString('en-US')} ${distinctReports === 1 ? 'report' : 'reports'} (${openGaoCount.toLocaleString('en-US')} listed open; all ${activitySlices.gaoTableTotalRows.toLocaleString('en-US')} indexed GAO recommendations checked).`
    : `${matchedGao.length.toLocaleString('en-US')} matching recommendations in a ${activitySlices.gaoSampleSize.toLocaleString('en-US')}-row sample of ${activitySlices.gaoTableTotalRows.toLocaleString('en-US')} GAO rows.`;
  return {
    id: 'agency-gao-recommendations',
    title: 'GAO audit recommendations',
    subtitle:
      'Individual oversight recommendations joined to published GAO reports. Select a report number or short report title to read the full report on GAO.gov.',
    sourceTable: 'gao_recommendations',
    totalMatches: matchedGao.length,
    sampleSize: activitySlices.gaoSampleSize,
    sourceTotalRows: activitySlices.gaoTableTotalRows,
    isSampled: !activitySlices.gaoIsExact,
    scopeNote: gaoScopeNote,
    ...(recordsFilter && activitySlices.gaoIsExact && matchedGao.length > MAX_GAO_SHOWN
      ? { allRows: linkToAllRows('gao-recommendations', { filter: recordsFilter }, matchedGao.length, 'recommendations') }
      : {}),
    columns: [
      { key: 'gaoReport', label: 'GAO report', mono: true },
      { key: 'title', label: 'Report and recommendation' },
      { key: 'status', label: 'Status' },
      { key: 'date', label: 'Published', mono: true },
    ],
    rows: matchedGao.slice(0, MAX_GAO_SHOWN).map((r, i) => {
      const gaoUrl =
        r.url ||
        (r.pubNum ? composeOfficialSourceLink(r.pubNum, 'gaoReport')?.url : '') ||
        '';
      const recPrefix = r.recNumber ? `Rec. ${r.recNumber}: ` : '';
      const recText =
        r.recommendation && r.recommendation.toLowerCase() !== r.title.toLowerCase()
          ? `${recPrefix}${truncateText(r.recommendation, 180, '…')}`
          : recPrefix
            ? `Recommendation ${r.recNumber}`
            : '';
      return {
        id: `gao-${r.recId || r.pubNum || i}-${i}`,
        cells: {
          gaoReport: r.pubNum || '-',
          title: r.title,
          status: r.status,
          date: r.date || '-',
        },
        cellSubtext: recText ? { title: recText } : undefined,
        cellHrefs: gaoUrl
          ? {
              gaoReport: {
                url: gaoUrl,
                label: `Read ${r.pubNum || 'GAO report'} on GAO.gov`,
                external: true,
              },
              title: {
                url: gaoUrl,
                label: `Read ${r.pubNum || r.title} on GAO.gov`,
                external: true,
              },
            }
          : undefined,
      };
    }),
  };
}

export function buildAgencyFccTable(
  matchedFccFilings: AgencyFccFilingRow[],
  activitySlices: AgencyActivitySlices
): LiveArchetypeDossier['tables'][number] {
  const seenSubId = new Set<string>();
  const distinctFcc = matchedFccFilings.filter((r) => {
    if (!r.submissionId) return true;
    if (seenSubId.has(r.submissionId)) return false;
    seenSubId.add(r.submissionId);
    return true;
  });
  const latestFccDate = distinctFcc[0]?.date;
  const fccScopeNote =
    activitySlices.fccReleaseTotalRows > 0
      ? `Showing ${distinctFcc.length.toLocaleString('en-US')} most recent distinct submissions${latestFccDate ? ` (through ${latestFccDate})` : ''} from ${activitySlices.fccReleaseTotalRows.toLocaleString('en-US')} total ECFS filings in the current catalog release.`
      : `Showing ${distinctFcc.length.toLocaleString('en-US')} distinct recent submissions from a ${activitySlices.fccSampleSize.toLocaleString('en-US')}-row ECFS sample.`;
  return {
    id: 'agency-fcc-filings',
    title: 'Recent FCC ECFS public filings',
    subtitle:
      'Most recent distinct docket submissions ordered by receipt date from the FCC Electronic Comment Filing System (ECFS). Proceeding counts reflect the full current catalog release.',
    sourceTable: 'fcc_filings',
    totalMatches: distinctFcc.length,
    sampleSize: activitySlices.fccSampleSize,
    sourceTotalRows: activitySlices.fccReleaseTotalRows,
    isSampled: true,
    scopeNote: fccScopeNote,
    columns: [
      { key: 'docket', label: 'Proceeding', mono: true },
      { key: 'filer', label: 'Filer or organization' },
      { key: 'bureau', label: 'Bureau' },
      { key: 'type', label: 'Submission' },
      { key: 'date', label: 'Received', mono: true },
    ],
    rows: distinctFcc.slice(0, 300).map((r, i) => {
      const procUrl = r.docket ? composeFccProceedingUrl(r.docket) : null;
      const filingUrl = r.submissionId ? composeFccFilingUrl(r.submissionId) : null;
      const procTotalInRelease = r.docket
        ? activitySlices.fccProceedingCounts.get(r.docket)
        : undefined;
      const cellHrefs: Record<string, { url: string; label: string; external?: boolean }> = {};
      if (procUrl) {
        cellHrefs.docket = {
          url: procUrl,
          label: `Search FCC filings for proceeding ${r.docket}`,
          external: true,
        };
      }
      if (filingUrl) {
        cellHrefs.type = {
          url: filingUrl,
          label: `Open FCC ECFS filing ${r.submissionId}`,
          external: true,
        };
      }
      return {
        id: `fcc-row-${r.submissionId || i}-${i}`,
        cells: {
          docket: r.docket || '-',
          filer: r.filer || 'Unnamed filer',
          bureau: r.bureau,
          type: r.submissionId
            ? `${r.submissionType} (#${r.submissionId})`
            : r.submissionType,
          date: r.date || 'Undated',
        },
        cellSubtext:
          procTotalInRelease && procTotalInRelease > 0
            ? {
                docket: `${procTotalInRelease.toLocaleString('en-US')} total filings`,
              }
            : undefined,
        cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
      };
    }),
  };
}

export function buildAgencyLegalConceptsTable(
  matchedLegalConcepts: RefspecAtlasConceptRow[],
  schemeNameMap: Map<string, string>
): LiveArchetypeDossier['tables'][number] {
  const friendlyLegalScheme = (scheme: string): string => {
    if (scheme.includes('cfr-subject-index')) return 'Federal regulation (CFR)';
    if (scheme.includes('courtlistener-jurisdictions')) return 'Court jurisdiction';
    if (scheme.includes('crs-legislative-subject-terms')) return 'Congressional subject';
    if (scheme.includes('usc-popular-names')) return 'Federal statute';
    return (
      schemeNameMap.get(scheme) ||
      scheme.split(':').pop()?.replace(/-/g, ' ') ||
      'Federal legal subject'
    );
  };
  return {
    id: 'agency-cfr-concepts',
    title: 'Federal regulations and legal subjects',
    subtitle:
      'Code of Federal Regulations parts, court jurisdiction records, and congressional subject headings mapped to this agency. Select any CFR citation to read it on eCFR.gov.',
    sourceTable: 'atlas-concepts',
    totalMatches: matchedLegalConcepts.length,
    isSampled: false,
    scopeNote: describeShown(matchedLegalConcepts.length, MAX_LEGAL_SHOWN, [
      'regulation or legal subject',
      'regulations and legal subjects',
    ]),
    columns: [
      { key: 'citation', label: 'Citation or code', mono: true },
      { key: 'concept', label: 'Regulation or legal subject' },
      { key: 'scheme', label: 'Category' },
    ],
    rows: matchedLegalConcepts.slice(0, MAX_LEGAL_SHOWN).map((c, i) => {
      const notation = extractCfrNotation(c.notations_json, c.resource);
      const cfrLink =
        notation && /CFR/i.test(notation)
          ? composeOfficialSourceLink(notation, 'cfr')
          : null;
      const isCourtJuris = c.scheme.includes('courtlistener-jurisdictions');
      const courtCode = isCourtJuris
        ? c.resource.split(':').pop()?.trim() || notation?.toLowerCase() || ''
        : '';
      const courtUrl = courtCode
        ? `https://www.courtlistener.com/?court=${encodeURIComponent(courtCode)}`
        : '';
      return {
        id: `concept-${i}`,
        cells: {
          citation: notation || '—',
          concept: c.pref_label,
          scheme: friendlyLegalScheme(c.scheme),
        },
        cellHrefs: cfrLink
          ? {
              citation: {
                url: cfrLink.url,
                label: cfrLink.label,
                external: true,
              },
            }
          : courtUrl
            ? {
                citation: {
                  url: courtUrl,
                  label: `View ${courtCode.toUpperCase()} decisions on CourtListener`,
                  external: true,
                },
              }
            : undefined,
        cellDestinations: !cfrLink
          ? {
              concept: {
                kind: 'archetype' as const,
                archetype: 'atlas-concept' as const,
                key: c.resource,
              },
            }
          : undefined,
      };
    }),
  };
}

export function buildAgencyBudgetAccountsTable(
  matchedBudgetAccounts: AgencyBudgetAccountItem[]
): LiveArchetypeDossier['tables'][number] {
  return {
    id: 'agency-budget-accounts',
    title: 'Federal budget accounts',
    subtitle:
      'Official U.S. Treasury Account Symbols (TAS) authorizing appropriations and spending accounts for this agency.',
    sourceTable: 'atlas-concepts',
    totalMatches: matchedBudgetAccounts.length,
    isSampled: false,
    scopeNote: describeShown(matchedBudgetAccounts.length, MAX_ACCOUNTS_SHOWN, [
      'Treasury account',
      'Treasury accounts',
    ]),
    columns: [
      { key: 'symbol', label: 'Account symbol', mono: true },
      { key: 'account', label: 'Budget account' },
      { key: 'availability', label: 'Fund availability' },
    ],
    rows: matchedBudgetAccounts.slice(0, MAX_ACCOUNTS_SHOWN).map((acc, i) => ({
      id: `tas-${i}`,
      cells: {
        symbol: acc.symbol,
        account: acc.name,
        availability: acc.availability,
      },
      cellDestinations: {
        account: {
          kind: 'archetype' as const,
          archetype: 'atlas-concept' as const,
          key: acc.resource,
        },
      },
    })),
  };
}

export function buildAgencyExecutiveOrdersTable(
  allMatchedOrders: ExecutiveOrderArchiveRow[],
  eoOrdersTotal: number
): LiveArchetypeDossier['tables'][number] {
  return {
    id: 'agency-executive-orders',
    title: 'Executive orders naming this agency',
    subtitle:
      'Orders whose title or text uses this agency’s name.',
    sourceTable: 'executive_order_observations',
    totalMatches: allMatchedOrders.length,
    sourceTotalRows: eoOrdersTotal,
    isSampled: false,
    scopeNote: `${describeShown(allMatchedOrders.length, MAX_ORDERS_SHOWN, ['order', 'orders'], 'most recent')} All ${eoOrdersTotal.toLocaleString('en-US')} orders in our Federal Register archive were checked for the agency’s name.`,
    columns: [
      { key: 'eo', label: 'Order number', mono: true },
      { key: 'title', label: 'Executive order title' },
      { key: 'president', label: 'President' },
      { key: 'signed', label: 'Signed', mono: true },
      { key: 'docNum', label: 'FR document', mono: true },
    ],
    rows: allMatchedOrders.slice(0, MAX_ORDERS_SHOWN).map((o, i) => ({
      id: `ag-eo-${o.eoNumber || o.documentNumber || i}-${i}`,
      cells: {
        eo: o.eoNumber ? `EO ${o.eoNumber}` : 'Unnumbered',
        title: o.title,
        // The archive loader writes "White House" when the source names no president.
        president: o.president && o.president !== 'White House' ? o.president : '—',
        signed: o.signingDate || '-',
        docNum: o.documentNumber || '-',
      },
      cellDestinations:
        o.eoNumber || o.documentNumber
          ? {
              title: {
                kind: 'archetype' as const,
                archetype: 'executive-order' as const,
                key: o.eoNumber || o.documentNumber,
                label: `Open ${o.title}`,
              },
            }
          : undefined,
      cellHrefs: o.htmlUrl
        ? {
            docNum: {
              url: o.htmlUrl,
              label: `Open Federal Register ${o.documentNumber || 'document'}`,
              external: true,
            },
          }
        : undefined,
    })),
  };
}
