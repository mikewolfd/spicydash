import type { EntityArchetypeId } from '../types/navigation.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import type { GraphEdgeRecord } from '../types/graph.ts';
import { getRecordTypeLabel } from '../data/recordTypeLabels.ts';
import { US_STATE_BY_ABBR } from './districtParser.ts';
import {
  completeStat,
  countNoun,
  courtPeople,
  counterpartNames,
  describeNames,
  edgesForRole,
  isRecordChooser,
  isReportedValue,
  joinPhrases,
  relationshipsAreComplete,
  roleTotal,
  tableTotal,
  withThe,
} from './dossierFacts.ts';
import { formatReadableDate } from './homepageFormatting.ts';
import {
  formatRecordDate,
  isCurrentRole,
  type SelfSide,
} from './relationshipGrouping.ts';

const ISO_DATE = /^(?:17|18|19|20)\d{2}-\d{2}-\d{2}$/;

/** A readable date for ISO input; other published date text passes through unchanged. */
function readableDate(raw?: string | null): string | null {
  const text = raw?.trim();
  if (!text || !isReportedValue(text)) return null;
  return ISO_DATE.test(text) ? formatReadableDate(text) : text;
}

function findIdentifier(dossier: LiveArchetypeDossier, labelPattern: RegExp): string | null {
  const val = dossier.identifiers.find((id) => labelPattern.test(id.label))?.value.trim();
  return val && isReportedValue(val) ? val : null;
}

function firstRow(dossier: LiveArchetypeDossier, tableId: string): Record<string, string> | null {
  return dossier.tables.find((t) => t.id === tableId)?.rows[0]?.cells ?? null;
}

function findKeyValueRow(dossier: LiveArchetypeDossier, tableId: string, field: RegExp): string | null {
  const row = dossier.tables
    .find((t) => t.id === tableId)
    ?.rows.find((r) => field.test(r.cells.field ?? ''));
  const val = row?.cells.value?.trim();
  return val && isReportedValue(val) ? val : null;
}

function splitSubtitle(dossier: LiveArchetypeDossier): string[] {
  return dossier.subtitle.split(/\s*·\s*/).map((p) => p.trim()).filter(Boolean);
}

function stripProfileWord(raw: string): string {
  return raw.replace(/\s+profile$/i, '').trim();
}

function truncateClause(raw: string, maxLen: number): string {
  const clean = raw.trim().replace(/\s+/g, ' ').replace(/\.+$/, '');
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

/** "CA" or "CA-11" becomes "California". Unknown codes are shown as published. */
function stateName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return US_STATE_BY_ABBR[raw.trim().slice(0, 2).toUpperCase()]?.name ?? raw.trim();
}

function listedHere(items: Array<string | null>): string {
  const joined = joinPhrases(items);
  return joined ? ` This site lists ${joined}.` : '';
}

function asOfDate(dossier: LiveArchetypeDossier): string | null {
  const typed = dossier.staleData?.asOf ?? dossier.asOfDate;
  if (typed) return readableDate(typed);
  for (const stat of dossier.stats) {
    const m = stat.scopeNote?.match(/\bas of\s+([A-Za-z]+\s+\d{1,2},\s+\d{4}|\d{4}-\d{2}-\d{2})/i);
    if (m) return readableDate(m[1]);
  }
  return null;
}

/** Links are sorted newest first by the server, so the latest one is on the page if any is. */
function latestStart(rels: GraphEdgeRecord[]): string | null {
  const latest = rels.reduce((max, r) => (r.validFrom && r.validFrom > max ? r.validFrom : max), '');
  return latest || null;
}

function onDate(iso: string): string {
  const text = formatRecordDate(iso);
  return /^\d{4}$/.test(text) ? `in ${text}` : `on ${text}`;
}

interface RoleSentence {
  type: string;
  side: SelfSide;
  plural: string;
  /** What several links to the same name are, e.g. "6 nominations". */
  records: string;
  /** Names are public bodies, which usually read better with "the". */
  publicBodies?: boolean;
  text: (names: string, many: boolean) => string;
}

/** What each kind of link says about the profile, in the order worth telling. */
const ROLE_SENTENCES: RoleSentence[] = [
  { type: 'ultimate_parent', side: 'object', plural: 'companies', records: 'ownership records', text: (n) => `Listed as the parent company of ${n}` },
  { type: 'ultimate_parent', side: 'subject', plural: 'companies', records: 'ownership records', text: (n) => `Its parent company is listed as ${n}` },
  { type: 'judge_of', side: 'subject', publicBodies: true, plural: 'courts', records: 'terms', text: (n) => `Served as a judge at ${n}` },
  { type: 'appointed_to', side: 'subject', publicBodies: true, plural: 'bodies', records: 'nominations', text: (n, many) => `Nominated by the President to ${many ? 'posts' : 'a post'} at ${n}` },
  { type: 'testified_representing', side: 'subject', publicBodies: true, plural: 'organizations', records: 'appearances', text: (n) => `Testified before Congress for ${n}` },
  { type: 'former_official_of', side: 'subject', publicBodies: true, plural: 'offices', records: 'filings', text: (n) => `Lobbying filings disclose past government work at ${n}` },
  { type: 'director_of', side: 'subject', plural: 'companies', records: 'filings', text: (n) => `SEC filings name this filer as a board director of ${n}` },
  { type: 'officer_of', side: 'subject', plural: 'companies', records: 'filings', text: (n) => `SEC filings name this filer as an officer of ${n}` },
  { type: 'ten_percent_owner_of', side: 'subject', plural: 'companies', records: 'filings', text: (n) => `Reported owning 10% or more of ${n}` },
  { type: 'ten_percent_owner_of', side: 'object', plural: 'shareholders', records: 'filings', text: (n) => `SEC filings report 10% or larger stakes held by ${n}` },
  { type: 'director_of', side: 'object', plural: 'directors', records: 'filings', text: (n) => `SEC filings report board seats held by ${n}` },
  { type: 'principal_campaign_committee', side: 'subject', plural: 'committees', records: 'filings', text: (n) => `Main campaign committee on file: ${n}` },
  { type: 'principal_campaign_committee', side: 'object', plural: 'candidates', records: 'filings', text: (n) => `Main campaign committee for ${n}` },
  { type: 'leadership_pac_sponsor', side: 'object', plural: 'sponsors', records: 'filings', text: (n) => `Leadership PAC sponsored by ${n}` },
  { type: 'connected_organization', side: 'subject', plural: 'organizations', records: 'filings', text: (n) => `Its FEC filings connect it to ${n}` },
  { type: 'connected_organization', side: 'object', plural: 'political committees', records: 'filings', text: (n) => `FEC filings connect it to ${n}` },
];

/** Up to two sentences naming who the profile is linked to, and how. */
function relationshipSentences(dossier: LiveArchetypeDossier): string {
  const complete = relationshipsAreComplete(dossier);
  const sentences: string[] = [];
  for (const role of ROLE_SENTENCES) {
    const edges = edgesForRole(dossier, role.type, role.side);
    const names = counterpartNames(edges, role.side);
    if (names.length === 0) continue;
    // Several registrations or filings can share one name, so say how many records there are.
    const records =
      complete && edges.length > names.length
        ? ` (${edges.length.toLocaleString('en-US')} ${role.records})`
        : '';
    const described = describeNames(
      role.publicBodies ? names.map(withThe) : names,
      role.plural,
      complete
    );
    sentences.push(` ${role.text(described, names.length > 1)}${records}.`);
    if (sentences.length === 2) break;
  }
  if (sentences.length > 0) return sentences.join('');
  const linked = countNoun(completeStat(dossier.stats, /linked records/i), 'linked public record');
  return listedHere([linked]);
}

const DISTRICT_PREFIXES: Record<string, string> = {
  N: 'Northern District of',
  S: 'Southern District of',
  E: 'Eastern District of',
  W: 'Western District of',
  C: 'Central District of',
  M: 'Middle District of',
};

/** "N.D. Illinois" and "D. N.D." both start or end in "N.D.", so only the front is a district. */
function expandCourtDistrict(raw: string): string {
  const text = raw.replace(/\s+/g, ' ').trim().replace(/([a-z])\.$/, '$1');
  const match = text.match(/^(?:([NSEWCM])\.\s?)?D\.\s*(\S.*)$/);
  if (!match) return text;
  const [, side, rest] = match;
  const abbreviation = /^(?:[A-Z]\.\s?){2}$/.test(rest) ? rest.replace(/[^A-Z]/g, '') : '';
  const place = US_STATE_BY_ABBR[abbreviation]?.name ?? rest;
  if (!side && /^District of /.test(place)) return place;
  return `${side ? DISTRICT_PREFIXES[side] : 'District of'} ${place}`;
}

function describeCourtKind(title: string): string {
  if (/bankruptcy\s+court/i.test(title)) return 'Federal bankruptcy court';
  if (/court\s+of\s+appeals/i.test(title)) return 'Federal appeals court';
  if (/district\s+court/i.test(title)) return 'Federal district court';
  return /supreme\s+court/i.test(title) ? 'Supreme court' : 'Court';
}

function buildCourtAtAGlance(d: LiveArchetypeDossier): string {
  const comma = d.title.indexOf(',');
  const place = comma >= 0
    ? expandCourtDistrict(d.title.slice(comma + 1))
    : stateName(findIdentifier(d, /^state$/i));
  const head = `${describeCourtKind(d.title)}${place ? ` (${place})` : ''}`;
  const asOf = asOfDate(d);
  const asOfClause = asOf ? `, as of ${asOf}` : '';

  const complete = relationshipsAreComplete(d);
  const shown = d.relationships.length.toLocaleString('en-US');
  const total = completeStat(d.stats, /linked records/i) ?? (complete ? shown : null);
  const linkedRecords = countNoun(total, 'linked record') ?? 'linked records';

  const { service, judges, otherNominees } = courtPeople(d);
  const testimony = d.relationships.filter((r) => r.relationshipType === 'testified_representing');

  if (judges + otherNominees > 0) {
    const serving = new Set(service.filter(isCurrentRole).map((r) => r.subjectId || r.subjectLabel)).size;
    const latest = latestStart(service);
    const detail = [
      serving > 0 ? `${serving.toLocaleString('en-US')} currently serving` : null,
      latest ? `latest appointment ${formatRecordDate(latest)}` : null,
    ].filter(Boolean).join(', ');
    const judgeCount = countNoun(judges, 'federal judge');
    const people = joinPhrases([
      judgeCount && detail ? `${judgeCount} (${detail})` : judgeCount,
      countNoun(otherNominees, judges > 0 ? 'other nominee' : 'nominee'),
      countNoun(testimony.length, 'congressional testimony appearance'),
    ]);
    const scope = complete ? `across ${linkedRecords}` : `among the ${shown} newest of its ${linkedRecords}`;
    const sources = joinPhrases([
      judges > 0 ? 'Federal Judicial Center' : null,
      otherNominees > 0 ? 'Senate nominations' : null,
      testimony.length > 0 ? 'congressional hearings' : null,
    ]);
    return `${head}. Links ${people} ${scope} (${sources}${asOfClause}).`;
  }

  if (testimony.length > 0) return `${head}.${testimonySentence(d, asOfClause)}`;
  if (d.relationships.length > 0 || isReportedValue(total)) {
    const latest = latestStart(d.relationships);
    return `${head}. ${linkedRecords.charAt(0).toUpperCase()}${linkedRecords.slice(1)} on file${latest ? `, the newest dated ${formatRecordDate(latest)}` : ''}${asOf ? ` (as of ${asOf})` : ''}.`;
  }
  return `${head}. No judges or cases are linked to it here${asOf ? ` (as of ${asOf})` : ''}.`;
}

/** Every count comes from the server total, or from a list known to hold every link. */
function testimonySentence(d: LiveArchetypeDossier, asOfClause: string): string {
  const testimony = edgesForRole(d, 'testified_representing', 'object');
  const complete = relationshipsAreComplete(d);
  const total =
    completeStat(d.stats, /testimony/i) ??
    (complete ? testimony.length.toLocaleString('en-US') : null);
  const witnesses = new Set(testimony.map((r) => r.subjectId || r.subjectLabel)).size;
  const latest = latestStart(testimony);
  const others = d.relationships.length - testimony.length;
  return (
    ` Representatives testified before Congress${total ? ` ${countNoun(total, 'time')}` : ''}` +
    (complete && witnesses > 1 ? ` (${witnesses.toLocaleString('en-US')} distinct witnesses)` : '') +
    (latest ? `, most recently ${onDate(latest)}` : '') +
    (complete && others > 0 ? `, alongside ${countNoun(others, 'other linked record')}` : '') +
    ` (Congressional hearings${asOfClause}).`
  );
}

function buildHospitalResearchAtAGlance(d: LiveArchetypeDossier): string {
  const ccn = findIdentifier(d, /ccn/i);
  if (ccn) {
    // Only the server's sentence can say which fiscal year the reported figures cover.
    const reported = d.plainSummary.trim();
    return `Medicare-certified hospital (CMS CCN ${ccn}).${reported ? ` ${reported}` : ''}`;
  }
  const label = stripProfileWord(d.archetypeLabel);
  const recordClass = label && !/^(?:hospital(?:\s+or|\s*\/)\s*research center|universit(?:y|ies), hospitals?,? (?:and|or) research centers?)$/i.test(label)
    ? label
    : 'Education or health organization';
  const state = stateName(findIdentifier(d, /^state$/i));
  const head = `${recordClass}${state ? ` (${state})` : ''}`;
  const asOf = asOfDate(d);
  if (edgesForRole(d, 'testified_representing', 'object').length > 0) {
    return `${head}.${testimonySentence(d, asOf ? `, as of ${asOf}` : '')}`;
  }
  const facts = relationshipSentences(d);
  return facts
    ? `${head}.${facts}`
    : `${head}. No testimony or lobbying records are linked to it here${asOf ? ` (as of ${asOf})` : ''}.`;
}

function buildPersonAtAGlance(d: LiveArchetypeDossier, fallbackLabel: string): string {
  return `${stripProfileWord(d.archetypeLabel || fallbackLabel)}.${relationshipSentences(d)}`;
}

function buildJudgeAtAGlance(d: LiveArchetypeDossier): string {
  const service = edgesForRole(d, 'judge_of', 'subject');
  const nominations = edgesForRole(d, 'appointed_to', 'subject');
  const current = service.find(isCurrentRole);
  const court = (current ?? service[0] ?? nominations[0])?.objectLabel.trim();
  const appointments = d.tables.find((t) => t.id === 'judge-appointments');
  const latest = appointments?.rows[0]?.cells;
  const president = latest?.president?.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const by = president && isReportedValue(president) ? ` by ${president}` : '';

  const seats = completeStat(d.stats, /judicial appointment/i);
  const confirmed = service[0]?.validFrom ?? nominations[0]?.validFrom;
  const year = confirmed?.match(/^\d{4}/)?.[0];
  let appointment = '';
  if (seats === '1') appointment = ` Appointed to 1 seat${year ? ` in ${year}` : ''}${by}.`;
  else if (seats) appointment = ` Appointed to ${seats} seats${by ? `, most recently${by}` : ''}.`;
  else if (by) appointment = ` Appointed${by}.`;

  // A judge with senior status is no longer "current" but may still hear cases.
  const head = court
    ? service.length > 0 && !current ? `Served as a federal judge at ${withThe(court)}` : `Federal judge, ${court}`
    : 'Federal judge';
  return `${head}.${appointment}${listedHere([
    countNoun(completeStat(d.stats, /financial disclosure/i), 'financial disclosure'),
    countNoun(completeStat(d.stats, /travel reimbursement/i), 'trip paid for by others', 'trips paid for by others'),
    countNoun(completeStat(d.stats, /disclosed gifts/i), 'disclosed gift'),
  ])}`;
}

function buildAgencyAtAGlance(d: LiveArchetypeDossier): string {
  const abbr = splitSubtitle(d).find((p) => /^[A-Z0-9-]{2,10}$/.test(p));
  const parent = findIdentifier(d, /parent department/i);
  const meta = [abbr, parent ? `within ${parent}` : null].filter(Boolean).join(', ');
  // A count from a table that was only partly read is not the agency's total.
  const total = (label: RegExp, tableId: string) => {
    const tbl = d.tables.find((t) => t.id === tableId);
    return tbl && tableTotal(tbl) === null ? null : completeStat(d.stats, label);
  };
  const orders = countNoun(total(/executive orders/i, 'agency-executive-orders'), 'executive order');
  const records = [
    countNoun(total(/oira/i, 'agency-oira-rules'), 'OIRA rule review'),
    countNoun(total(/gao/i, 'agency-gao-recommendations'), 'GAO recommendation'),
    orders ? `${orders} naming it` : null,
  ];
  const links = countNoun(
    completeStat(d.stats, /relationship records|linked records/i),
    'link to people and organizations',
    'links to people and organizations'
  );
  return `${stripProfileWord(d.archetypeLabel || 'Federal agency')}${meta ? ` (${meta})` : ''}.${listedHere(
    records.filter(Boolean).length < 2 ? [...records, links] : records
  )}`;
}

function buildCommitteeAtAGlance(d: LiveArchetypeDossier): string {
  const parts = splitSubtitle(d);
  const chamber = findIdentifier(d, /chamber/i);
  const kind = parts.find((p) => /(?:senate|house|joint)\s+committee/i.test(p))
    || (chamber ? `${chamber} committee` : 'Congressional committee');
  const historical = /historical|former|abolished|inactive/i.test(findIdentifier(d, /^status$/i) ?? '')
    || parts.some((p) => /^historical$/i.test(p));
  const code = findIdentifier(d, /committee code/i) || parts.find((p) => /^[A-Z][A-Z0-9]{4,9}$/.test(p));
  const parent = findIdentifier(d, /parent committee/i);

  const names = d.tables.find((t) => t.id === 'committee-names')?.rows.map((r) => r.cells) ?? [];
  const starts = names.map((n) => n.start ?? '').sort();
  const ends = names.map((n) => n.end ?? '').sort();
  const datesKnown = names.length > 0 && [...starts, ...ends].every((x) => ISO_DATE.test(x));
  const span = historical && datesKnown
    ? `, active ${starts[0].slice(0, 4)}–${ends[ends.length - 1].slice(0, 4)}`
    : '';
  const officialName = names[0]?.name && names[0].name.toLowerCase() !== d.title.toLowerCase()
    ? ` under the official name ${names[0].name}`
    : '';

  const head = historical ? `Historical ${/^(?:senate|house)/i.test(kind) ? kind : kind.toLowerCase()}` : kind;
  const lead = `${head}${code ? ` (committee code ${code})` : ''}${parent ? ` under ${parent}` : ''}${span}${historical ? officialName : ''}.`;
  const members = countNoun(roleTotal(d, 'committee_member:current') ?? completeStat(d.stats, /current members/i), 'current member');
  const former = completeStat(d.stats, /former officials/i);
  const facts = [
    members ? ` It has ${members}.` : '',
    former ? ` ${countNoun(former, 'lobbying disclosure reports', 'lobbying disclosures report')} past work there.` : '',
  ].join('');
  const linked = listedHere([countNoun(completeStat(d.stats, /linked records/i), 'linked public record')]);
  return `${lead}${facts || linked || ' No people or organizations are linked to it here.'}`;
}

function buildBillAtAGlance(d: LiveArchetypeDossier): string {
  const parts = splitSubtitle(d);
  const congress = parts.find((p) => /\b\d+(?:st|nd|rd|th)\s+congress\b/i.test(p));
  const sponsor = parts.find((p) => /^sponsor:/i.test(p))?.replace(/^sponsor:\s*/i, '').trim();
  const introduced = readableDate(parts.find((p) => /^introduced\b/i.test(p))?.replace(/^introduced\s*/i, ''));
  const lead = [
    congress ? `Bill in the ${congress}` : 'Congressional bill',
    sponsor ? `sponsored by ${sponsor}` : null,
    introduced ? `introduced ${introduced}` : null,
  ].filter(Boolean).join(', ');
  const action = firstRow(d, 'bill-actions');
  const actionDate = readableDate(action?.date);
  const latest = action?.action
    ? ` Latest action${actionDate ? ` (${actionDate})` : ''}: ${truncateClause(action.action, 140)}.`
    : '';
  // "Changed sections" adds up overlapping comparisons, so it is not a count of sections.
  return `${lead}.${latest}${listedHere([
    countNoun(completeStat(d.stats, /version comparison/i), 'comparison between its versions', 'comparisons between its versions'),
    countNoun(completeStat(d.stats, /recorded action/i), 'action in Congress', 'actions in Congress'),
  ])}`;
}

function buildCourtCaseAtAGlance(d: LiveArchetypeDossier): string {
  const decided = readableDate(findKeyValueRow(d, 'case-details', /decision date/i));
  const chief = findKeyValueRow(d, 'case-details', /chief justice/i);
  const cite = findKeyValueRow(d, 'case-details', /citation/i) || findIdentifier(d, /citation/i);
  const votes = completeStat(d.stats, /vote split/i) || findKeyValueRow(d, 'case-details', /vote split/i);
  const split = votes && !votes.includes('?') ? votes : null;
  // "Maintained" only means no change was recorded, not that the Court reaffirmed a precedent.
  const altered = /altered/i.test(completeStat(d.stats, /precedent|earlier rulings/i) ?? '');
  if (decided || split || cite || chief) {
    return `U.S. Supreme Court ruling${decided ? ` decided ${decided}` : ''}${split ? ` by a ${split} vote` : ''}${chief ? ` during the ${chief} Court` : ''}${cite ? ` (${cite})` : ''}${altered ? ', altering prior Supreme Court precedent' : ''}.`;
  }
  const sub = splitSubtitle(d).join(', ');
  return sub ? `Court case (${sub}).` : 'Court case.';
}

function buildTopicOrDrugAtAGlance(d: LiveArchetypeDossier): string {
  const spending = completeStat(d.stats, /medicare part d spending/i);
  if (spending) {
    const year = completeStat(d.stats, /benefit year|reporting year/i);
    const maker = completeStat(d.stats, /manufacturer/i);
    return `Prescription drug. Medicare Part D spending was ${spending}${year ? ` in ${year}` : ''}${maker && maker.toLowerCase() !== 'overall' ? `, reported under ${maker}` : ''}.`;
  }
  const classes = countNoun(completeStat(d.stats, /classification/i), 'official classification');
  const terms = countNoun(completeStat(d.stats, /related term/i), 'related term');
  // The bill archive is partial, so its count is a floor.
  const bills = countNoun(completeStat(d.stats, /bills and resolutions/i), 'bill');
  const facts = listedHere([classes, bills ? `at least ${bills} tagged with it` : null, terms]);
  return `Federal policy subject${facts ? '.' : ' in the public records index.'}${facts}`;
}

type ProfileSummaryBuilder = (dossier: LiveArchetypeDossier) => string;

/**
 * Types without an entry open with the sentence their server builder writes, which sees
 * every matched row and knows the years each figure covers.
 */
const PROFILE_SUMMARY_TEMPLATES: Partial<Record<EntityArchetypeId, ProfileSummaryBuilder>> = {
  'federal-judge': buildJudgeAtAGlance,
  'executive-official': (d) => buildPersonAtAGlance(d, 'Executive branch official'),
  'lobbyist-witness': (d) => buildPersonAtAGlance(d, 'Lobbyist or congressional witness'),
  'corporate-insider': (d) => buildPersonAtAGlance(d, 'Corporate officer, director, or major shareholder'),
  court: buildCourtAtAGlance,
  'corporate-family': (d) => {
    const label = [d.archetypeLabel, splitSubtitle(d)[0] ?? '']
      .map(stripProfileWord)
      .find((l) => l && !/^(?:company and parent group|org:|urn:)/i.test(l));
    const state = stateName(findIdentifier(d, /^state$/i));
    const testified = edgesForRole(d, 'testified_representing', 'object').length > 0;
    const asOf = asOfDate(d);
    return `${label ?? 'Organization'}${state ? ` (${state})` : ''}.${
      testified ? testimonySentence(d, asOf ? `, as of ${asOf}` : '') : relationshipSentences(d)
    }`;
  },
  'hospital-research': buildHospitalResearchAtAGlance,
  'federal-agency': buildAgencyAtAGlance,
  'foreign-principal': (d) => {
    const country = findIdentifier(d, /country/i);
    const isCountryPage = country?.toLowerCase() === d.title.toLowerCase();
    const agents = countNoun(completeStat(d.stats, /u\.s\. registrant/i), 'U.S. agent');
    const head = `${isCountryPage ? 'Foreign clients' : 'Foreign client'}${country ? ` based in ${country}` : ''}`;
    return `${head}${agents ? `, represented now or in the past by ${agents} registered` : ' of agents registered'} under the Foreign Agents Registration Act.${listedHere([
      countNoun(completeStat(d.stats, /fara registration/i), 'registration'),
      countNoun(completeStat(d.stats, /doj filings/i), 'Justice Department filing'),
    ])}`;
  },
  'congressional-committee': buildCommitteeAtAGlance,
  'bill-diff': buildBillAtAGlance,
  'federal-rule': (d) => {
    const parts = splitSubtitle(d);
    const agency = findIdentifier(d, /^agency$/i) || parts[0];
    const rin = findIdentifier(d, /rin/i) || parts.find((p) => /^RIN\b/i.test(p))?.replace(/^RIN\s+/i, '');
    const review = firstRow(d, 'rule-oira-reviews');
    const stage = findIdentifier(d, /latest stage/i) || review?.stage;
    const received = readableDate(review?.received);
    return `Federal rule${agency ? ` from ${withThe(agency)}` : ''}${rin ? ` (RIN ${rin})` : ''}${stage ? ` at the ${stage} stage` : ''}${received ? `, last sent for White House review ${received}` : ''}.${listedHere([
      countNoun(completeStat(d.stats, /oira review/i), 'White House review'),
      countNoun(completeStat(d.stats, /stakeholder meeting/i), 'meeting with outside groups', 'meetings with outside groups'),
    ])}`;
  },
  'executive-order': (d) => {
    const eoNum = findIdentifier(d, /^executive order$/i)?.replace(/^EO\s+/i, '');
    const president = findIdentifier(d, /issuing president/i)?.replace(/^President\s+/i, '');
    const signed = readableDate(findIdentifier(d, /^signed$/i));
    const published = readableDate(findIdentifier(d, /^published$/i));
    const cites = countNoun(d.documentContent?.citedStatutes.length, 'statute');
    return `Presidential executive order${eoNum ? ` (EO ${eoNum})` : ''}${signed ? ` signed ${signed}` : ''}${president ? ` by President ${president}` : ''}${published ? ` and published ${published}` : ''}.${cites ? ` Its text cites ${cites}.` : ''}`;
  },
  'court-case': buildCourtCaseAtAGlance,
  'atlas-concept': buildTopicOrDrugAtAGlance,
};

/**
 * Plain-language summary for each profile type (CL-UX-1 P1, P2). Leads with what the
 * record is, then the few facts worth knowing. Counts are whole counts or left out.
 */
export function buildProfileAtAGlance(dossier: LiveArchetypeDossier): string {
  const describesOneRecord = !dossier.notFound && !isRecordChooser(dossier);
  const builder = describesOneRecord ? PROFILE_SUMMARY_TEMPLATES[dossier.archetype] : undefined;
  if (builder) return builder(dossier);
  const written = dossier.plainSummary.trim();
  if (written) return written;
  const noun = getRecordTypeLabel(dossier.archetype, 1);
  return `${noun.charAt(0).toUpperCase()}${noun.slice(1)}.`;
}
