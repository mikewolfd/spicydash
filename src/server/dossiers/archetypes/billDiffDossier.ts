import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier, RecordOpening, ShowOpening } from '../../../types/entities.ts';
import {
  asNumber as n,
  asOptionalNumber,
  asString as s,
  BILL_TYPE_LABELS,
  formatOrdinal,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import {
  formatCoverageStatDisplay,
} from '../../../utils/coverageDisplay.ts';
import { readableMember } from '../../../utils/readerText.ts';
import { formatRecordDate } from '../../../utils/recordDates.ts';
import { publicLawOfKey } from '../../../utils/officialRecordLinks.ts';
import { loadSiteFile } from '../../../utils/siteData.ts';
import type { PublicLawFile } from '../../../utils/siteSearch.ts';
import { getLiveManifest } from '../../manifestService.ts';
import { formatCongressFilter, formatCongressSession } from '../../../utils/civicPrimitives.ts';
import { describeDeadBill } from '../../topicStages.ts';
import { billVersionLabel } from '../../billVersions.ts';
import {
  linkTo,
  requireReadableSource,
  stripDossierHtml,
  type RawDossierRow,
} from '../dossierHelpers.ts';
import { BILL_AMENDMENTS, BILL_AMENDMENTS_TABLE } from '../definedRecords/amendment.ts';
import { buildRelatedTable } from '../definedRecords/buildDefinedRecord.ts';
import { readSectionsOfLaw } from '../definedRecords/lawChanges.ts';
import { readFiledRows } from '../keyedReads.ts';
import { BILL_REPORTS, BILL_REPORTS_TABLE } from './reportsToCongress.ts';
import { BILL_COST_ESTIMATE_COLUMNS, buildBillReviewTables, type BillReviewRows } from './billReviews.ts';
import { BILL_COSPONSOR_COLUMNS, buildBillCosponsors } from './billCosponsors.ts';
import { readBillRowsComplete, readPolicyStatements } from './billSourceReads.ts';
import { BILL_VERSION_COLUMNS, buildBillTextVersions, type BillTextVersions } from './billTextVersions.ts';
import { BILL_VOTE_COLUMNS, buildBillVotes, type BillVotes } from './billVotes.ts';
import { buildBillLineageStages } from './billStageData.ts';

/** "BecameLaw" is the source's code, not a word. */
const spellOutActionType = (type: string): string =>
  type.replace(/([a-z])([A-Z])/g, (_, end: string, start: string) => `${end} ${start.toLowerCase()}`);

const signed = (sign: '+' | '-', count: number): string => `${count > 0 ? sign : ''}${count.toLocaleString('en-US')}`;

const CONGRESS_BILL_TYPE_SLUGS: Record<string, string> = {
  hr: 'house-bill',
  s: 'senate-bill',
  hjres: 'house-joint-resolution',
  sjres: 'senate-joint-resolution',
  hconres: 'house-concurrent-resolution',
  sconres: 'senate-concurrent-resolution',
  hres: 'house-resolution',
  sres: 'senate-resolution',
};

const EMPTY_READ = { rows: [], coverage: { state: 'confirmed_empty' as const } };
const NO_REVIEW: Omit<BillReviewRows, 'committees'> = {
  costEstimates: EMPTY_READ,
  policyLinks: EMPTY_READ,
  policyStatements: EMPTY_READ,
};

/** Parts of the page that have a table of their own and a figure at the top. */
export interface BillDiffSections {
  votes?: BillVotes;
  cosponsors?: { rows: RawDossierRow[]; coverage: CoverageState };
  textVersions?: BillTextVersions;
  review?: Omit<BillReviewRows, 'committees'>;
  /** Finished tables, without a figure. */
  more?: DataTableSection[];
}

export interface BillDiffCoverageMeta {
  diffs: CoverageState;
  subjects: CoverageState;
  summaries: CoverageState;
  actions: CoverageState;
  committees: CoverageState;
  diffItems: CoverageState;
}

function billDiffOpPriority(op: string): number {
  const o = op.toLowerCase();
  if (o === 'modified') return 0;
  if (o === 'added') return 1;
  if (o === 'removed') return 2;
  return 3;
}

/**
 * The ID that the source tables file a bill under. An address can also say "hr1-119", but no
 * table does (all 12 checked on 2026-12-23), so only one spelling is read.
 */
export function parseBillKey(rawKey: string): { billKey: string; congressNum: number | null } {
  const billKey = rawKey.trim().toLowerCase().replace(/^([a-z]+)(\d+)-(\d+)$/, '$3-$1-$2');
  const congress = Number(billKey.match(/^(\d+)-[a-z]+-\d+$/)?.[1] ?? 0);
  return { billKey, congressNum: congress > 0 ? congress : null };
}

export function matchBillRecordAndSubjects(
  key: string,
  billRows: RawDossierRow[],
  diffRows: RawDossierRow[],
  subjectRows: RawDossierRow[]
): {
  matchedBill: RawDossierRow | undefined;
  matchedDiffs: RawDossierRow[];
  matchedSubjectRow: RawDossierRow | undefined;
  billSubjects: string[];
} {
  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();
  const compact = lower.replace(/[^a-z0-9]/g, '');

  const matchedBill =
    billRows.find((b) => s(b.bill_id).toLowerCase() === lower) ??
    billRows.find((b) => {
      const idCompact = s(b.bill_id).toLowerCase().replace(/[^a-z0-9]/g, '');
      const altCompact = `${s(b.bill_type)}${s(b.bill_number)}${s(b.congress)}`.toLowerCase();
      const altCompact2 = `${s(b.congress)}${s(b.bill_type)}${s(b.bill_number)}`.toLowerCase();
      return idCompact === compact || altCompact === compact || altCompact2 === compact;
    });

  const matchedDiffs = diffRows.filter((d) => {
    const did = s(d.bill_id).toLowerCase();
    if (matchedBill && did === s(matchedBill.bill_id).toLowerCase()) return true;
    return did === lower || did.replace(/[^a-z0-9]/g, '') === compact;
  });

  const matchedSubjectRow = subjectRows.find((sr) => {
    const sid = s(sr.bill_id).toLowerCase();
    if (matchedBill && sid === s(matchedBill.bill_id).toLowerCase()) return true;
    return sid === lower || sid.replace(/[^a-z0-9]/g, '') === compact;
  });

  const billSubjects: string[] = Array.isArray(matchedSubjectRow?.subjects)
    ? Array.from(
        new Set(
          (matchedSubjectRow!.subjects as unknown[])
            .map((x) => s(x))
            .filter(Boolean)
        )
      ).sort()
    : [];

  return { matchedBill, matchedDiffs, matchedSubjectRow, billSubjects };
}

export function buildBillDiffTables(
  matchedDiffs: RawDossierRow[],
  diffItems: RawDossierRow[],
  actions: RawDossierRow[],
  billSubjects: string[],
  billCongressNum: number,
  coverageMeta?: BillDiffCoverageMeta
): DataTableSection[] {
  const tables: DataTableSection[] = [];

  if (matchedDiffs.length > 0) {
    tables.push({
      id: 'bill-version-diffs',
      title: 'Legislative version comparisons',
      subtitle: 'Section-level additions, revisions, and deletions between published versions of this bill.',
      sourceTable: 'section_diffs',
      coverage: coverageMeta?.diffs,
      columns: [
        { key: 'transition', label: 'Version transition' },
        { key: 'dates', label: 'Dates', mono: true },
        { key: 'added', label: 'Added', align: 'right', mono: true },
        { key: 'modified', label: 'Modified', align: 'right', mono: true },
        { key: 'removed', label: 'Removed', align: 'right', mono: true },
      ],
      rows: matchedDiffs.map((d, idx) => ({
        id: `bdiff-${idx}`,
        cells: {
          transition: `${billVersionLabel(s(d.from_version_code))} → ${billVersionLabel(s(d.to_version_code))}`,
          dates: `${formatCleanDateToken(s(d.from_version_date)) || '—'} → ${formatCleanDateToken(s(d.to_version_date)) || '—'}`,
          added: signed('+', n(d.added_count)),
          modified: n(d.modified_count).toLocaleString('en-US'),
          removed: signed('-', n(d.removed_count)),
        },
      })),
    });
  }

  if (diffItems.length > 0) {
    tables.push({
      id: 'bill-section-changes',
      title: 'Changed bill sections',
      subtitle:
        'Individual sections added, modified, removed, or moved between versions, flagging dollar-amount changes. Modified sections come first.',
      sourceTable: 'section_diff_items',
      totalMatches: diffItems.length,
      coverage: coverageMeta?.diffItems,
      columns: [
        { key: 'sec', label: 'Section', mono: true },
        { key: 'op', label: 'Change' },
        { key: 'heading', label: 'Section heading' },
        { key: 'dollars', label: 'Dollar change' },
      ],
      rows: diffItems.map((it, idx) => {
        const rawSec = s(it.section_number);
        const seqNum = n(it.seq);
        const secLabel = rawSec || (seqNum === 0 ? 'Introduction' : `Section ${seqNum}`);
        const rawOp = s(it.op).toLowerCase();
        const opLabel = rawOp ? rawOp.charAt(0).toUpperCase() + rawOp.slice(1) : 'Modified';
        return {
          id: `sdi-${idx}`,
          cells: {
            sec: secLabel,
            op: opLabel,
            heading: clip(s(it.heading) || '—', 140),
            dollars: it.financial_amounts_changed ? 'Funding or dollar amount changed' : '—',
          },
          cellSubtext:
            s(it.from_version_code) && s(it.to_version_code)
              ? {
                  sec: `${billVersionLabel(s(it.from_version_code))} → ${billVersionLabel(s(it.to_version_code))}`,
                }
              : undefined,
        };
      }),
    });
  }

  if (actions.length > 0 || coverageMeta?.actions.state === 'not_covered' || coverageMeta?.actions.state === 'failed') {
    const seenActions = new Set<string>();
    const actionKey = (a: RawDossierRow) => `${formatCleanDateToken(s(a.action_date)) || s(a.action_date).trim()}|${s(a.action_type).trim().toLowerCase()}|${s(a.action_text).replace(/\s+/g, ' ').trim().toLowerCase()}`;
    const uniqueActions = actions.filter((a) => !seenActions.has(actionKey(a)) && Boolean(seenActions.add(actionKey(a))));
    tables.push({
      id: 'bill-actions',
      title: 'Congressional actions timeline',
      subtitle: 'Official legislative milestones recorded for this bill.',
      sourceTable: 'bill_actions',
      totalMatches: uniqueActions.length,
      coverage: coverageMeta?.actions,
      columns: [
        { key: 'date', label: 'Date', mono: true },
        { key: 'type', label: 'Type' },
        { key: 'action', label: 'Action' },
      ],
      rows: uniqueActions.map((a, idx) => ({
        id: `ba-${idx}`,
        cells: {
          date: formatCleanDateToken(s(a.action_date)) || '—',
          type: spellOutActionType(s(a.action_type)) || s(a.source_system_name) || '—',
          action: clip(s(a.action_text), 220),
        },
      })),
    });
  }

  if (billSubjects.length > 0) {
    tables.push({
      id: 'bill-subjects',
      title: 'Congressional Research Service (CRS) subjects',
      subtitle: 'Subjects that Congress’s researchers gave this bill. Select one to see its rules, bills, and reports.',
      sourceTable: 'bill_subjects',
      coverage: coverageMeta?.subjects,
      columns: [
        { key: 'subject', label: 'Legislative subject' },
        { key: 'browse', label: 'Same Congress' },
      ],
      rows: billSubjects.map((subj, idx) => ({
        id: `bsubj-${idx}`,
        cells: {
          subject: subj,
          browse:
            Number.isInteger(billCongressNum) && billCongressNum > 0
              ? `Browse ${formatCongressFilter(billCongressNum)} bills →`
              : 'Browse bills →',
        },
        cellDestinations: {
          subject: {
            kind: 'archetype',
            archetype: 'atlas-concept',
            key: subj,
            label: `Open policy topic for ${subj}`,
          },
          browse: {
            kind: 'dashboard',
            insightId: 'bill-version-changes',
            label: `Explore ${subj} bills`,
            explorer: {
              tab: 'bills',
              filter:
                Number.isInteger(billCongressNum) && billCongressNum > 0
                  ? formatCongressFilter(billCongressNum)
                  : 'all',
              query: subj,
            },
          },
        },
      })),
    });
  }

  return tables;
}

/**
 * Picks an honest figure for how much a bill's text changed. Published comparisons run
 * step by step, so adding them up counts a section once per step it changed in.
 */
export function summarizeSectionChanges(
  diffs: RawDossierRow[],
  latestTextDay = ''
): { label: string; count: number; note: string } {
  const changed = (d: RawDossierRow) => n(d.added_count) + n(d.modified_count) + n(d.removed_count);
  const froms = new Set(diffs.map((d) => s(d.from_version_code)));
  const tos = new Set(diffs.map((d) => s(d.to_version_code)));
  const firsts = [...froms].filter((code) => !tos.has(code));
  const finals = [...tos].filter((code) => !froms.has(code));
  const firstToFinal =
    firsts.length === 1 && finals.length === 1
      ? diffs.find((d) => s(d.from_version_code) === firsts[0] && s(d.to_version_code) === finals[0])
      : undefined;
  const dates = diffs.flatMap((d) => [s(d.from_version_date), s(d.to_version_date)]).map((day) => day.slice(0, 10)).filter(Boolean).sort();
  const lastCompared = dates.at(-1) ?? '';
  // A bill can be rewritten after the last text that was compared, so the figure must say where it stops.
  // The final bill and the law often have no date, and nothing comes after them.
  const reachesFinal = [...tos].some((code) => /^(?:enrolled-bill|enr|(?:public|private)-law|pl)$/i.test(code));
  const stops = !reachesFinal && lastCompared !== '' && latestTextDay > lastCompared;
  const until = stops ? ` through ${formatRecordDate(lastCompared)}` : '';
  const uncompared = stops ? ' Later texts of the bill were not compared.' : '';
  if (firstToFinal) {
    return {
      label: `Changed sections${until}`,
      count: changed(firstToFinal),
      note: `Sections added, modified, or removed from ${billVersionLabel(firsts[0])} to ${billVersionLabel(finals[0])}.${uncompared}`,
    };
  }
  return {
    label: stops ? `Section edits${until}` : 'Section edits, all steps',
    count: diffs.reduce((sum, d) => sum + changed(d), 0),
    note: `${dates.length > 1 ? `Covers texts from ${formatRecordDate(dates[0])} to ${formatRecordDate(dates[dates.length - 1])}. ` : ''}Added up over ${diffs.length} version-to-version comparisons. A section edited at two steps counts twice, and sections that only moved are left out.${uncompared}`,
  };
}

function buildBillStats(params: {
  matchedBill: RawDossierRow | undefined;
  matchedDiffs: RawDossierRow[];
  billSubjects: string[];
  actionRowCount: number;
  diffItemRowCount: number;
  coverageMeta?: BillDiffCoverageMeta;
  latestTextDay?: string;
}): KeyStat[] {
  const { matchedBill, matchedDiffs, billSubjects, actionRowCount, coverageMeta } = params;
  const diffsCoverage: CoverageState =
    coverageMeta?.diffs ??
    (matchedDiffs.length > 0
      ? { state: 'complete', count: matchedDiffs.length }
      : { state: 'confirmed_empty' });
  const sectionChanges = summarizeSectionChanges(matchedDiffs, params.latestTextDay);
  const changesCoverage: CoverageState =
    matchedDiffs.length === 0
      ? diffsCoverage.state === 'confirmed_empty'
        ? { state: 'not_covered', reason: 'No two published versions of this bill were compared.' }
        : diffsCoverage
      : { state: 'complete', count: sectionChanges.count };
  const actionCount = Math.max(actionRowCount, n(matchedBill?.action_count));
  const actionsCoverage: CoverageState =
    actionCount > 0
      ? { state: 'complete', count: actionCount }
      : coverageMeta?.actions.state === 'not_covered' || coverageMeta?.actions.state === 'failed'
        ? coverageMeta.actions
        : { state: 'confirmed_empty' };

  const stat = (coverage: CoverageState) => {
    const { displayValue, scopeNote } = formatCoverageStatDisplay(coverage);
    return { value: displayValue, scopeNote, coverage };
  };
  return [
    {
      label: matchedDiffs.length > 0 ? sectionChanges.label : 'Changed sections',
      ...stat(changesCoverage),
      targetSectionId: params.diffItemRowCount > 0 ? 'bill-section-changes' : undefined,
      plainNote:
        matchedDiffs.length > 0
          ? sectionChanges.note
          : 'Sections added, modified, or removed between versions.',
      stafferNote: 'Added, modified and removed counts from section_diffs.',
    },
    ...(billSubjects.length > 0
      ? [
          {
            label: 'Policy subjects',
            value: billSubjects.length.toLocaleString('en-US'),
            coverage: { state: 'complete' as const, count: billSubjects.length },
            targetSectionId: 'bill-subjects',
            plainNote: 'CRS legislative subject tags mapped to this bill.',
            stafferNote: 'bill_subjects by bill_id (row-group filtered full read).',
          },
        ]
      : []),
    {
      label: 'Recorded actions',
      ...stat(actionsCoverage),
      targetSectionId:
        actionRowCount > 0 ||
        actionsCoverage.state === 'not_covered' ||
        actionsCoverage.state === 'failed'
          ? 'bill-actions'
          : undefined,
      plainNote: 'Legislative actions recorded in Congress.',
      stafferNote: 'bill_actions by bill_id (row-group filtered full read).',
    },
  ];
}

/** What heads a bill's page. Its own row is enough for this, so it is shown before the rest is read. */
function describeBill(
  spec: ArchetypeSpec,
  billId: string,
  matchedBill: RawDossierRow | undefined,
  /** Stands in for a missing policy area. Empty while the subjects are not read yet. */
  leadSubject = ''
) {
  const modernMatch = billId.match(/^(\d+)-([a-z]+)-(\d+)$/i);
  const legacyMatch = billId.match(/^([a-z]+)(\d+)-(\d+)$/i);
  const billCongress = s(matchedBill?.congress) || modernMatch?.[1] || legacyMatch?.[3] || '';
  const billCongressNum = Number(billCongress);
  const hasCongress = Number.isInteger(billCongressNum) && billCongressNum > 0;
  const billType = (s(matchedBill?.bill_type) || modernMatch?.[2] || legacyMatch?.[1] || '').toLowerCase();
  const billNum = s(matchedBill?.bill_number) || modernMatch?.[3] || legacyMatch?.[2] || '';
  const billCode =
    billType && billNum
      ? `${BILL_TYPE_LABELS[billType] ?? billType.toUpperCase()} ${billNum}${hasCongress ? ` (${formatCongressFilter(billCongressNum)})` : ''}`
      : billId;
  const congressUrl =
    billCongress && billNum && CONGRESS_BILL_TYPE_SLUGS[billType]
      ? `https://www.congress.gov/bill/${formatOrdinal(billCongress)}-congress/${CONGRESS_BILL_TYPE_SLUGS[billType]}/${billNum}`
      : undefined;
  const sponsorName = normalizeDisplayName(s(matchedBill?.sponsor_full_name));
  const sponsorLabel = readableMember(sponsorName);
  const sponsorBio = s(matchedBill?.sponsor_bioguide_id);
  const policyArea = s(matchedBill?.policy_area);
  const introduced = s(matchedBill?.introduced_date);
  const sessionLabel = hasCongress ? formatCongressSession(billCongressNum) : '';

  const congressNote = describeDeadBill({
    congress: billCongressNum,
    type: billType,
    stage: s(matchedBill?.stage),
    signedDate: s(matchedBill?.signed_date),
    latestActionText: s(matchedBill?.latest_action_text),
  });

  const opening: RecordOpening = {
    archetype: 'bill-diff',
    archetypeLabel: spec.label,
    ...(congressNote ? { congressNote } : {}),
    title: s(matchedBill?.title) ? `${billCode}: ${clip(s(matchedBill?.title), 140)}` : billCode,
    subtitle: [
      policyArea || leadSubject,
      sessionLabel,
      sponsorName ? `Sponsor: ${sponsorName}` : '',
      introduced ? `Introduced ${formatCleanDateToken(introduced)}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    identifiersHeading: 'Bill record',
    identifiers: [
      { label: 'Bill number', value: billCode.replace(/ \(.*$/, ''), system: 'congress_gov', href: congressUrl },
      ...(sessionLabel ? [{ label: 'Congress', value: sessionLabel, system: 'plain' }] : []),
      ...(sponsorName ? [{ label: 'Sponsor', value: sponsorLabel, system: 'plain', ...(sponsorBio ? { destination: linkTo('member-of-congress', sponsorBio) } : {}) }] : []),
      ...(policyArea ? [{ label: 'Policy area', value: policyArea, system: 'plain', destination: linkTo('atlas-concept', policyArea) }] : []),
    ],
  };
  return { opening, billCode, billCongressNum, sessionLabel, congressUrl };
}

export function transformBillDiffDossier(
  spec: ArchetypeSpec,
  rollupMode: RollupMode,
  billId: string,
  matchedBill: RawDossierRow | undefined,
  matchedDiffs: RawDossierRow[],
  billSubjects: string[],
  summaryRows: RawDossierRow[],
  actionRows: RawDossierRow[],
  committeeRows: RawDossierRow[],
  diffItemRows: RawDossierRow[],
  coverageMeta?: BillDiffCoverageMeta,
  sections: BillDiffSections = {}
): LiveArchetypeDossier {
  const { opening, billCode, billCongressNum, sessionLabel, congressUrl } = describeBill(
    spec,
    billId,
    matchedBill,
    billSubjects[0] || 'Federal legislation'
  );

  const billIdLower = billId.toLowerCase();
  const summaries = summaryRows.filter((x) => s(x.bill_id).toLowerCase() === billIdLower);
  const actions = actionRows
    .filter((x) => s(x.bill_id).toLowerCase() === billIdLower)
    .sort((a, b) => s(b.action_date).localeCompare(s(a.action_date)));
  const committees = committeeRows.filter((x) => s(x.bill_id).toLowerCase() === billIdLower);
  // The source also lists every section that stayed the same between two versions.
  const diffItems = diffItemRows
    .filter(
      (x) => s(x.bill_id).toLowerCase() === billIdLower && s(x.op).toLowerCase() !== 'unchanged'
    )
    .sort((a, b) => {
      const pDiff = billDiffOpPriority(s(a.op)) - billDiffOpPriority(s(b.op));
      if (pDiff !== 0) return pDiff;
      const aHasHeading = s(a.heading) ? 0 : 1;
      const bHasHeading = s(b.heading) ? 0 : 1;
      if (aHasHeading !== bHasHeading) return aHasHeading - bHasHeading;
      return n(a.seq) - n(b.seq);
    });

  const bestSummary = selectBestBillSummary(summaries);
  const latestSummaryText = bestSummary
    ? clip(readBillSummary(s(bestSummary.summary_html)), 420)
    : '';

  const { votes, textVersions } = sections;
  const cosponsors = buildBillCosponsors(
    sections.cosponsors?.rows ?? [],
    sections.cosponsors?.coverage,
    asOptionalNumber(matchedBill?.cosponsor_count)
  );
  const tables = [
    ...(votes?.table ? [votes.table] : []),
    ...buildBillReviewTables({ committees, ...(sections.review ?? NO_REVIEW) }),
    ...[cosponsors.table, textVersions?.table].filter((t) => t !== undefined),
    ...(sections.more ?? []),
    ...buildBillDiffTables(
      matchedDiffs,
      diffItems,
      actions,
      billSubjects,
      billCongressNum,
      coverageMeta
    ),
  ];

  return {
    ...opening,
    key: billId,
    engineGroup: spec.engineGroup,
    catalogSources: ['spicygov'],
    servingTable: matchedBill ? 'congress_bills' : 'bill_subjects',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary:
      latestSummaryText ||
      (s(matchedBill?.latest_action_text)
        ? `${billCode}. Latest action (${formatCleanDateToken(s(matchedBill?.latest_action_date))}): ${s(matchedBill?.latest_action_text).replace(/[.\s]+$/, '')}.`
        : `${billCode}${sessionLabel ? ` from the ${sessionLabel}` : ''}${billSubjects.length > 0 ? `, tagged under ${billSubjects.slice(0, 4).join(', ')}${billSubjects.length > 4 ? ` and ${billSubjects.length - 4} more subjects` : ''}` : ''}.`),
    whyItMatters: '',
    externalLinks: congressUrl ? [{ label: 'Read on Congress.gov', url: congressUrl }] : [],
    stats: [
      ...(votes ? [votes.stat] : []),
      cosponsors.stat,
      ...(textVersions ? [textVersions.stat] : []),
      ...buildBillStats({
        matchedBill,
        matchedDiffs,
        billSubjects,
        actionRowCount: actions.length,
        diffItemRowCount: diffItems.length,
        coverageMeta,
        latestTextDay: textVersions?.latestTextDay,
      }),
    ],
    relationships: [],
    lineageStages: buildBillLineageStages({ matchedBill, actions }),
    tables,
    ddkTables: [
      { tableName: 'congress_bills', plainRole: 'Congressional bills, sponsors, and status', filterHint: `bill_id = '${billId}'` },
      ...(billSubjects.length > 0
        ? [{ tableName: 'bill_subjects', plainRole: 'CRS legislative subject tags for this bill', filterHint: `bill_id = '${billId}'` }]
        : []),
      { tableName: 'roll_call_votes', plainRole: 'House and Senate votes where each member’s position was recorded', filterHint: `bill_id = '${billId}'` },
      { tableName: 'bill_cosponsors', plainRole: 'Members who cosponsored this bill', filterHint: `bill_id = '${billId}'` },
      { tableName: 'bill_versions', plainRole: 'Published texts of this bill', filterHint: `bill_id = '${billId}'` },
      { tableName: 'bill_actions', plainRole: 'Legislative actions recorded for this bill', filterHint: `bill_id = '${billId}'` },
      { tableName: 'bill_committees', plainRole: 'Committees the bill was sent to', filterHint: `bill_id = '${billId}'` },
      { tableName: 'cbo_cost_estimates', plainRole: 'Congressional Budget Office cost estimates', filterHint: `bill_id = '${billId}'` },
      { tableName: 'administration_policy_bill_links', plainRole: 'White House statements about this bill', filterHint: `bill_id = '${billId}'` },
      { tableName: 'section_diffs', plainRole: 'Version-to-version bill section diff counts', filterHint: `bill_id = '${billId}'` },
      { tableName: 'section_diff_items', plainRole: 'Section-level bill text changes and dollar-amount flags', filterHint: `bill_id = '${billId}'` },
    ],
  };
}

/**
 * The summary without the bill's title, which heads it in bold and heads the page too, and without
 * the note that a summary was written from a draft.
 */
export function readBillSummary(html: string): string {
  const body = html.replace(/^\s*<p>\s*<(strong|b)>.*?<\/\1>\s*(?:<\/p>|<br\s*\/?>)/is, '');
  const text = stripDossierHtml(body).replace(/^[^.]*\bfollowing (?:analysis|summary) is based on [^.]*\bdraft\b[^.]*\.\s*/i, '');
  return text || stripDossierHtml(html);
}

export function selectBestBillSummary(rows: RawDossierRow[]): RawDossierRow | null {
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => {
    const aEnacted = /public law|enacted/i.test(s(a.action_desc)) ? 1 : 0;
    const bEnacted = /public law|enacted/i.test(s(b.action_desc)) ? 1 : 0;
    if (bEnacted !== aEnacted) return bEnacted - aEnacted;
    return s(b.action_date).localeCompare(s(a.action_date));
  });
  return sorted[0] ?? null;
}

export const BILL_SUMMARY_COLUMNS = ['bill_id', 'action_date', 'action_desc', 'summary_html'];

export async function getBillPublisherSummary(
  key: string
): Promise<{ summaryText: string; coverage: CoverageState }> {
  const manifest = await getLiveManifest();
  const { billKey, congressNum } = parseBillKey(key);
  const res = await readBillRowsComplete(
    manifest,
    'bill_publisher_summaries',
    [billKey],
    BILL_SUMMARY_COLUMNS,
    congressNum
  );
  const latest = selectBestBillSummary(res.rows);
  if (!latest) {
    return { summaryText: '', coverage: res.coverage };
  }
  const summaryText = clip(readBillSummary(s(latest.summary_html)), 420);
  return { summaryText, coverage: res.coverage };
}

export const BILL_COLUMNS = [
  'bill_id',
  'congress',
  'bill_type',
  'bill_number',
  'title',
  'origin_chamber',
  'latest_action_date',
  'latest_action_text',
  'introduced_date',
  'signed_date',
  'stage',
  'policy_area',
  'sponsor_bioguide_id',
  'sponsor_full_name',
  'cosponsor_count',
  'action_count',
  'committee_count',
];

export const BILL_DIFF_COLUMNS = [
  'bill_id',
  'from_version_code',
  'to_version_code',
  'from_version_date',
  'to_version_date',
  'added_count',
  'removed_count',
  'modified_count',
  'unchanged_count',
  'item_count',
];

export const BILL_ACTION_COLUMNS = ['bill_id', 'action_date', 'action_text', 'action_type', 'source_system_name'];
export const BILL_DIFF_ITEM_COLUMNS = [
  'bill_id', 'from_version_code', 'to_version_code', 'seq', 'op', 'section_number', 'heading', 'financial_amounts_changed',
];
export const BILL_SUBJECT_COLUMNS = ['bill_id', 'subjects'];
export const BILL_COMMITTEE_COLUMNS = ['bill_id', 'system_code', 'name', 'chamber', 'parent_system_code'];

/** Opens with the number of a bill, or of the public law it became. */
export async function buildBillDiffDossier(
  spec: ArchetypeSpec,
  rawKey: string,
  rollupMode: RollupMode,
  showOpening?: ShowOpening
): Promise<LiveArchetypeDossier | null> {
  const law = publicLawOfKey(rawKey);
  const key = law ? ((await loadSiteFile<PublicLawFile>('public-laws'))[law]?.billId ?? '') : rawKey;
  const { billKey, congressNum } = parseBillKey(key);
  // Only a bill number identifies a bill. Words from a title belong in search.
  if (congressNum === null) return null;
  const manifest = await getLiveManifest();

  // One small file names the bill. The rest can be over 2 MB, so it does not compete with that file.
  const billsRes = await readBillRowsComplete(manifest, 'congress_bills', [billKey], BILL_COLUMNS, congressNum);
  const named = matchBillRecordAndSubjects(key, billsRes.rows, [], []).matchedBill;
  if (named) showOpening?.(describeBill(spec, s(named.bill_id), named).opening);

  const [
    diffsRes,
    subjectsRes,
    actionsRes,
    committeesRes,
    diffItemsRes,
    votesRes,
    cosponsorsRes,
    versionsRes,
    costEstimates,
    policy,
    amendments,
    reports,
    codeSections,
  ] = await Promise.all([
    readBillRowsComplete(manifest, 'section_diffs', [billKey], BILL_DIFF_COLUMNS, congressNum),
    readBillRowsComplete(manifest, 'bill_subjects', [billKey], BILL_SUBJECT_COLUMNS, congressNum),
    readBillRowsComplete(
      manifest,
      'bill_actions',
      [billKey],
      BILL_ACTION_COLUMNS,
      congressNum
    ),
    readBillRowsComplete(manifest, 'bill_committees', [billKey], BILL_COMMITTEE_COLUMNS, congressNum),
    readBillRowsComplete(
      manifest,
      'section_diff_items',
      [billKey],
      BILL_DIFF_ITEM_COLUMNS,
      congressNum
    ),
    readBillRowsComplete(manifest, 'roll_call_votes', [billKey], BILL_VOTE_COLUMNS, congressNum),
    readBillRowsComplete(manifest, 'bill_cosponsors', [billKey], BILL_COSPONSOR_COLUMNS, congressNum),
    readBillRowsComplete(manifest, 'bill_versions', [billKey], BILL_VERSION_COLUMNS, congressNum),
    // No Congress for these: the page leaves both sections out when a bill has nothing in them.
    readBillRowsComplete(manifest, 'cbo_cost_estimates', [billKey], BILL_COST_ESTIMATE_COLUMNS, null),
    readPolicyStatements(manifest, billKey),
    readFiledRows(BILL_AMENDMENTS, [billKey]),
    readFiledRows(BILL_REPORTS, [billKey]),
    readSectionsOfLaw(law ?? s(named?.latest_action_text).match(/Public Law No: (\d+-\d+)/i)?.[1]),
  ]);

  const { matchedBill, matchedDiffs, matchedSubjectRow, billSubjects } = matchBillRecordAndSubjects(
    key,
    billsRes.rows,
    diffsRes.rows,
    subjectsRes.rows
  );

  if (!matchedBill && !matchedDiffs.length && !matchedSubjectRow) {
    requireReadableSource(billsRes, 'Congressional bills');
    return null;
  }

  const billId = s(
    matchedBill?.bill_id || matchedDiffs[0]?.bill_id || matchedSubjectRow?.bill_id || key.trim()
  );

  return transformBillDiffDossier(
    spec,
    rollupMode,
    billId,
    matchedBill,
    matchedDiffs,
    billSubjects,
    [],
    actionsRes.rows,
    committeesRes.rows,
    diffItemsRes.rows,
    {
      diffs: diffsRes.coverage,
      subjects: subjectsRes.coverage,
      summaries: { state: 'not_loaded', reason: 'CRS bill summary loads asynchronously after the main profile.' },
      actions: actionsRes.coverage,
      committees: committeesRes.coverage,
      diffItems: diffItemsRes.coverage,
    },
    {
      votes: buildBillVotes(votesRes.rows, votesRes.coverage),
      cosponsors: cosponsorsRes,
      textVersions: buildBillTextVersions(versionsRes.rows, versionsRes.coverage, matchedBill?.signed_date),
      review: { costEstimates, ...policy },
      more: [
        ...buildRelatedTable(BILL_REPORTS_TABLE, BILL_REPORTS.table, reports),
        ...codeSections,
        ...buildRelatedTable(BILL_AMENDMENTS_TABLE, BILL_AMENDMENTS.table, amendments),
      ],
    }
  );
}
