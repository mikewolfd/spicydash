import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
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
} from '../../../utils/civicLabelFormatters.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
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

function billDiffOpPriority(op: string): number {
  const o = op.toLowerCase();
  if (o === 'modified') return 0;
  if (o === 'added') return 1;
  if (o === 'removed') return 2;
  return 3;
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
    ? Array.from(new Set((matchedSubjectRow!.subjects as unknown[]).map((x) => s(x)).filter(Boolean))).sort()
    : [];

  return { matchedBill, matchedDiffs, matchedSubjectRow, billSubjects };
}

export function buildBillDiffTables(
  matchedDiffs: RawDossierRow[],
  diffItems: RawDossierRow[],
  actions: RawDossierRow[],
  billSubjects: string[],
  billCongressNum: number
): DataTableSection[] {
  const tables: DataTableSection[] = [];

  if (matchedDiffs.length > 0) {
    tables.push({
      id: 'bill-version-diffs',
      title: 'Legislative Version Comparisons',
      subtitle: 'Section-level additions, revisions, and deletions between published versions of this bill.',
      sourceTable: 'section_diffs',
      columns: [
        { key: 'transition', label: 'Version Transition' },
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
    tables.push({
      id: 'bill-section-changes',
      title: 'Changed Bill Sections',
      subtitle: 'Individual sections added, modified, or removed between versions, flagging dollar-amount changes.',
      sourceTable: 'section_diff_items',
      columns: [
        { key: 'sec', label: 'Section', mono: true },
        { key: 'op', label: 'Change' },
        { key: 'heading', label: 'Section Heading' },
        { key: 'dollars', label: 'Dollar Change' },
      ],
      rows: diffItems.slice(0, 80).map((it, idx) => {
        const rawSec = s(it.section_number);
        const seqNum = n(it.seq);
        const secLabel = rawSec || (seqNum === 0 ? 'Intro / General' : `Sec. ${seqNum}`);
        const rawOp = s(it.op).toLowerCase();
        const opLabel = rawOp ? rawOp.charAt(0).toUpperCase() + rawOp.slice(1) : 'Modified';
        return {
          id: `sdi-${idx}`,
          cells: {
            sec: secLabel,
            op: opLabel,
            heading: clip(s(it.heading) || '—', 140),
            dollars: it.financial_amounts_changed ? 'Funding / dollar amount changed' : '—',
          },
        };
      }),
    });
  }

  if (actions.length > 0) {
    tables.push({
      id: 'bill-actions',
      title: 'Congressional Actions Timeline',
      subtitle: 'Official legislative milestones recorded for this bill.',
      sourceTable: 'bill_actions',
      columns: [
        { key: 'date', label: 'Date', mono: true },
        { key: 'type', label: 'Type' },
        { key: 'action', label: 'Action' },
      ],
      rows: actions.slice(0, 60).map((a, idx) => ({
        id: `ba-${idx}`,
        cells: {
          date: formatCleanDateToken(s(a.action_date)) || '—',
          type: s(a.action_type) || s(a.source_system_name) || '—',
          action: clip(s(a.action_text), 180),
        },
      })),
    });
  }

  if (billSubjects.length > 0) {
    tables.push({
      id: 'bill-subjects',
      title: 'Congressional Research Service (CRS) Subjects',
      subtitle: 'Official legislative policy subjects assigned to this bill. Select any subject to explore all legislation and federal glossary definitions for that topic.',
      sourceTable: 'bill_subjects',
      columns: [
        { key: 'subject', label: 'Legislative Subject' },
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
            insightId: 'insight-bill-diffs',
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
  diffItemRows: RawDossierRow[]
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

  const summaries = summaryRows.filter((x) => s(x.bill_id).toLowerCase() === billId.toLowerCase());
  const actions = actionRows
    .filter((x) => s(x.bill_id).toLowerCase() === billId.toLowerCase())
    .sort((a, b) => s(b.action_date).localeCompare(s(a.action_date)));
  const committees = committeeRows.filter((x) => s(x.bill_id).toLowerCase() === billId.toLowerCase());
  const diffItems = diffItemRows
    .filter((x) => s(x.bill_id).toLowerCase() === billId.toLowerCase())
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

  const tables = buildBillDiffTables(matchedDiffs, diffItems, actions, billSubjects, billCongressNum);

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

  return {
    key: billId,
    archetype: 'bill-diff',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: s(matchedBill?.title) ? `${billCode}: ${clip(s(matchedBill?.title), 140)}` : billCode,
    subtitle: [
      s(matchedBill?.policy_area) || billSubjects[0] || 'Federal Legislation',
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
        ? `${billCode} — Latest action (${formatCleanDateToken(s(matchedBill?.latest_action_date))}): ${s(matchedBill?.latest_action_text)}.`
        : `${billCode}${sessionLabel ? ` from the ${sessionLabel}` : ''}${billSubjects.length > 0 ? `, tagged under ${billSubjects.slice(0, 4).join(', ')}${billSubjects.length > 4 ? ` and ${billSubjects.length - 4} more subjects` : ''}` : ''}.`),
    whyItMatters:
      committees.length > 0
        ? `Referred to: ${committees.slice(0, 4).map((c) => s(c.name)).filter(Boolean).join('; ')}.`
        : '',
    externalLinks: congressUrl ? [{ label: 'Read on Congress.gov', url: congressUrl }] : [],
    identifiersHeading: 'Bill Record',
    identifiers: [
      { label: 'Bill ID', value: billId, system: 'congress_gov', href: congressUrl },
      ...(sessionLabel ? [{ label: 'Congress', value: sessionLabel, system: 'plain' }] : []),
      ...(sponsorName ? [{ label: 'Sponsor', value: sponsorName, system: 'plain' }] : []),
      ...(sponsorBio ? [{ label: 'Sponsor Bioguide', value: sponsorBio, system: 'plain' }] : []),
      ...(s(matchedBill?.policy_area)
        ? [{ label: 'Policy Area', value: s(matchedBill?.policy_area), system: 'plain' }]
        : []),
    ],
    stats: [
      {
        label: 'Version comparisons',
        value: matchedDiffs.length.toLocaleString('en-US'),
        targetSectionId: matchedDiffs.length > 0 ? 'bill-version-diffs' : undefined,
        plainNote: 'Published text transitions compared section-by-section.',
        stafferNote: 'section_diffs by bill_id.',
      },
      {
        label: 'Changed sections',
        value: totalChangedSections.toLocaleString('en-US'),
        targetSectionId: diffItems.length > 0 ? 'bill-section-changes' : undefined,
        plainNote: 'Added, modified, and removed sections across versions.',
        stafferNote: 'Sum of added/modified/removed counts.',
      },
      ...(billSubjects.length > 0
        ? [
            {
              label: 'Policy subjects',
              value: billSubjects.length.toLocaleString('en-US'),
              targetSectionId: 'bill-subjects',
              plainNote: 'CRS legislative subject tags mapped to this bill.',
              stafferNote: 'bill_subjects by bill_id.',
            },
          ]
        : [
            {
              label: 'Cosponsors',
              value: n(matchedBill?.cosponsor_count).toLocaleString('en-US'),
              plainNote: 'Lawmakers signed on as cosponsors.',
              stafferNote: 'congress_bills.cosponsor_count.',
            },
          ]),
      {
        label: 'Recorded actions',
        value: Math.max(actions.length, n(matchedBill?.action_count)).toLocaleString('en-US'),
        targetSectionId: actions.length > 0 ? 'bill-actions' : undefined,
        plainNote: 'Legislative actions recorded in Congress.',
        stafferNote: 'congress_bills.action_count / bill_actions.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'congress_bills', plainRole: 'Congressional bills, sponsors, and status', filterHint: `bill_id = '${billId}'` },
      ...(billSubjects.length > 0
        ? [{ tableName: 'bill_subjects', plainRole: 'CRS legislative subject tags for this bill', filterHint: `bill_id = '${billId}'` }]
        : []),
      { tableName: 'section_diffs', plainRole: 'Version-to-version bill section diff counts', filterHint: `bill_id = '${billId}'` },
      { tableName: 'section_diff_items', plainRole: 'Section-level bill text changes and dollar-amount flags', filterHint: `bill_id = '${billId}'` },
    ],
  };
}

export async function buildBillDiffDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [billsSlice, diffsSlice, subjectsSlice] = await Promise.all([
    readCachedDossierSlice(
      'congress_bills',
      [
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
      ],
      10000,
      false
    ),
    readCachedDossierSlice(
      'section_diffs',
      [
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
      ],
      12000
    ),
    readCachedDossierSlice('bill_subjects', ['bill_id', 'subjects'], 250000, false),
  ]);

  const { matchedBill, matchedDiffs, matchedSubjectRow, billSubjects } = matchBillRecordAndSubjects(
    key,
    billsSlice.rows,
    diffsSlice.rows,
    subjectsSlice.rows
  );

  if (!matchedBill && !matchedDiffs.length && !matchedSubjectRow) return null;

  const billId = s(matchedBill?.bill_id || matchedDiffs[0]?.bill_id || matchedSubjectRow?.bill_id || key.trim());

  const [summariesSlice, actionsSlice, committeesSlice, diffItemsSlice] = await Promise.all([
    readCachedDossierSlice('bill_publisher_summaries', ['bill_id', 'action_date', 'action_desc', 'summary_html'], 6000, true),
    readCachedDossierSlice('bill_actions', ['bill_id', 'action_date', 'action_text', 'action_type', 'source_system_name'], 8000, true),
    readCachedDossierSlice('bill_committees', ['bill_id', 'system_code', 'name', 'chamber'], 8000, true),
    readCachedDossierSlice(
      'section_diff_items',
      ['bill_id', 'from_version_code', 'to_version_code', 'seq', 'op', 'section_number', 'heading', 'financial_amounts_changed'],
      10000,
      true
    ),
  ]);

  return transformBillDiffDossier(
    spec,
    rollupMode,
    billId,
    matchedBill,
    matchedDiffs,
    billSubjects,
    summariesSlice.rows,
    actionsSlice.rows,
    committeesSlice.rows,
    diffItemsSlice.rows
  );
}
