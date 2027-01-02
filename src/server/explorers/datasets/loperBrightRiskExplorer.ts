import type { CivicDestination } from '../../../types/navigation.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { formatCourtName } from '../../../utils/civicLabelFormatters.ts';
import {
  normalizeCaseName,
  normalizeDisplayName,
  normalizeJudgeLookupName,
} from '../../../utils/displayNormalization.ts';
import { linkTo } from '../../dossiers/dossierHelpers.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import type { MultiCatalogDataCache } from '../../graph/graphTypes.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { readWholeTable, sortDescendingBy } from './explorerDatasetHelpers.ts';
import { AGENCY_REVIEW_CASE_TYPE, describeCaseType } from '../../courtCaseTypes.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

/** The legal basis the court recorded, without raw PACER title:section prefixes (e.g. "05:0702", "07:202"). */
function describeCause(rawCause: unknown): string {
  const cause = s(rawCause).trim();
  if (!cause || /^no cause code entered$/i.test(cause)) return '';
  const stripped = cause.replace(/^\d+:\S*\s*(?:-\s*)?/, '').trim();
  if (!stripped || /^\d+[:.]?\d*$/.test(stripped)) {
    const code = cause.match(/^0?(\d+):0*(\d+)/);
    if (code && code[1] === '5' && code[2] === '702') return 'Administrative Procedure Act (5 U.S.C. § 702)';
    return '';
  }
  return stripped;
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
  return sortDescendingBy(raw, (r) => s(r.date_filed)).map((r, i) => {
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
        caseName: normalizeCaseName(s(r.case_name)) || 'Case name not reported',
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
        ...(did ? { caseName: linkTo('agency-lawsuit', did) } : {}),
      },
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
    title: 'Court cases against agency decisions',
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
