import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import { SITE_NAME } from '../../../data/siteName.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import {
  asNumber as n,
  asString as s,
  capitalize,
  formatOrdinal,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import { formatReadableDate } from '../../../utils/homepageFormatting.ts';
import { unnamedRecord } from '../../reportedText.ts';
import { latestCopyPerHearing } from '../../../utils/hearingCopies.ts';
import { readHearingDate } from '../../../utils/hearingDate.ts';
import { normalizeHearingTitle } from '../../../utils/displayNormalization.ts';
import { kindKey, type FiledTable, type LookupTable } from '../../core/lookupFiles.ts';
import { readFiledRows, readKeyedRows, readRowsByWord, type WordTable } from '../keyedReads.ts';
import { requireReadableSource, type RawDossierRow } from '../dossierHelpers.ts';
import { buildHearingLinkTables, resolveHearingLinks, type HearingLinks } from './hearingLinks.ts';
import { buildHearingVideos, loadHearingMeeting, type HearingMeeting } from './meetingVideos.ts';
import { readCompleteDossierTable } from '../fullTableReads.ts';
import { isUnreadCoverage } from '../reportedValues.ts';
import {
  buildSameNameChoicesDossier,
  containsAllNameWords,
  foldName,
  isNameSearch,
  nameWordKeys,
} from '../sameNameChoices.ts';

const EXCERPT_LENGTH = 2200;

/** Matches a GovInfo package ID, else every hearing with that title; part of a title only suggests. */
export function findHearingCandidates(
  hearings: RawDossierRow[],
  key: string
): { matches: RawDossierRow[]; exact: boolean } {
  const lower = key.trim().toLowerCase();
  const byId = hearings.find((h) => s(h.package_id).toLowerCase() === lower);
  if (byId) return { matches: [byId], exact: true };
  const wanted = foldName(key);
  const sameTitle = hearings.filter((h) => foldName(s(h.title)) === wanted);
  if (wanted && sameTitle.length > 0) return { matches: sameTitle, exact: true };
  return { matches: hearings.filter((h) => containsAllNameWords(s(h.title), key)), exact: false };
}

function describeChamber(raw: string): string {
  const chamber = raw.trim().toLowerCase();
  if (chamber === 'house') return 'House';
  if (chamber === 'senate') return 'Senate';
  if (chamber === 'joint') return 'Joint House and Senate';
  return 'Congressional';
}

function describeCongress(raw: unknown): string {
  return s(raw) ? `${formatOrdinal(s(raw))} Congress` : '';
}

/** "Blatt, Ms. Michele, State Superintendent" becomes "Ms. Michele Blatt, State Superintendent". */
function readableWitness(raw: string): string {
  // A few entries carry a footnote from the printed contents page before the name
  const name = raw.replace(/^.*\\\d+\\\s*/, '').trim();
  return name.replace(/^([^,]+),\s*((?:Mr|Ms|Mrs|Miss|Dr|Hon|Rev|Prof|Gen|Col|Adm)\b\.?[^,]*)(?=,|$)/, '$2 $1');
}

function listWitnesses(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.map((w) => readableWitness(s(w))).filter(Boolean) : [];
}

/** The committee as the title page names it, such as "Committee on Energy and Commerce". */
function readCommittee(body: string): string {
  const named = body.match(
    /\bBEFORE THE\s+((?:SUB|SELECT |SPECIAL |JOINT )?COMMITTEE [^_=]{4,220}?)\s+(?:U\.\s?S\. |UNITED STATES )?(?:HOUSE OF REPRESENTATIVES|SENATE|CONGRESS OF THE UNITED STATES|ONE HUNDRED)\b/
  )?.[1];
  return named ? normalizeHearingTitle(named) : '';
}

/**
 * Who held the hearing, as it reads in a sentence. The record often names only the full
 * committee, while the transcript opens "The subcommittee met".
 */
function describeHost(chamber: string, committee: string, metAsSubcommittee: boolean): string {
  const chamberWord = chamber === 'Congressional' ? '' : `${chamber} `;
  if (!committee) return `a ${chamberWord || 'congressional '}${metAsSubcommittee ? 'subcommittee' : 'committee'}`;
  const named = `the ${chamberWord}${committee}`;
  return metAsSubcommittee && !/\bsubcommittee\b/i.test(committee) ? `a subcommittee of ${named}` : named;
}

/**
 * Where the hearing itself starts. The pages before it list the printer's address and every
 * committee member, so without this sentence there is no useful excerpt to show.
 */
function skipFrontMatter(body: string): string {
  const start = body.search(/\bThe\s+(?:[Ss]ubc|[Cc]|[Tt]ask [Ff]orce|[Cc]ommission)[^.]{0,120}?\bmet\b,?\s+(?:pursuant|at\b|in\b|remotely|via\b)/);
  return start >= 0 ? body.slice(start) : '';
}

function buildWitnessTable(witnesses: string[]): DataTableSection {
  return {
    id: 'hearing-witnesses',
    title: 'Who testified',
    subtitle: 'Witnesses named in the published hearing record.',
    sourceTable: 'hearing_transcripts',
    totalMatches: witnesses.length,
    columns: [{ key: 'witness', label: 'Witness', fullWidth: true }],
    rows: witnesses.map((witness, idx) => ({ id: `witness-${idx}`, cells: { witness } })),
  };
}

/** What a page says about a transcript. The texts of all hearings together are over 600 MB. */
export function describeTranscript(row: RawDossierRow): RawDossierRow {
  // The printed text draws rules out of repeated characters, which read as noise on a page
  const body = s(row.body_text).replace(/\s*([=_*~-])\1{3,}\s*/g, ' ').trim();
  const opening = skipFrontMatter(body);
  return {
    package_id: row.package_id,
    last_modified: row.last_modified,
    word_count: body ? body.split(' ').length : 0,
    opening: opening && clip(opening, EXCERPT_LENGTH),
    named_committee: readCommittee(body),
    met_as_subcommittee: /^The [Ss]ubcommittee\b/.test(opening),
  };
}

export const TRANSCRIPTS: LookupTable = {
  table: 'hearing_transcripts',
  keyColumn: 'package_id',
  columns: ['package_id', 'last_modified', 'body_text'],
  shape: {
    columns: ['package_id', 'last_modified', 'word_count', 'opening', 'named_committee', 'met_as_subcommittee'],
    of: describeTranscript,
  },
  rowsPerFile: 20,
};

const HEARING_COLUMNS = [
  'package_id', 'congress', 'chamber', 'title', 'date_issued', 'held_date', 'jacket_number', 'witnesses',
  'last_modified', 'committee_system_codes',
];

export const HEARINGS: FiledTable = {
  table: 'hearing_transcripts',
  keyColumn: 'hearing',
  columns: HEARING_COLUMNS,
  keysOf: (row) => [s(row.package_id), kindKey('title', foldName(s(row.title)))],
};

export const HEARINGS_BY_WORD: WordTable = {
  table: 'hearing_transcripts',
  keyColumn: 'word',
  columns: ['package_id', 'congress', 'chamber', 'title', 'held_date', 'last_modified'],
  keysOf: (row) => nameWordKeys(s(row.title)),
  newestBy: 'held_date',
  mostRowsPerKey: 400,
  rowsPerFile: 60,
};

export const HEARING_COMMITTEES: FiledTable = {
  table: 'committees',
  keyColumn: 'system_code',
  columns: ['system_code', 'name', 'parent_name'],
  keysOf: (row) => [s(row.system_code)],
  rowsPerFile: 50,
};

/** The opening text, or a note that the text could not be read; nothing when there is none. */
function buildTranscriptTable(opening: string, coverage?: CoverageState): DataTableSection[] {
  const unread = isUnreadCoverage(coverage);
  if (!opening && !unread) return [];
  return [
    {
      id: 'hearing-transcript-excerpt',
      title: 'How the hearing opened',
      subtitle: 'From the official transcript, after its title pages.',
      sourceTable: 'hearing_transcripts',
      ...(unread ? { coverage } : {}),
      columns: [{ key: 'text', label: 'Transcript', fullWidth: true }],
      rows: opening ? [{ id: 'excerpt-1', cells: { text: opening } }] : [],
    },
  ];
}

export function transformHearingVideoDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  hearingRows: RawDossierRow[],
  transcriptCoverage?: CoverageState,
  links: HearingLinks = { committees: [], billIds: [] },
  meeting: HearingMeeting = { videos: [] }
): LiveArchetypeDossier | null {
  const { matches, exact } = findHearingCandidates(hearingRows, key);
  if (!exact || matches.length !== 1) return null;
  const matched = matches[0];

  const packageId = s(matched.package_id);
  const title = normalizeHearingTitle(s(matched.title)) || unnamedRecord('hearing', packageId);
  const chamber = describeChamber(s(matched.chamber));
  const congress = describeCongress(matched.congress);
  const held = readHearingDate(matched.held_date, matched.congress);
  // The source copies one date into both columns, so a wrong hearing date is a wrong issue date too
  const published = readHearingDate(matched.date_issued, matched.congress);
  const undated = !held && !published;
  const wordCount = n(matched.word_count);
  const witnesses = listWitnesses(matched.witnesses);
  const govInfoUrl = `https://www.govinfo.gov/app/details/${encodeURIComponent(packageId)}`;
  const onRecord = links.committees.find((c) => /\bsubcommittee\b/i.test(c.name)) ?? links.committees[0];
  const committee = onRecord?.name.replace(/, part of .*$/, '') || s(matched.named_committee);
  const heard =
    witnesses.length > 0
      ? `heard from ${witnesses.length.toLocaleString('en-US')} ${witnesses.length === 1 ? 'witness' : 'witnesses'}`
      : 'held this hearing';
  const host = describeHost(chamber, committee, matched.met_as_subcommittee === true);

  return {
    key: packageId,
    archetype: 'hearing-video',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title,
    subtitle: [`${chamber} hearing`, congress, held || published].filter(Boolean).join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'hearing_transcripts',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${held ? `On ${formatReadableDate(held)}, ` : ''}${held ? host : capitalize(host)} ${heard}.${witnesses.length > 0 ? '' : ` ${SITE_NAME} has no list of its witnesses.`}${undated ? ' The source gives no reliable date for it.' : ''}`,
    whyItMatters: 'The published record holds what witnesses said and what members asked.',
    videos: buildHearingVideos(meeting.videos),
    ...(meeting.eventId ? { congressEventId: meeting.eventId } : {}),
    externalLinks: [{ label: 'Read full transcript on GovInfo', url: govInfoUrl }],
    identifiersHeading: 'Hearing record',
    identifiers: [
      { label: 'GovInfo package', value: packageId, system: 'plain', href: govInfoUrl },
      ...(s(matched.congress)
        ? [{ label: 'Congress', value: formatOrdinal(s(matched.congress)), system: 'plain' }]
        : []),
    ],
    stats: [
      ...(held || published
        ? [
            {
              label: held ? 'Date held' : 'Published',
              value: formatReadableDate(held || published),
              plainNote: held ? 'Day the hearing took place.' : 'Day the transcript was published; the hearing date is not given.',
              stafferNote: held ? 'hearing_transcripts.held_date.' : 'hearing_transcripts.date_issued.',
            },
          ]
        : []),
      ...(wordCount > 0
        ? [
            {
              label: 'Transcript length',
              value: `${wordCount.toLocaleString('en-US')} words`,
              targetSectionId: 'hearing-transcript-excerpt',
              plainNote: 'Words in the published transcript, including front matter.',
              stafferNote: 'hearing_transcripts.body_text.',
            },
          ]
        : []),
      ...(witnesses.length > 0
        ? [
            {
              label: 'Witnesses',
              value: witnesses.length.toLocaleString('en-US'),
              targetSectionId: 'hearing-witnesses',
              plainNote: 'People named as witnesses.',
              stafferNote: 'hearing_transcripts.witnesses.',
            },
          ]
        : []),
    ],
    relationships: [],
    tables: [
      ...(witnesses.length > 0 ? [buildWitnessTable(witnesses)] : []),
      ...buildHearingLinkTables(links),
      ...buildTranscriptTable(s(matched.opening), transcriptCoverage),
    ],
    ddkTables: [
      {
        tableName: 'hearing_transcripts',
        plainRole: 'Official congressional hearing transcripts from GovInfo',
        filterHint: `package_id = '${packageId}'`,
      },
    ],
  };
}

/** Hearings by package ID or title. Part of a title is looked up by its words. */
async function readHearings(key: string): Promise<{ rows: RawDossierRow[]; incomplete: boolean }> {
  const found = await readFiledRows(HEARINGS, [key]);
  requireReadableSource(found, 'Congressional hearings');
  if (found.rows.length > 0) return { rows: latestCopyPerHearing(found.rows), incomplete: false };
  const sameTitle = await readFiledRows(HEARINGS, [`title:${foldName(key)}`]);
  // The newest copy of a hearing can have another title
  const copies = await readFiledRows(HEARINGS, [...new Set(sameTitle.rows.map((row) => s(row.package_id)))]);
  const hearings = latestCopyPerHearing(copies.rows);
  if (!isNameSearch(key) || findHearingCandidates(hearings, key).exact) return { rows: hearings, incomplete: false };
  const byWord = await readRowsByWord(HEARINGS_BY_WORD, nameWordKeys(key));
  requireReadableSource(byWord, 'Congressional hearings');
  return { rows: latestCopyPerHearing(byWord.rows), incomplete: byWord.incomplete };
}

export async function buildHearingVideoDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const { rows, incomplete } = await readHearings(key);
  const { matches, exact } = findHearingCandidates(rows, key);
  if (matches.length === 0) return null;
  if (!exact || matches.length > 1) {
    return buildSameNameChoicesDossier({
      spec,
      rollupMode,
      requestedName: key,
      noun: { singular: 'hearing', plural: 'hearings' },
      exactName: exact,
      incomplete,
      choices: matches
        .slice()
        .sort((a, b) => readHearingDate(b.held_date, b.congress).localeCompare(readHearingDate(a.held_date, a.congress)))
        .map((h) => ({
          key: s(h.package_id),
          name: normalizeHearingTitle(s(h.title)) || unnamedRecord('hearing', s(h.package_id)),
          detail: [
            `${describeChamber(s(h.chamber))} hearing`,
            describeCongress(h.congress),
            readHearingDate(h.held_date, h.congress) ? `held ${formatReadableDate(readHearingDate(h.held_date, h.congress))}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
        })),
      sourceTable: 'hearing_transcripts',
      sourceRole: 'Official congressional hearing transcripts from GovInfo',
    });
  }
  const packageId = s(matches[0].package_id);
  const committeeCodes = Array.isArray(matches[0].committee_system_codes) ? matches[0].committee_system_codes.map((code) => s(code)) : [];
  const [transcript, committees, billLinks, meeting] = await Promise.all([
    readKeyedRows(TRANSCRIPTS, [packageId]),
    readFiledRows(HEARING_COMMITTEES, committeeCodes),
    readCompleteDossierTable('hearing_bill_links', ['package_id', 'bill_id']),
    loadHearingMeeting(packageId),
  ]);
  return transformHearingVideoDossier(
    spec,
    packageId,
    rollupMode,
    [{ ...latestCopyPerHearing(transcript.rows)[0], ...matches[0] }],
    transcript.coverage,
    resolveHearingLinks(matches[0], committees.rows, billLinks.rows),
    meeting
  );
}
