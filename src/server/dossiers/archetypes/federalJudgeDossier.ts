import type { CoverageState } from '../../../types/coverage.ts';
import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
} from '../../../utils/civicPrimitives.ts';
import { formatCleanDateToken, formatCourtName } from '../../../utils/civicLabelFormatters.ts';
import {
  normalizeCaseName,
  normalizeDisplayName,
  normalizeJudgeLookupName,
} from '../../../utils/displayNormalization.ts';
import {
  buildCandidateMatchesDossier,
  type CandidateMatch,
} from '../dossierContext.ts';
import { readFiledRows, type KeyedRows } from '../keyedReads.ts';
import {
  linkTo,
  readWholeDossierTable,
  requireReadableSource,
  type RawDossierRow,
} from '../dossierHelpers.ts';
import { LAWSUITS_BY_JUDGE } from '../definedRecords/agencyLawsuit.ts';
import { addJudgeCareer, readJudgeCareer } from './judgeCareer.ts';
import {
  buildJudicialDisclosureStats,
  buildJudicialDisclosureTables,
  collectJudgeDisclosures,
  describeJudgeDisclosures,
  findArchiveYears,
  type ArchiveYears,
  type JudgeSliceCoverages,
} from './judgeDisclosures.ts';
import {
  birthKeyOf,
  courtListenerJudgeKey,
  findCourtPersonForFjcJudge,
  findCourtPersonMatches,
  findFjcJudgeMatches,
  findJudgesBySlug,
  fjcNameParts,
  JUDGE_SLUG,
  lastWordOf,
  parseCourtListenerJudgeKey,
  peopleOnlyInCourtListener,
} from './judgeIdentity.ts';
import {
  COURT_PEOPLE,
  FJC_APPOINTMENTS,
  FJC_JUDGES,
  FJC_SERVICE_TERMS,
  JUDGE_DISCLOSURES,
  JUDGE_GIFTS,
  JUDGE_TRIPS,
} from './judgeTables.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

function fjcDisplayName(judge: RawDossierRow): string {
  return normalizeDisplayName(
    [s(judge.first_name), s(judge.middle_name_raw), s(judge.last_name), s(judge.suffix_raw)]
      .filter(Boolean)
      .join(' ')
  );
}

function courtPersonDisplayName(person: RawDossierRow): string {
  const suffix = s(person.name_suffix);
  const roman: Record<string, string | undefined> = { '2': 'II', '3': 'III', '4': 'IV' };
  const name = normalizeDisplayName(
    [s(person.name_first), s(person.name_middle), s(person.name_last), roman[suffix] ?? suffix]
      .filter(Boolean)
      .join(' ')
  );
  return normalizeJudgeLookupName(name) || name;
}

function buildAssignedDocketsTable(
  dockets: KeyedRows | undefined
): DataTableSection[] {
  if (!dockets || dockets.rows.length === 0) return [];
  const rows = [...dockets.rows].sort((a, b) => s(b.date_filed).localeCompare(s(a.date_filed)));
  return [
    {
      id: 'judge-assigned-dockets',
      title: 'Assigned court dockets',
      subtitle: 'Federal agency and civil dockets indexed in CourtListener where the assigned judge matched unambiguously.',
      sourceTable: 'court_dockets',
      totalMatches: rows.length,
      scopeNote: 'Covers indexed CourtListener dockets only (mostly district-level administrative cases), not the judge’s full lifetime caseload.',
      coverage: dockets.coverage,
      columns: [
        { key: 'caseName', label: 'Case' },
        { key: 'docket', label: 'Docket', mono: true },
        { key: 'court', label: 'Court' },
        { key: 'filed', label: 'Filed', mono: true },
        { key: 'closed', label: 'Closed', mono: true },
      ],
      rows: rows.map((row, idx) => {
        const docketId = s(row.cl_docket_id);
        const courtId = s(row.court_id);
        return {
          id: `docket-${docketId || idx}`,
          cells: {
            caseName: normalizeCaseName(s(row.case_name)) || s(row.docket_number) || NOT_REPORTED,
            docket: s(row.docket_number) || '—',
            court: formatCourtName(s(row.court)) || courtId || '—',
            filed: formatCleanDateToken(s(row.date_filed)) || '—',
            closed: formatCleanDateToken(s(row.date_terminated)) || 'Open or not listed',
          },
          cellDestinations: {
            ...(docketId ? { caseName: linkTo('agency-lawsuit', docketId) } : {}),
            ...(courtId ? { court: linkTo('court', courtId) } : {}),
          },
          sortValues: {
            filed: s(row.date_filed),
            closed: s(row.date_terminated),
          },
        };
      }),
    },
  ];
}

export function transformCourtPeopleDossier(
  spec: ArchetypeSpec,
  rollupMode: RollupMode,
  person: RawDossierRow,
  disclosureRows: RawDossierRow[],
  tripRows: RawDossierRow[],
  giftRows: RawDossierRow[],
  coverages?: JudgeSliceCoverages,
  assignedDockets?: KeyedRows
): LiveArchetypeDossier {
  const pid = s(person.person_id);
  const name = courtPersonDisplayName(person);
  const records = collectJudgeDisclosures(pid, disclosureRows, tripRows, giftRows);
  const disclosures = describeJudgeDisclosures(records);
  const clUrl = `https://www.courtlistener.com/person/${encodeURIComponent(pid)}/${
    s(person.slug) ? `${encodeURIComponent(s(person.slug))}/` : ''
  }`;
  const birthplace = [s(person.dob_city), s(person.dob_state)].filter(Boolean).join(', ');

  return {
    key: courtListenerJudgeKey(pid),
    archetype: 'federal-judge',
    archetypeLabel: records.reports.length > 0 ? 'Federal judicial officer' : 'Judge',
    engineGroup: spec.engineGroup,
    title: name,
    subtitle: 'Judge listed by CourtListener',
    catalogSources: ['spicygov'],
    servingTable: 'court_people',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: disclosures
      ? `${name} filed ${disclosures}.`
      : `${name} is listed in the CourtListener directory of judges. No financial disclosure reports matched in CourtListener’s archive.`,
    whyItMatters: '',
    externalLinks: [{ label: 'CourtListener judge profile', url: clUrl }],
    identifiersHeading: 'Judicial record',
    identifiers: [
      { label: 'CourtListener ID', value: pid, system: 'plain', href: clUrl },
      ...(birthplace ? [{ label: 'Birthplace', value: birthplace, system: 'plain' }] : []),
    ],
    stats: buildJudicialDisclosureStats(
      records,
      coverages,
      'court_financial_disclosures by person_id.'
    ),
    relationships: [],
    tables: [
      ...buildJudicialDisclosureTables(records, coverages),
      ...buildAssignedDocketsTable(assignedDockets),
    ],
    ddkTables: [
      {
        tableName: 'court_people',
        plainRole: 'CourtListener directory of judges',
        filterHint: `person_id = ${pid}`,
      },
      {
        tableName: 'court_financial_disclosures',
        plainRole: 'Judicial financial disclosure filings',
        filterHint: `person_id = ${pid}`,
      },
      {
        tableName: 'court_financial_disclosure_reimbursements',
        plainRole: 'Disclosed judicial travel reimbursements',
      },
      ...(assignedDockets && assignedDockets.rows.length > 0
        ? [{ tableName: 'court_dockets', plainRole: 'Federal court cases assigned to this judge', filterHint: `assigned_to matches ${name}` }]
        : []),
    ],
  };
}

function describeServiceStatus(term: RawDossierRow | undefined): string {
  if (!term) return NOT_REPORTED;
  const senior = formatCleanDateToken(s(term.senior_status_date));
  const ended = formatCleanDateToken(s(term.termination_date));
  const reason = s(term.termination_reason_raw);
  if (!senior && !ended) return 'Active';
  return [
    senior ? `Senior status ${senior}` : '',
    ended ? `Ended ${ended}${reason ? ` (${reason})` : ''}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Year the judge's last seat ended, or undefined while any seat is still held. */
function getLastServiceYear(terms: RawDossierRow[], judge: RawDossierRow): number | undefined {
  const ends = terms.map((t) => Number(s(t.termination_date).slice(0, 4)) || Infinity);
  const lastEnd = ends.length > 0 ? Math.max(...ends) : Infinity;
  const died = Number(s(judge.death_year_raw).slice(0, 4)) || Infinity;
  const year = Math.min(lastEnd, died);
  return Number.isFinite(year) ? year : undefined;
}

/** The source writes "None (reassignment)" when no president made the appointment. */
const appointingPresident = (appointment: RawDossierRow | undefined): string => {
  const president = s(appointment?.appointing_president_raw);
  return /^none\b/i.test(president) ? '' : president;
};

function buildAppointmentsTable(
  appointments: RawDossierRow[],
  terms: RawDossierRow[],
  courtNames: Map<string, string>,
  coverage?: CoverageState
): DataTableSection {
  const termByOrdinal = new Map(terms.map((t) => [s(t.service_ordinal), t] as const));
  return {
    id: 'judge-appointments',
    title: 'Federal judicial appointments',
    subtitle: 'Court seats, nominating presidents, ABA ratings, and Senate confirmation records.',
    sourceTable: 'fjc_appointments',
    ...(coverage ? { coverage } : {}),
    columns: [
      { key: 'title', label: 'Judicial seat and court' },
      { key: 'president', label: 'Appointing president' },
      { key: 'nominated', label: 'Nominated', mono: true },
      { key: 'vote', label: 'Senate vote or ABA' },
      { key: 'status', label: 'Service status' },
    ],
    rows: appointments.map((a, idx) => {
      const party = s(a.appointing_president_party_raw);
      const president = appointingPresident(a);
      return {
        id: `appt-${idx}`,
        cells: {
          title:
            [s(a.appointment_title_raw), courtNames.get(s(a.court_label_id)) ?? '']
              .filter(Boolean)
              .join(', ') || 'Federal judge',
          president: president ? `${president}${party ? ` (${party})` : ''}` : '—',
          nominated: formatCleanDateToken(s(a.nomination_date)) || '—',
          vote:
            [s(a.ayes_nays_raw) || s(a.senate_vote_type_raw), s(a.aba_rating_raw)]
              .filter(Boolean)
              .join(' · ') || '—',
          status: describeServiceStatus(termByOrdinal.get(s(a.service_ordinal))),
        },
      };
    }),
  };
}

export function transformFjcJudgeDossier(
  spec: ArchetypeSpec,
  rollupMode: RollupMode,
  matched: RawDossierRow,
  apptRows: RawDossierRow[],
  termRows: RawDossierRow[],
  peopleRows: RawDossierRow[],
  discRows: RawDossierRow[],
  reimbRows: RawDossierRow[],
  giftRows: RawDossierRow[],
  coverages?: JudgeSliceCoverages,
  courtRows: RawDossierRow[] = [],
  archiveYears: ArchiveYears | undefined = findArchiveYears(discRows),
  assignedDockets?: KeyedRows
): LiveArchetypeDossier {
  const nid = s(matched.nid);
  const fullName = fjcDisplayName(matched);
  const appts = apptRows
    .filter((a) => s(a.nid) === nid)
    .sort((a, b) => n(b.service_ordinal) - n(a.service_ordinal));
  const courtNames = new Map(
    courtRows.map((c) => [s(c.court_label_id), s(c.court_name_raw)] as const)
  );
  const ownTerms = termRows.filter((t) => s(t.nid) === nid);
  const courtPerson = findCourtPersonForFjcJudge(matched, peopleRows);
  const records = collectJudgeDisclosures(
    s(courtPerson?.person_id) || undefined,
    discRows,
    reimbRows,
    giftRows,
    getLastServiceYear(ownTerms, matched),
    archiveYears
  );
  const disclosures = describeJudgeDisclosures(records);

  const latestAppt = appts[0];
  const latestTitle = [
    s(latestAppt?.appointment_title_raw),
    courtNames.get(s(latestAppt?.court_label_id)) ?? '',
  ]
    .filter(Boolean)
    .join(', ');
  const president = appointingPresident(latestAppt);
  const bioUrl = s(matched.biography_url);
  const born = s(matched.birth_year_raw);
  const died = s(matched.death_year_raw);

  return {
    key: nid,
    archetype: 'federal-judge',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: fullName,
    subtitle: [latestTitle || 'Federal judge', president ? `Appointed by ${president}` : '']
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'fjc_judges',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${fullName} has held ${appts.length.toLocaleString('en-US')} federal judicial ${appts.length === 1 ? 'seat' : 'seats'}, according to the Federal Judicial Center.${disclosures ? ` The judge filed ${disclosures}.` : ''}`,
    whyItMatters: '',
    externalLinks: bioUrl ? [{ label: 'Federal Judicial Center bio', url: bioUrl }] : [],
    identifiersHeading: 'Judicial record',
    identifiers: [
      { label: 'FJC judge ID', value: nid, system: 'plain' },
      ...(born ? [{ label: 'Born', value: born, system: 'plain' }] : []),
      ...(died ? [{ label: 'Died', value: died, system: 'plain' }] : []),
    ],
    stats: [
      {
        label: 'Judicial appointments',
        value: appts.length.toLocaleString('en-US'),
        unit: appts.length === 1 ? 'seat' : 'seats',
        targetSectionId: appts.length > 0 ? 'judge-appointments' : undefined,
        plainNote: 'Court seats recorded by the Federal Judicial Center.',
        stafferNote: 'fjc_appointments by nid.',
      },
      ...buildJudicialDisclosureStats(
        records,
        coverages,
        'court_financial_disclosures joined via court_people.fjc_id.'
      ),
    ],
    relationships: [],
    tables: [
      ...(appts.length > 0
        ? [
            buildAppointmentsTable(
              appts,
              ownTerms,
              courtNames,
              coverages?.appts
            ),
          ]
        : []),
      ...buildJudicialDisclosureTables(records, coverages),
      ...buildAssignedDocketsTable(assignedDockets),
    ],
    ddkTables: [
      { tableName: 'fjc_judges', plainRole: 'Federal Judicial Center judge biographical directory', filterHint: `nid = ${nid}` },
      { tableName: 'fjc_appointments', plainRole: 'Nominations, confirmation votes, and court seats', filterHint: `nid = ${nid}` },
      { tableName: 'court_financial_disclosure_reimbursements', plainRole: 'Disclosed judicial travel reimbursements' },
      ...(assignedDockets && assignedDockets.rows.length > 0
        ? [{ tableName: 'court_dockets', plainRole: 'Federal court cases assigned to this judge' }]
        : []),
    ],
  };
}

/** An official ID or CourtListener address name decides first; a typed name comes last. */
export function resolveJudgeKey(
  judges: RawDossierRow[],
  people: RawDossierRow[],
  disclosures: RawDossierRow[],
  key: string
): { fjcMatches: RawDossierRow[]; courtPeople: RawDossierRow[] } {
  const bySlug = findJudgesBySlug(judges, people, disclosures, key);
  if (bySlug) return bySlug;
  const fjcMatches = findFjcJudgeMatches(judges, key);
  const matchedById =
    fjcMatches.length === 1 && [s(fjcMatches[0].nid), s(fjcMatches[0].jid_raw)].includes(key.trim());
  return {
    fjcMatches,
    courtPeople: matchedById ? [] : findCourtPersonMatches(people, disclosures, key),
  };
}

/** Every judge the key could mean, across the court-history and CourtListener directories. */
export function listJudgeCandidates(
  fjcMatches: RawDossierRow[],
  courtPeople: RawDossierRow[]
): CandidateMatch[] {
  const lifespan = (judge: RawDossierRow): string => {
    const born = s(judge.birth_year_raw);
    const died = s(judge.death_year_raw);
    if (born && died) return `${born}–${died}`;
    return born ? `Born ${born}` : '';
  };
  return [
    ...fjcMatches.map((j) => ({
      key: s(j.nid),
      name: fjcDisplayName(j),
      detail: ['Federal Judicial Center record', lifespan(j)].filter(Boolean).join(' · '),
    })),
    ...courtPeople.map((p) => ({
      key: courtListenerJudgeKey(s(p.person_id)),
      name: courtPersonDisplayName(p),
      detail: [
        'CourtListener record with financial disclosures',
        [s(p.dob_city), s(p.dob_state)].filter(Boolean).join(', '),
      ]
        .filter(Boolean)
        .join(' · '),
    })),
  ];
}

/** Every row that could decide which judge a key means. */
async function readJudgeCandidates(key: string): Promise<ReturnType<typeof resolveJudgeKey>> {
  const wanted = key.trim();
  const personId = parseCourtListenerJudgeKey(wanted);
  const readPeople = async (peopleKey: string): Promise<RawDossierRow[]> => {
    const slice = await readFiledRows(COURT_PEOPLE, [peopleKey]);
    requireReadableSource(slice, 'CourtListener directory of judges');
    return slice.rows;
  };
  const readJudges = async (keys: string[]): Promise<RawDossierRow[]> => {
    const slice = await readFiledRows(FJC_JUDGES, keys);
    requireReadableSource(slice, 'Federal judge directory');
    return slice.rows;
  };
  const resolve = async (judges: RawDossierRow[], people: RawDossierRow[], filers: RawDossierRow[]) => {
    const filings = await readFiledRows(JUDGE_DISCLOSURES, filers.map((p) => s(p.person_id)));
    return resolveJudgeKey(judges, people, filings.rows, key);
  };

  if (/^\d+$/.test(wanted)) return resolve(await readJudges([wanted]), [], []);
  if (personId) {
    const people = await readPeople(`person:${personId}`);
    const mainId = s(people[0]?.is_alias_of_id);
    return resolve([], [...people, ...(mainId ? await readPeople(`person:${mainId}`) : [])], []);
  }
  const owners = JUDGE_SLUG.test(wanted.toLowerCase()) ? await readPeople(`slug:${wanted}`) : [];
  if (owners.length > 0) {
    return resolve(await readJudges(owners.map((p) => s(p.fjc_id))), owners, owners);
  }
  const lastName = `last:${lastWordOf(wanted)}`;
  const [judges, people] = await Promise.all([readJudges([lastName]), readPeople(lastName)]);
  return resolve(judges, people, peopleOnlyInCourtListener(people, wanted));
}

/** The disclosure reports of one person, and the trips and gifts that those reports list. */
async function readJudgeDisclosures(personId: string) {
  const reports = await readFiledRows(JUDGE_DISCLOSURES, [personId]);
  const reportIds = reports.rows.map((report) => s(report.financial_disclosure_id));
  const [trips, gifts] = await Promise.all([
    readFiledRows(JUDGE_TRIPS, reportIds),
    readFiledRows(JUDGE_GIFTS, reportIds),
  ]);
  const { coverage } = reports;
  return {
    reports,
    trips,
    gifts,
    coverages: {
      disc: coverage,
      // A trip or gift is found through its report, so a failed report read hides both.
      reimb: coverage.state === 'failed' ? coverage : trips.coverage,
      gifts: coverage.state === 'failed' ? coverage : gifts.coverage,
    },
  };
}

export async function buildFederalJudgeDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  // Relationship-graph IDs are resolved by the caller, which knows the ID crosswalk.
  if (/^(?:person|org):/i.test(key.trim())) return null;

  const { fjcMatches, courtPeople } = await readJudgeCandidates(key);
  if (fjcMatches.length + courtPeople.length > 1) {
    return buildCandidateMatchesDossier(
      spec,
      key.trim(),
      rollupMode,
      listJudgeCandidates(fjcMatches, courtPeople),
      'Source and dates'
    );
  }
  if (fjcMatches.length === 1) {
    const [judge] = fjcMatches;
    const nid = s(judge.nid);
    const [appts, terms, courts, people] = await Promise.all([
      readFiledRows(FJC_APPOINTMENTS, [nid]),
      readFiledRows(FJC_SERVICE_TERMS, [nid]),
      readWholeDossierTable('fjc_courts', ['court_label_id', 'court_name_raw']),
      readFiledRows(COURT_PEOPLE, [
        `fjc:${nid}`,
        `fjc:${s(judge.jid_raw)}`,
        `born:${birthKeyOf(fjcNameParts(judge).last, judge.birth_year_raw)}`,
      ]),
    ]);
    const personId = s(findCourtPersonForFjcJudge(judge, people.rows)?.person_id);
    const docketKeys = [nid, personId ? courtListenerJudgeKey(personId) : ''].filter(Boolean);
    const [{ reports, trips, gifts, coverages }, assignedDockets] = await Promise.all([
      readJudgeDisclosures(personId),
      readFiledRows(LAWSUITS_BY_JUDGE, docketKeys),
    ]);
    const dossier = transformFjcJudgeDossier(
      spec,
      rollupMode,
      judge,
      appts.rows,
      terms.rows,
      people.rows,
      reports.rows,
      trips.rows,
      gifts.rows,
      { ...coverages, appts: appts.coverage },
      courts.rows,
      reports.summary,
      assignedDockets
    );
    return personId ? addJudgeCareer(dossier, await readJudgeCareer(personId, reports.rows)) : dossier;
  }
  if (courtPeople.length === 1) {
    const pid = s(courtPeople[0].person_id);
    const [{ reports, trips, gifts, coverages }, assignedDockets] = await Promise.all([
      readJudgeDisclosures(pid),
      readFiledRows(LAWSUITS_BY_JUDGE, [courtListenerJudgeKey(pid), pid]),
    ]);
    const dossier = transformCourtPeopleDossier(
      spec,
      rollupMode,
      courtPeople[0],
      reports.rows,
      trips.rows,
      gifts.rows,
      coverages,
      assignedDockets
    );
    return addJudgeCareer(dossier, await readJudgeCareer(pid, reports.rows));
  }
  return null;
}
