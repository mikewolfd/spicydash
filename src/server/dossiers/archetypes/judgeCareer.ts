/** What a judge did and studied, from CourtListener's directory and the judge's own disclosure reports. */
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asString as s, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { buildRelatedTable } from '../definedRecords/buildDefinedRecord.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows, type KeyedRows } from '../keyedReads.ts';

const JUDGE_POSITIONS: LookupTable = {
  table: 'court_people_positions',
  keyColumn: 'person_id',
  columns: [
    'person_id', 'position_type', 'job_title', 'organization_name', 'court_id', 'date_start', 'date_granularity_start',
    'date_termination', 'date_granularity_termination', 'termination_reason', 'how_selected',
  ],
  shape: {
    columns: ['person_id', 'job', 'place', 'start', 'end', 'reason', 'chosen'],
    of: (row) => ({
      person_id: s(row.person_id),
      job: jobOf(row),
      // The build adds the court's name (see publish/lookupJoins.ts).
      place: s(row.organization_name) || s(row.court_name),
      start: dateAsKnown(row.date_start, row.date_granularity_start),
      end: dateAsKnown(row.date_termination, row.date_granularity_termination),
      reason: ENDINGS[s(row.termination_reason)] ?? '',
      chosen: SELECTIONS[s(row.how_selected)] ?? '',
    }),
  },
  onlyFromLookup: true,
};

const JUDGE_SCHOOLS: LookupTable = {
  table: 'court_people_educations',
  keyColumn: 'person_id',
  columns: ['person_id', 'degree_level', 'degree_detail', 'degree_year', 'school_id'],
  shape: {
    columns: ['person_id', 'school', 'degree', 'year'],
    of: (row) => ({ person_id: s(row.person_id), school: s(row.school_name), degree: s(row.degree_detail) || (DEGREES[s(row.degree_level)] ?? ''), year: s(row.degree_year) }),
  },
  onlyFromLookup: true,
};

const JUDGE_PARTIES: LookupTable = {
  table: 'court_people_political_affiliations',
  keyColumn: 'person_id',
  columns: ['person_id', 'political_party', 'source', 'date_start'],
};

/** A report lists every post again each year, so a judge's rows come from many files. */
const OUTSIDE_POSTS: LookupTable = {
  table: 'court_financial_disclosure_positions',
  keyColumn: 'financial_disclosure_id',
  columns: ['financial_disclosure_id', 'position', 'organization_name', 'redacted'],
  rowsPerFile: 40,
};

export const JUDGE_CAREER_LOOKUPS = [JUDGE_POSITIONS, JUDGE_SCHOOLS, JUDGE_PARTIES, OUTSIDE_POSTS];

/** CourtListener's codes for jobs. A post without a code has a title in words. */
const JOBS: Record<string, string> = {
  'act-jud': 'Acting judge', 'act-pres-jud': 'Acting presiding judge', 'act-jus': 'Acting justice', 'ass-jud': 'Associate judge',
  'ass-jus': 'Associate justice', 'ass-c-jud': 'Associate chief judge', 'ass-pres-jud': 'Associate presiding judge', jud: 'Judge', jus: 'Justice',
  'c-jud': 'Chief judge', 'c-jus': 'Chief justice', 'pres-jud': 'Presiding judge', 'pres-jus': 'Presiding justice', 'trial-jud': 'Trial judge',
  'ret-senior-jud': 'Senior judge', 'spec-jud': 'Special judge', mag: 'Magistrate judge', 'c-mag': 'Chief magistrate judge', com: 'Commissioner',
  prac: 'Lawyer in practice', prof: 'Professor', 'adj-prof': 'Adjunct professor', clerk: 'Law clerk', 'staff-atty': 'Staff attorney',
  pros: 'Prosecutor', 'pub-def': 'Public defender', da: 'District attorney', ada: 'Assistant district attorney', 'att-gen': 'Attorney general',
  'att-gen-ass': 'Assistant attorney general', legis: 'Legislator',
};

const DEGREES: Record<string, string> = {
  ba: 'Bachelor’s degree', ma: 'Master’s degree', jd: 'J.D.', llb: 'LL.B.', llm: 'LL.M.', aa: 'Associate degree', mba: 'M.B.A.', cert: 'Certificate', phd: 'Ph.D.', jsd: 'J.S.D.', md: 'M.D.',
};

const SELECTIONS: Record<string, string> = {
  a_pres: 'Appointed by the president', a_gov: 'Appointed by the governor', a_legis: 'Chosen by the legislature', a_judge: 'Appointed by judges',
  e_part: 'Elected, with party labels', e_non_part: 'Elected, without party labels', ct_trans: 'Moved from another court',
};

const ENDINGS: Record<string, string> = {
  retire_vol: 'retired', retire_mand: 'retired at the age limit', other_pos: 'left for another post', ded: 'died in office', termed_out: 'term ended',
  resign: 'resigned', lost: 'lost an election', abolished: 'court abolished', recess_not_confirmed: 'not confirmed by the Senate', bad_judge: 'removed or impeached',
};

const PARTIES: Record<string, string> = { d: 'Democratic', r: 'Republican', i: 'Independent', g: 'Green', l: 'Libertarian', f: 'Federalist', w: 'Whig', j: 'Jeffersonian Republican' };

const jobOf = (row: RawDossierRow): string => JOBS[s(row.position_type)] ?? s(row.job_title);

/** "1979-01-01" means only the year when the source says that it knows no more. */
function dateAsKnown(date: unknown, granularity: unknown): string {
  const day = formatIsoDate(date);
  return s(granularity) === '%Y' ? day.slice(0, 4) : s(granularity) === '%Y-%m' ? day.slice(0, 7) : day;
}

const yearsOf = (row: RawDossierRow): string => {
  const [from, to] = [s(row.start).slice(0, 4), s(row.end).slice(0, 4)];
  if (!from && !to) return '';
  if (!to) return `From ${from}`;
  return !from ? `Until ${to}` : from === to ? from : `${from} to ${to}`;
};

/** Scans of old reports turn some lines into noise, so only posts that begin with a known word count. */
const POST = /^(?:(?:co-?|vice[- ]|honorary |emeritus |past |former )?(?:director|member|board|president|chair|partner|professor|advis|secretary|treasurer|officer|governor|fellow|editor|lecturer|instructor|adjunct|council|of counsel|trustee,? board))/i;
const FAMILY = /\b(?:trusts?|estate|family|custod)/i;

/** One line for each post outside the court, with the years of the reports that list it. */
export function listOutsidePosts(rows: RawDossierRow[], reports: RawDossierRow[]): RawDossierRow[] {
  const yearOfReport = new Map(reports.map((report) => [s(report.financial_disclosure_id), s(report.year)]));
  const posts = new Map<string, { post: string; organization: string; years: string[] }>();
  for (const row of rows) {
    const [post, organization] = [row.position, row.organization_name].map((text) => s(text).replace(/\s+/g, ' ').trim());
    const year = yearOfReport.get(s(row.financial_disclosure_id));
    if (!year || !organization || row.redacted === true || !POST.test(post) || FAMILY.test(organization)) continue;
    const key = organization.toLowerCase().replace(/[^a-z0-9]/g, '');
    const known = posts.get(key);
    if (known) known.years.push(year);
    else posts.set(key, { post, organization, years: [year] });
  }
  return [...posts.values()]
    .map(({ post, organization, years }) => {
      const [first, last] = [years.reduce((a, b) => (b < a ? b : a)), years.reduce((a, b) => (b > a ? b : a))];
      return { post, organization: normalizeDisplayName(organization), last, years: first === last ? first : `${first} to ${last}` };
    })
    .sort((a, b) => b.last.localeCompare(a.last));
}

export interface JudgeCareer {
  jobs: KeyedRows;
  schools: KeyedRows;
  parties: KeyedRows;
  posts: KeyedRows;
}

/** The person's number at CourtListener, and the disclosure reports that we have. */
export async function readJudgeCareer(personId: string, reports: RawDossierRow[]): Promise<JudgeCareer> {
  const [jobs, schools, parties, posts] = await Promise.all([
    readKeyedRows(JUDGE_POSITIONS, [personId]),
    readKeyedRows(JUDGE_SCHOOLS, [personId]),
    readKeyedRows(JUDGE_PARTIES, [personId]),
    readKeyedRows(OUTSIDE_POSTS, reports.map((report) => s(report.financial_disclosure_id))),
  ]);
  return { jobs, schools, parties, posts: { ...posts, rows: listOutsidePosts(posts.rows, reports) } };
}

function buildCareerTables({ jobs, schools, posts }: JudgeCareer): DataTableSection[] {
  const newestFirst = [...jobs.rows].filter((row) => s(row.job)).sort((a, b) => s(b.start).localeCompare(s(a.start)));
  return [
    ...buildRelatedTable({
      id: 'judge-career',
      title: 'Career',
      subtitle: 'Work on and off the bench, newest first, as CourtListener lists it.',
      fields: [
        { key: 'job', label: 'Job', value: 'job' },
        { key: 'place', label: 'Court or employer', value: 'place' },
        { key: 'years', label: 'Years', value: yearsOf },
        { key: 'how', label: 'How it began and ended', value: (row) => [s(row.chosen), s(row.reason)].filter(Boolean).join(', ') },
      ],
    }, JUDGE_POSITIONS.table, { ...jobs, rows: newestFirst }),
    ...buildRelatedTable({
      id: 'judge-education',
      title: 'Education',
      subtitle: 'Degrees that CourtListener lists.',
      fields: [
        { key: 'school', label: 'School', value: 'school' },
        { key: 'degree', label: 'Degree', value: 'degree' },
        { key: 'year', label: 'Year', value: 'year' },
      ],
    }, JUDGE_SCHOOLS.table, { ...schools, rows: schools.rows.filter((row) => s(row.school)) }),
    ...buildRelatedTable({
      id: 'judge-outside-posts',
      title: 'Posts outside the court',
      subtitle: 'Boards, teaching and other posts that the judge named in financial disclosure reports.',
      scopeNote: () => 'Family trusts and estates are left out, and so are lines that the scan of a report made unreadable.',
      fields: [
        { key: 'organization', label: 'Organization', value: 'organization' },
        { key: 'post', label: 'Post', value: 'post' },
        { key: 'years', label: 'In reports for', value: 'years' },
      ],
    }, OUTSIDE_POSTS.table, posts),
  ];
}

/** The party of the president who appointed a judge isn't the judge's own, so it isn't given as such. */
const ownPartyOf = ({ parties }: JudgeCareer): string =>
  [...new Set(parties.rows.filter((row) => s(row.source) !== 'a').map((row) => PARTIES[s(row.political_party)]).filter(Boolean))].join(', ');

/** Puts the career after the seats and before the disclosure reports. */
export function addJudgeCareer(dossier: LiveArchetypeDossier, career: JudgeCareer): LiveArchetypeDossier {
  const seats = dossier.tables.filter((table) => table.id === 'judge-appointments');
  const party = ownPartyOf(career);
  return {
    ...dossier,
    identifiers: [...dossier.identifiers, ...(party ? [{ label: 'Party', value: party, system: 'plain' as const }] : [])],
    tables: [...seats, ...buildCareerTables(career), ...dossier.tables.filter((table) => !seats.includes(table))],
    ddkTables: [
      ...dossier.ddkTables,
      { tableName: JUDGE_POSITIONS.table, plainRole: 'Jobs of judges' },
      { tableName: JUDGE_SCHOOLS.table, plainRole: 'Degrees of judges' },
      { tableName: JUDGE_PARTIES.table, plainRole: 'Party affiliations of judges' },
      { tableName: OUTSIDE_POSTS.table, plainRole: 'Posts outside the court in disclosure reports' },
    ],
  };
}
