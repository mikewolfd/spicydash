import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
  BILL_TYPE_LABELS,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatBillVersionCode,
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import {
  formatCoverageStatDisplay,
} from '../../../utils/coverageDisplay.ts';
import {
  getTableCongressRange,
  readRowsByRowGroupKey,
  type ExtendedManifestView,
} from '../../core/parquetSlice.ts';
import { logDegradedRead } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import { formatCongressFilter, formatCongressSession } from '../../topics.ts';
import {
  readCachedDossierSlice,
  stripDossierHtml,
  type RawDossierRow,
} from '../dossierHelpers.ts';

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

const MAX_DISPLAYED_DIFF_ITEMS = 80;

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

export function extractBillCandidateKeys(rawKey: string): {
  keys: string[];
  congressNum: number | null;
} {
  const trimmed = rawKey.trim().toLowerCase();
  const keys = new Set<string>([trimmed]);
  let congressNum: number | null = null;

  const modern = trimmed.match(/^(\d+)-([a-z]+)-(\d+)$/i);
  if (modern) {
    congressNum = Number(modern[1]);
    const type = modern[2].toLowerCase();
    const num = modern[3];
    keys.add(`${congressNum}-${type}-${num}`);
    keys.add(`${type}${num}-${congressNum}`);
  } else {
    const legacy = trimmed.match(/^([a-z]+)(\d+)-(\d+)$/i);
    if (legacy) {
      const type = legacy[1].toLowerCase();
      const num = legacy[2];
      congressNum = Number(legacy[3]);
      keys.add(`${congressNum}-${type}-${num}`);
      keys.add(`${type}${num}-${congressNum}`);
    }
  }

  return {
    keys: Array.from(keys).filter(Boolean),
    congressNum: congressNum && congressNum > 0 ? congressNum : null,
  };
}

function ordinalCongress(num: number): string {
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
  switch (num % 10) {
    case 1:
      return `${num}st`;
    case 2:
      return `${num}nd`;
    case 3:
      return `${num}rd`;
    default:
      return `${num}th`;
  }
}

async function readBillRowsComplete(
  manifest: ExtendedManifestView,
  tableName: string,
  candidateKeys: string[],
  columns: string[],
  congressNum: number | null
): Promise<{ rows: RawDossierRow[]; coverage: CoverageState }> {
  try {
    if (congressNum != null) {
      const range = await getTableCongressRange(manifest, tableName, 'bill_id');
      if (range && (congressNum < range.minCongress || congressNum > range.maxCongress)) {
        const coveredRange = `${ordinalCongress(range.minCongress)}–${ordinalCongress(range.maxCongress)} Congress`;
        return {
          rows: [],
          coverage: {
            state: 'not_covered',
            reason: `Source table ${tableName} does not cover the ${ordinalCongress(congressNum)} Congress`,
            coveredRange,
          },
        };
      }
    }
    const res = await readRowsByRowGroupKey<RawDossierRow>(
      manifest,
      tableName,
      'bill_id',
      candidateKeys,
      columns
    );
    return { rows: res.rows, coverage: res.coverage };
  } catch (err) {
    logDegradedRead('billDiffDossier', tableName, err);
    return {
      rows: [],
      coverage: {
        state: 'failed',
        reason: `Could not read ${tableName} from the live catalog.`,
      },
    };
  }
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
    }) ??
    billRows.find((b) => lower.length >= 6 && s(b.title).toLowerCase().includes(lower));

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
          transition: `${formatBillVersionCode(s(d.from_version_code))} → ${formatBillVersionCode(s(d.to_version_code))}`,
          dates: `${formatCleanDateToken(s(d.from_version_date)) || '—'} → ${formatCleanDateToken(s(d.to_version_date)) || '—'}`,
          added: `+${n(d.added_count).toLocaleString('en-US')}`,
          modified: n(d.modified_count).toLocaleString('en-US'),
          removed: `-${n(d.removed_count).toLocaleString('en-US')}`,
        },
      })),
    });
  }

  if (diffItems.length > 0) {
    const displayedDiffItems = diffItems.slice(0, MAX_DISPLAYED_DIFF_ITEMS);
    tables.push({
      id: 'bill-section-changes',
      title: 'Changed bill sections',
      subtitle: 'Individual sections added, modified, or removed between versions, flagging dollar-amount changes.',
      sourceTable: 'section_diff_items',
      totalMatches: diffItems.length,
      scopeNote:
        diffItems.length > displayedDiffItems.length
          ? `Showing ${displayedDiffItems.length} of ${diffItems.length.toLocaleString('en-US')} changed sections across all versions (prioritized by modified, added, removed, and headed sections).`
          : undefined,
      coverage: coverageMeta?.diffItems,
      columns: [
        { key: 'sec', label: 'Section', mono: true },
        { key: 'op', label: 'Change' },
        { key: 'heading', label: 'Section heading' },
        { key: 'dollars', label: 'Dollar change' },
      ],
      rows: displayedDiffItems.map((it, idx) => {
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
        };
      }),
    });
  }

  if (actions.length > 0 || coverageMeta?.actions.state === 'not_covered' || coverageMeta?.actions.state === 'failed') {
    tables.push({
      id: 'bill-actions',
      title: 'Congressional actions timeline',
      subtitle: 'Official legislative milestones recorded for this bill.',
      sourceTable: 'bill_actions',
      totalMatches: actions.length,
      coverage: coverageMeta?.actions,
      columns: [
        { key: 'date', label: 'Date', mono: true },
        { key: 'type', label: 'Type' },
        { key: 'action', label: 'Action' },
      ],
      rows: actions.map((a, idx) => ({
        id: `ba-${idx}`,
        cells: {
          date: formatCleanDateToken(s(a.action_date)) || '—',
          type: s(a.action_type) || s(a.source_system_name) || '—',
          action: clip(s(a.action_text), 220),
        },
      })),
    });
  }

  if (billSubjects.length > 0) {
    tables.push({
      id: 'bill-subjects',
      title: 'Congressional Research Service (CRS) subjects',
      subtitle: 'Official legislative policy subjects assigned to this bill. Select any subject to explore all legislation and federal glossary definitions for that topic.',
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
  coverageMeta?: BillDiffCoverageMeta
): LiveArchetypeDossier {
  const modernMatch = billId.match(/^(\d+)-([a-z]+)-(\d+)$/i);
  const legacyMatch = billId.match(/^([a-z]+)(\d+)-(\d+)$/i);
  const billCongress = s(matchedBill?.congress) || modernMatch?.[1] || legacyMatch?.[3] || '';
  const billCongressNum = Number(billCongress);
  const billType = (s(matchedBill?.bill_type) || modernMatch?.[2] || legacyMatch?.[1] || '').toLowerCase();
  const billNum = s(matchedBill?.bill_number) || modernMatch?.[3] || legacyMatch?.[2] || '';
  const billCode =
    billType && billNum
      ? `${BILL_TYPE_LABELS[billType] ?? billType.toUpperCase()} ${billNum}${Number.isInteger(billCongressNum) && billCongressNum > 0 ? ` (${formatCongressFilter(billCongressNum)})` : ''}`
      : billId;

  const billIdLower = billId.toLowerCase();
  const summaries = summaryRows.filter((x) => s(x.bill_id).toLowerCase() === billIdLower);
  const actions = actionRows
    .filter((x) => s(x.bill_id).toLowerCase() === billIdLower)
    .sort((a, b) => s(b.action_date).localeCompare(s(a.action_date)));
  const committees = committeeRows.filter((x) => s(x.bill_id).toLowerCase() === billIdLower);
  const diffItems = diffItemRows
    .filter((x) => s(x.bill_id).toLowerCase() === billIdLower)
    .sort((a, b) => {
      const pDiff = billDiffOpPriority(s(a.op)) - billDiffOpPriority(s(b.op));
      if (pDiff !== 0) return pDiff;
      const aHasHeading = s(a.heading) ? 0 : 1;
      const bHasHeading = s(b.heading) ? 0 : 1;
      if (aHasHeading !== bHasHeading) return aHasHeading - bHasHeading;
      return n(a.seq) - n(b.seq);
    });

  const latestSummaryText = summaries.length
    ? clip(stripDossierHtml(s(summaries[summaries.length - 1].summary_html)), 420)
    : '';

  const congressUrl =
    billCongress && billNum && CONGRESS_BILL_TYPE_SLUGS[billType]
      ? `https://www.congress.gov/bill/${billCongress}th-congress/${CONGRESS_BILL_TYPE_SLUGS[billType]}/${billNum}`
      : undefined;

  const tables = buildBillDiffTables(
    matchedDiffs,
    diffItems,
    actions,
    billSubjects,
    billCongressNum,
    coverageMeta
  );

  const totalChangedSections = matchedDiffs.reduce(
    (acc, d) => acc + n(d.added_count) + n(d.modified_count) + n(d.removed_count),
    0
  );

  const sponsorName = normalizeDisplayName(s(matchedBill?.sponsor_full_name));
  const sponsorBio = s(matchedBill?.sponsor_bioguide_id);
  const sessionLabel =
    Number.isInteger(billCongressNum) && billCongressNum > 0
      ? formatCongressSession(billCongressNum)
      : '';

  const diffsCoverage: CoverageState =
    coverageMeta?.diffs ??
    (matchedDiffs.length > 0
      ? { state: 'complete', count: matchedDiffs.length }
      : { state: 'confirmed_empty' });
  const changedSectionsCoverage: CoverageState =
    diffsCoverage.state === 'not_covered' || diffsCoverage.state === 'failed'
      ? diffsCoverage
      : totalChangedSections > 0
        ? { state: 'complete', count: totalChangedSections }
        : { state: 'confirmed_empty' };
  const billActionCount =
    actions.length > 0 ? Math.max(actions.length, n(matchedBill?.action_count)) : n(matchedBill?.action_count);
  const actionsCoverage: CoverageState =
    coverageMeta?.actions.state === 'not_covered' || coverageMeta?.actions.state === 'failed'
      ? billActionCount > 0
        ? { state: 'complete', count: billActionCount }
        : coverageMeta.actions
      : billActionCount > 0
        ? { state: 'complete', count: billActionCount }
        : { state: 'confirmed_empty' };

  const diffsFmt = formatCoverageStatDisplay(diffsCoverage);
  const changedFmt = formatCoverageStatDisplay(changedSectionsCoverage);
  const actionsFmt = formatCoverageStatDisplay(actionsCoverage);

  return {
    key: billId,
    archetype: 'bill-diff',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: s(matchedBill?.title) ? `${billCode}: ${clip(s(matchedBill?.title), 140)}` : billCode,
    subtitle: [
      s(matchedBill?.policy_area) || billSubjects[0] || 'Federal legislation',
      sessionLabel,
      sponsorName ? `Sponsor: ${sponsorName}` : '',
      s(matchedBill?.introduced_date)
        ? `Introduced ${formatCleanDateToken(s(matchedBill?.introduced_date))}`
        : '',
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: matchedBill ? 'congress_bills' : 'bill_subjects',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary:
      latestSummaryText ||
      (s(matchedBill?.latest_action_text)
        ? `${billCode}. Latest action (${formatCleanDateToken(s(matchedBill?.latest_action_date))}): ${s(matchedBill?.latest_action_text)}.`
        : `${billCode}${sessionLabel ? ` from the ${sessionLabel}` : ''}${billSubjects.length > 0 ? `, tagged under ${billSubjects.slice(0, 4).join(', ')}${billSubjects.length > 4 ? ` and ${billSubjects.length - 4} more subjects` : ''}` : ''}.`),
    whyItMatters:
      committees.length > 0
        ? `Referred to: ${committees.slice(0, 4).map((c) => s(c.name)).filter(Boolean).join('; ')}.`
        : '',
    externalLinks: congressUrl ? [{ label: 'Read on Congress.gov', url: congressUrl }] : [],
    identifiersHeading: 'Bill record',
    identifiers: [
      { label: 'Bill ID', value: billId, system: 'congress_gov', href: congressUrl },
      ...(sessionLabel ? [{ label: 'Congress', value: sessionLabel, system: 'plain' }] : []),
      ...(sponsorName ? [{ label: 'Sponsor', value: sponsorName, system: 'plain' }] : []),
      ...(sponsorBio ? [{ label: 'Sponsor Bioguide', value: sponsorBio, system: 'plain' }] : []),
      ...(s(matchedBill?.policy_area)
        ? [{ label: 'Policy area', value: s(matchedBill?.policy_area), system: 'plain' }]
        : []),
    ],
    stats: [
      {
        label: 'Version comparisons',
        value: diffsFmt.displayValue,
        scopeNote: diffsFmt.scopeNote,
        coverage: diffsCoverage,
        targetSectionId: matchedDiffs.length > 0 ? 'bill-version-diffs' : undefined,
        plainNote: 'Published text transitions compared section-by-section.',
        stafferNote: 'section_diffs by bill_id (row-group filtered full read).',
      },
      {
        label: 'Changed sections',
        value: changedFmt.displayValue,
        scopeNote: changedFmt.scopeNote,
        coverage: changedSectionsCoverage,
        targetSectionId: diffItems.length > 0 ? 'bill-section-changes' : undefined,
        plainNote: 'Added, modified, and removed sections across versions.',
        stafferNote: 'Sum of added/modified/removed counts from section_diffs.',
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
        : [
            {
              label: 'Cosponsors',
              value: matchedBill
                ? n(matchedBill.cosponsor_count).toLocaleString('en-US')
                : 'Not covered',
              coverage: matchedBill
                ? { state: 'complete' as const, count: n(matchedBill.cosponsor_count) }
                : { state: 'not_loaded' as const, reason: 'Bill metadata row unavailable.' },
              plainNote: 'Lawmakers signed on as cosponsors.',
              stafferNote: 'congress_bills.cosponsor_count.',
            },
          ]),
      {
        label: 'Recorded actions',
        value: actionsFmt.displayValue,
        scopeNote: actionsFmt.scopeNote,
        coverage: actionsCoverage,
        targetSectionId:
          actions.length > 0 || actionsCoverage.state === 'not_covered' || actionsCoverage.state === 'failed'
            ? 'bill-actions'
            : undefined,
        plainNote: 'Legislative actions recorded in Congress.',
        stafferNote: 'bill_actions by bill_id (row-group filtered full read).',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'congress_bills', plainRole: 'Congressional bills, sponsors, and status', filterHint: `bill_id = '${billId}'` },
      ...(billSubjects.length > 0
        ? [{ tableName: 'bill_subjects', plainRole: 'CRS legislative subject tags for this bill', filterHint: `bill_id = '${billId}'` }]
        : []),
      { tableName: 'bill_actions', plainRole: 'Legislative actions recorded for this bill', filterHint: `bill_id = '${billId}'` },
      { tableName: 'section_diffs', plainRole: 'Version-to-version bill section diff counts', filterHint: `bill_id = '${billId}'` },
      { tableName: 'section_diff_items', plainRole: 'Section-level bill text changes and dollar-amount flags', filterHint: `bill_id = '${billId}'` },
    ],
  };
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

export async function getBillPublisherSummary(
  key: string
): Promise<{ summaryText: string; coverage: CoverageState }> {
  const manifest = await getLiveManifest();
  const { keys: candidateKeys, congressNum } = extractBillCandidateKeys(key);
  const res = await readBillRowsComplete(
    manifest,
    'bill_publisher_summaries',
    candidateKeys,
    ['bill_id', 'action_date', 'action_desc', 'summary_html'],
    congressNum
  );
  const latest = selectBestBillSummary(res.rows);
  if (!latest) {
    return { summaryText: '', coverage: res.coverage };
  }
  const summaryText = clip(stripDossierHtml(s(latest.summary_html)), 420);
  return { summaryText, coverage: res.coverage };
}

export async function buildBillDiffDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const manifest = await getLiveManifest();
  const { keys: candidateKeys, congressNum } = extractBillCandidateKeys(key);

  const billCols = [
    'bill_id',
    'congress',
    'bill_type',
    'bill_number',
    'title',
    'origin_chamber',
    'latest_action_date',
    'latest_action_text',
    'introduced_date',
    'policy_area',
    'sponsor_bioguide_id',
    'sponsor_full_name',
    'cosponsor_count',
    'action_count',
    'committee_count',
  ];
  const diffCols = [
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

  // Fast row-group-filtered lookup across ALL row groups when the key looks like a bill ID
  const isBillIdLike = congressNum != null;

  let billsRows: RawDossierRow[];
  let diffsRes: { rows: RawDossierRow[]; coverage: CoverageState };
  let subjectsRes: { rows: RawDossierRow[]; coverage: CoverageState };
  let actionsRes: { rows: RawDossierRow[]; coverage: CoverageState };
  let committeesRes: { rows: RawDossierRow[]; coverage: CoverageState };
  let diffItemsRes: { rows: RawDossierRow[]; coverage: CoverageState };

  if (isBillIdLike) {
    const [bRes, dRes, sRes, aRes, cRes, diRes] = await Promise.all([
      readBillRowsComplete(manifest, 'congress_bills', candidateKeys, billCols, congressNum),
      readBillRowsComplete(manifest, 'section_diffs', candidateKeys, diffCols, congressNum),
      readBillRowsComplete(manifest, 'bill_subjects', candidateKeys, ['bill_id', 'subjects'], congressNum),
      readBillRowsComplete(
        manifest,
        'bill_actions',
        candidateKeys,
        ['bill_id', 'action_date', 'action_text', 'action_type', 'source_system_name'],
        congressNum
      ),
      readBillRowsComplete(
        manifest,
        'bill_committees',
        candidateKeys,
        ['bill_id', 'system_code', 'name', 'chamber'],
        congressNum
      ),
      readBillRowsComplete(
        manifest,
        'section_diff_items',
        candidateKeys,
        ['bill_id', 'from_version_code', 'to_version_code', 'seq', 'op', 'section_number', 'heading', 'financial_amounts_changed'],
        congressNum
      ),
    ]);
    billsRows = bRes.rows;
    diffsRes = dRes;
    subjectsRes = sRes;
    actionsRes = aRes;
    committeesRes = cRes;
    diffItemsRes = diRes;
  } else {
    const [bSlice, dSlice, sSlice] = await Promise.all([
      readCachedDossierSlice('congress_bills', billCols, 10000, false),
      readCachedDossierSlice('section_diffs', diffCols, 12000),
      readCachedDossierSlice('bill_subjects', ['bill_id', 'subjects'], 250000, false),
    ]);
    billsRows = bSlice.rows;
    diffsRes = {
      rows: dSlice.rows,
      coverage: {
        state: 'partial_sample',
        loadedRows: dSlice.rows.length,
        sourceTotalRows: dSlice.totalRows,
        matchedInSample: 0,
        reason: 'title search fallback',
      },
    };
    subjectsRes = {
      rows: sSlice.rows,
      coverage: {
        state: 'partial_sample',
        loadedRows: sSlice.rows.length,
        sourceTotalRows: sSlice.totalRows,
        matchedInSample: 0,
        reason: 'title search fallback',
      },
    };
    actionsRes = { rows: [], coverage: { state: 'not_loaded', reason: 'Pending bill ID resolution.' } };
    committeesRes = { rows: [], coverage: { state: 'not_loaded', reason: 'Pending bill ID resolution.' } };
    diffItemsRes = { rows: [], coverage: { state: 'not_loaded', reason: 'Pending bill ID resolution.' } };
  }

  const { matchedBill, matchedDiffs, matchedSubjectRow, billSubjects } = matchBillRecordAndSubjects(
    key,
    billsRows,
    diffsRes.rows,
    subjectsRes.rows
  );

  if (!matchedBill && !matchedDiffs.length && !matchedSubjectRow) return null;

  const billId = s(
    matchedBill?.bill_id || matchedDiffs[0]?.bill_id || matchedSubjectRow?.bill_id || key.trim()
  );

  if (!isBillIdLike) {
    const resolved = extractBillCandidateKeys(billId);
    const resolvedCong =
      Number(s(matchedBill?.congress)) > 0
        ? Number(s(matchedBill?.congress))
        : resolved.congressNum ?? congressNum;
    [actionsRes, committeesRes, diffItemsRes] = await Promise.all([
      readBillRowsComplete(
        manifest,
        'bill_actions',
        resolved.keys,
        ['bill_id', 'action_date', 'action_text', 'action_type', 'source_system_name'],
        resolvedCong
      ),
      readBillRowsComplete(
        manifest,
        'bill_committees',
        resolved.keys,
        ['bill_id', 'system_code', 'name', 'chamber'],
        resolvedCong
      ),
      readBillRowsComplete(
        manifest,
        'section_diff_items',
        resolved.keys,
        ['bill_id', 'from_version_code', 'to_version_code', 'seq', 'op', 'section_number', 'heading', 'financial_amounts_changed'],
        resolvedCong
      ),
    ]);
  }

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
    }
  );
}
