import type { CivicDestination } from '../../../types/navigation.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { formatCourtName } from '../../../utils/civicLabelFormatters.ts';
import {
  normalizeCaseName,
  normalizeDisplayName,
  normalizeJudgeLookupName,
} from '../../../utils/displayNormalization.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import type { MultiCatalogDataCache } from '../../graph/graphTypes.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { readWholeTable, sortDescendingBy } from './explorerDatasetHelpers.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

export const AGENCY_REVIEW_CASE_TYPE = 'Review of a federal agency decision';

/**
 * Turns the court's case-type text into one label. Federal courts write the same type many
 * ways: code 899 is review of an agency decision, and some districts put another digit in
 * front of the three-digit code ("2899"). Other types keep the court's own words.
 */
export function describeCaseType(rawSuit: unknown): string {
  const suit = s(rawSuit);
  if (!suit) return NOT_REPORTED;
  const coded = suit.match(/^\d?(\d{3})\b\s*(.*)$/);
  const text = coded ? coded[2] : suit;
  if (coded?.[1] === '899' || /admin\w*\.?\s+(?:proc|review)\w*\.?/i.test(text)) return AGENCY_REVIEW_CASE_TYPE;
  return text || suit;
}

/** The legal basis the court recorded, without the title and section number in front. */
function describeCause(rawCause: unknown): string {
  const cause = s(rawCause);
  return /^no cause code entered$/i.test(cause) ? '' : cause.replace(/^\d+:\S+\s*(?:-\s*)?/, '') || cause;
}

export interface ApaDocketLookup {
  /** Exact match on the court's own identifier. */
  courtById: (courtId: string) => CivicDestination | undefined;
  /** A judge is linked only when one judge of that same court fits the name and was still serving. */
  judgeOfCourt: (judgeName: string, courtId: string, filedOn: string) => CivicDestination | undefined;
}

const COURT_TITLE = /\b(?:hon|judge|justice|magistrate|chief)\b\.?/g;
const NAME_SUFFIX = /\b(?:jr|sr|ii|iii|iv)\b/;

interface JudgeName {
  first: string;
  middle: string;
  last: string;
  suffix: string;
}

function parseJudgeName(raw: string): JudgeName | undefined {
  const text = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(COURT_TITLE, ' ');
  const words = text.replace(NAME_SUFFIX, ' ').replace(/[^a-z]+/g, ' ').trim().split(' ');
  if (words.length < 2) return undefined;
  return {
    first: words[0],
    middle: words.slice(1, -1).join(' '),
    last: words[words.length - 1],
    suffix: text.match(NAME_SUFFIX)?.[0] ?? '',
  };
}

/** Courts and the judge directory differ in how much of a name they give, but must not contradict each other. */
function namesAgree(a: JudgeName, b: JudgeName): boolean {
  if (a.suffix && b.suffix && a.suffix !== b.suffix) return false;
  return !a.middle || !b.middle || a.middle[0] === b.middle[0];
}

interface JudgeService {
  judgeId: string;
  name: JudgeName;
  /** Empty while the judge still serves. */
  endedOn: string;
}

export function createApaDocketLookup(
  multi: Pick<MultiCatalogDataCache, 'edges' | 'externalEntityIdMap' | 'people'>
): ApaDocketLookup {
  const serviceByCourtAndName = new Map<string, JudgeService[]>();
  const serviceKey = (courtOrgId: string, name: JudgeName) => `${courtOrgId}|${name.first}|${name.last}`;
  for (const edge of multi.edges) {
    if (edge.relationshipType !== 'judge_of') continue;
    const name = parseJudgeName(multi.people.byId.get(edge.subjectId)?.name ?? edge.subjectLabel);
    if (!name) continue;
    const key = serviceKey(edge.objectId, name);
    const known = serviceByCourtAndName.get(key) ?? [];
    known.push({ judgeId: edge.subjectId, name, endedOn: edge.validThrough ?? '' });
    serviceByCourtAndName.set(key, known);
  }
  const courtOrgId = (courtId: string) =>
    multi.externalEntityIdMap.get(`courtlistener_court:${courtId.toLowerCase()}`);
  return {
    courtById: (courtId) => {
      const key = courtOrgId(courtId);
      return key ? { kind: 'archetype', archetype: 'court', key } : undefined;
    },
    judgeOfCourt: (judgeName, courtId, filedOn) => {
      const court = courtOrgId(courtId);
      const name = parseJudgeName(judgeName);
      if (!court || !name || !filedOn) return undefined;
      const judgeIds = new Set(
        (serviceByCourtAndName.get(serviceKey(court, name)) ?? [])
          .filter((service) => (!service.endedOn || service.endedOn >= filedOn) && namesAgree(name, service.name))
          .map((service) => service.judgeId)
      );
      if (judgeIds.size !== 1) return undefined;
      const [key] = judgeIds;
      return { kind: 'archetype', archetype: 'federal-judge', key };
    },
  };
}

export function transformApaCourtDocketRows(
  raw: Record<string, unknown>[],
  lookup?: ApaDocketLookup
): ExplorerRow[] {
  return sortDescendingBy(
    raw.filter((r) => s(r.case_name)),
    (r) => s(r.date_filed)
  ).map((r, i) => {
    const did = s(r.cl_docket_id);
    const courtId = s(r.court_id);
    const court = s(r.court) ? formatCourtName(s(r.court)) : NOT_REPORTED;
    // Some courts write the initial V. in lower case, which reads as "versus".
    const judge = normalizeJudgeLookupName(normalizeDisplayName(s(r.assigned_to))).replace(/ v\. /, ' V. ');
    const filed = s(r.date_filed).slice(0, 10);
    const courtDest = lookup?.courtById(courtId);
    const judgeDest = judge ? lookup?.judgeOfCourt(judge, courtId, filed) : undefined;
    const cause = describeCause(r.cause);
    return {
      id: `apa-dock-${did || i}`,
      _filterVal: court,
      cells: {
        caseName: normalizeCaseName(s(r.case_name)),
        court,
        docket: s(r.docket_number) || NOT_REPORTED,
        suit: describeCaseType(r.nature_of_suit),
        judge: judge || 'Not assigned or not reported',
        filed: filed || NOT_REPORTED,
      },
      ...(cause ? { cellSubtext: { suit: `Stated basis: ${cause}` } } : {}),
      cellDestinations: {
        ...(courtDest ? { court: courtDest } : {}),
        ...(judgeDest ? { judge: judgeDest } : {}),
      },
      ...(did
        ? {
            cellHrefs: {
              caseName: {
                url: `https://www.courtlistener.com/docket/${encodeURIComponent(did)}/`,
                label: 'Open the docket on CourtListener',
                external: true,
              },
            },
          }
        : {}),
      sortValues: { filed: s(r.date_filed) },
    };
  });
}

export async function loadLoperBrightRiskExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const [raw, multi] = await Promise.all([
    readWholeTable(ctx, 'court_dockets', [
      'cl_docket_id',
      'case_name',
      'court_id',
      'court',
      'docket_number',
      'date_filed',
      'nature_of_suit',
      'cause',
      'assigned_to',
    ]),
    getMultiCatalogData(),
  ]);
  const rows = transformApaCourtDocketRows(raw, createApaDocketLookup(multi));
  const agencyReviews = rows.filter((r) => r.cells.suit === AGENCY_REVIEW_CASE_TYPE).length;
  return {
    title: 'Explore administrative law court challenges (APA)',
    subtitle: 'Federal court cases, most of them asking a judge to review a decision by a federal agency. Each case links to its docket on CourtListener.',
    searchPlaceholder: 'Search case name, agency defendant (e.g. EPA, HHS, SEC), court, or docket…',
    sourceTable: 'court_dockets',
    activeTab: 'default',
    filterLabel: 'Federal court',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
    sourceTotalRows: ctx.tableCount('court_dockets'),
    scannedRows: raw.length,
    ...(agencyReviews < rows.length
      ? {
          scopeNote: `${agencyReviews.toLocaleString('en-US')} of ${rows.length.toLocaleString('en-US')} cases are recorded as reviews of an agency decision. The others have another case type, or none.`,
        }
      : {}),
    columns: [
      { key: 'caseName', label: 'Case name' },
      { key: 'court', label: 'Court' },
      { key: 'docket', label: 'Docket number', mono: true },
      { key: 'suit', label: 'Case type' },
      { key: 'judge', label: 'Assigned judge' },
      { key: 'filed', label: 'Filed', mono: true },
    ],
    rows,
  };
}
