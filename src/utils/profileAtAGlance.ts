import { countOf, joinNames } from './joinNames.ts';
import { capitalize } from './civicPrimitives.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import type { GraphEdgeRecord } from '../types/graph.ts';
import { getRecordTypeLabel } from '../data/recordTypeLabels.ts';
import { SITE_NAME } from '../data/siteName.ts';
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
  withThe,
} from './dossierFacts.ts';
import { formatReadableDate } from './homepageFormatting.ts';
import { formatRecordDate, latestDatedLink } from './recordDates.ts';
import { endSentence, readableMember, readerProse } from './readerText.ts';
import { isCurrentRole, type SelfSide } from './relationshipGrouping.ts';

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

/** Links are sorted newest first by the server, so the latest one is on the page if any is. */
function latestStart(rels: GraphEdgeRecord[]): string | null {
  const latest = latestDatedLink(rels);
  return latest ? formatRecordDate(latest.validFrom ?? '', latest.datePrecision) : null;
}

function onDate(text: string): string {
  return /^(?:[A-Z][a-z]{2} )?\d{4}$/.test(text) ? `in ${text}` : `on ${text}`;
}

interface RoleSentence {
  type: string;
  side: SelfSide;
  plural: string;
  /** What several links to the same name are, e.g. "6 nominations". */
  records: string;
  /** Names are public bodies, which usually read better with "the". */
  publicBodies?: boolean;
  /** `it` is the profile's name, or a short later mention of it. */
  text: (it: string, names: string, many: boolean) => string;
}

/** What each kind of link says about the profile, in the order worth telling. */
const ROLE_SENTENCES: RoleSentence[] = [
  { type: 'ultimate_parent', side: 'object', plural: 'companies', records: 'ownership records', text: (it, n) => `Federal records name ${it} as the parent company of ${n}` },
  { type: 'ultimate_parent', side: 'subject', plural: 'companies', records: 'ownership records', text: (it, n) => `${it} lists ${n} as its parent company` },
  { type: 'judge_of', side: 'subject', publicBodies: true, plural: 'courts', records: 'terms', text: (it, n) => `${it} served as a judge at ${n}` },
  { type: 'appointed_to', side: 'subject', publicBodies: true, plural: 'bodies', records: 'records', text: (it, n, many) => `${it} was nominated or appointed to ${many ? 'posts' : 'a post'} at ${n}` },
  { type: 'testified_representing', side: 'subject', publicBodies: true, plural: 'organizations', records: 'appearances', text: (it, n) => `${it} testified before Congress for ${n}` },
  { type: 'former_official_of', side: 'subject', publicBodies: true, plural: 'offices', records: 'filings', text: (it, n) => `Lobbying filings say ${it === it.toLowerCase() ? it : it.replace(/^This /, 'this ')} once worked at ${n}` },
  { type: 'director_of', side: 'subject', plural: 'companies', records: 'filings', text: (it, n) => `${it} is or was a board director of ${n}, according to SEC filings` },
  { type: 'officer_of', side: 'subject', plural: 'companies', records: 'filings', text: (it, n) => `${it} is or was an officer of ${n}, according to SEC filings` },
  { type: 'ten_percent_owner_of', side: 'subject', plural: 'companies', records: 'filings', text: (it, n) => `${it} reported owning more than 10% of ${n}` },
  { type: 'ten_percent_owner_of', side: 'object', plural: 'shareholders', records: 'filings', text: (it, n, many) => `${n} ${many ? 'have each' : 'has'} reported owning more than 10% of ${it}` },
  { type: 'director_of', side: 'object', plural: 'directors', records: 'filings', text: (it, n) => `SEC filings list ${n} on the board of ${it}` },
  { type: 'principal_campaign_committee', side: 'subject', plural: 'committees', records: 'filings', text: (it, n) => `${it} has raised campaign money through ${n}` },
  { type: 'principal_campaign_committee', side: 'object', plural: 'candidates', records: 'filings', text: (it, n) => `${it} is the main campaign committee for ${n}` },
  { type: 'leadership_pac_sponsor', side: 'object', plural: 'sponsors', records: 'filings', text: (it, n) => `${it} is a leadership PAC sponsored by ${n}` },
  { type: 'connected_organization', side: 'subject', plural: 'organizations', records: 'filings', text: (it, n) => `${it} told the Federal Election Commission it is connected to ${n}` },
  { type: 'connected_organization', side: 'object', plural: 'political committees', records: 'filings', text: (it, n) => `Federal election filings connect ${it} to ${n}` },
];

/** How a sentence after the first one names the profile again. */
function laterMention(dossier: LiveArchetypeDossier): string {
  if (dossier.archetype === 'pac-committee') return 'the committee';
  return /^(?:member-of-congress|federal-judge|executive-official|lobbyist-witness|corporate-insider)$/.test(dossier.archetype)
    ? 'this person'
    : 'the organization';
}

/** Up to two sentences naming who the profile is linked to, and how. */
function relationshipSentences(dossier: LiveArchetypeDossier, alreadyNamed = false): string[] {
  const complete = relationshipsAreComplete(dossier);
  const sentences: string[] = [];
  for (const role of ROLE_SENTENCES) {
    const edges = edgesForRole(dossier, role.type, role.side)
      // Funds file as directors of companies where one of their people sits on the board.
      .filter((e) => role.type !== 'director_of' || role.side === 'subject' || e.subjectKind === 'person');
    const names = counterpartNames(edges, role.side);
    if (names.length === 0) continue;
    // Several registrations or filings can share one name, so say how many records there are.
    const records =
      complete && edges.length > names.length
        ? ` (${edges.length.toLocaleString('en-US')} ${role.records})`
        : '';
    const latest = role.type === 'testified_representing' ? latestStart(edges) : null;
    const described = describeNames(
      role.publicBodies ? names.map(withThe) : names,
      role.plural,
      complete
    );
    const it = alreadyNamed || sentences.length > 0 ? laterMention(dossier) : dossier.title.trim();
    const recency = latest ? `${edges.length > 1 ? ', most recently' : ''} ${onDate(latest)}` : '';
    sentences.push(endSentence(capitalize(`${role.text(it, described, names.length > 1)}${records}${recency}`)));
    if (sentences.length === 2) break;
  }
  return sentences;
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
  if (/bankruptcy\s+court/i.test(title)) return 'federal bankruptcy court';
  if (/court\s+of\s+appeals/i.test(title)) return 'federal appeals court';
  if (/district\s+court/i.test(title)) return 'federal district court';
  return 'court';
}

function buildCourtAtAGlance(d: LiveArchetypeDossier): string {
  const comma = d.title.indexOf(',');
  const place = comma >= 0
    ? expandCourtDistrict(d.title.slice(comma + 1))
    : stateName(findIdentifier(d, /^state$/i));
  const name = withThe(d.title.trim().replace(/([a-z]{3})\.$/, '$1'));
  const complete = relationshipsAreComplete(d);
  const { service, judges, otherNominees } = courtPeople(d);

  if (judges > 0) {
    const serving = new Set(service.filter(isCurrentRole).map((r) => r.subjectId || r.subjectLabel)).size;
    const latest = latestStart(service);
    const isHighest = /^supreme court of the united states$/i.test(d.title.trim());
    const sitting = countNoun(serving, isHighest ? 'justice' : 'judge');
    if (!complete) {
      const shown = d.relationships.length.toLocaleString('en-US');
      return `Of the ${shown} newest records on ${name}, ${countNoun(judges, 'names a judge', 'name judges')}${sitting ? `, ${serving.toLocaleString('en-US')} of them now serving` : ''}.`;
    }
    const newest = latest ? ` The newest was appointed ${onDate(latest)}.` : '';
    const nominees = countNoun(otherNominees, 'other person was', 'other people were');
    return [
      sitting ? `${capitalize(name)} has ${sitting} now serving.` : `${capitalize(name)} has no judge listed as now serving.`,
      ` ${SITE_NAME} has records on ${countNoun(judges, isHighest ? 'justice' : 'judge')}${sitting ? ' in all, past and present' : ' from its past'}.${newest}`,
      nominees ? ` ${nominees} nominated but ${otherNominees === 1 ? 'has' : 'have'} no recorded service.` : '',
    ].join('');
  }
  const head = `${capitalize(name)} is a ${describeCourtKind(d.title)}${place ? ` for the ${place}`.replace('for the District of Columbia', 'in the District of Columbia') : ''}.`;
  const nominees = countNoun(otherNominees, 'person', 'people');
  if (nominees) return `${head} ${nominees} ${otherNominees === 1 ? 'was' : 'were'} nominated to it.`;
  if (edgesForRole(d, 'testified_representing', 'object').length > 0) return `${head} ${testimonySentence(d)}`;
  return complete ? `${head} ${SITE_NAME} has no records on its judges or cases.` : head;
}

/** Every count comes from the server total, or from a list known to hold every link. */
function testimonySentence(d: LiveArchetypeDossier): string {
  const testimony = edgesForRole(d, 'testified_representing', 'object');
  const complete = relationshipsAreComplete(d);
  const total =
    completeStat(d.stats, /testimony/i) ??
    (complete ? testimony.length.toLocaleString('en-US') : null);
  const witnesses = new Set(testimony.map((r) => r.subjectId || r.subjectLabel)).size;
  const latest = latestStart(testimony);
  const who = complete && witnesses > 0 ? countNoun(witnesses, 'person', 'people') : 'People';
  const once = total === '1';
  const times = total && !once && total !== witnesses.toLocaleString('en-US') ? ` ${total} times` : '';
  const recency = latest ? `${once ? '' : ', most recently'} ${onDate(latest)}` : '';
  return `${who} testified before Congress for ${withThe(d.title.trim())}${times}${recency}.`;
}

/** What an organization is, by the list it was found in, as the end of "Pfizer Inc. ...". */
const ORGANIZATION_KINDS: Array<[label: RegExp, says: string]> = [
  [/^SEC registrant$/i, 'files reports with the Securities and Exchange Commission (SEC)'],
  [/^SAM\.gov registrant$/i, 'is registered on SAM.gov to do business with the federal government'],
  [/^Tax-exempt organization/i, 'is a tax-exempt organization registered with the IRS'],
  [/^FDIC insured/i, 'is a bank insured by the FDIC'],
  [/^Lobbying firm/i, 'is registered as a lobbying firm'],
  [/^Lobbying client/i, 'is named as a client in lobbying filings'],
];

function organizationSentence(d: LiveArchetypeDossier): string {
  const label = [d.archetypeLabel, splitSubtitle(d)[0] ?? '']
    .map(stripProfileWord)
    .find((l) => l && !/^(?:company and parent group|org:|urn:|(?:hospital|universit)\S*,?.*research center)/i.test(l));
  const state = stateName(findIdentifier(d, /^state$/i));
  const known = ORGANIZATION_KINDS.find(([pattern]) => label && pattern.test(label));
  const noun = label?.replace(/^(?!FEC|IRS|SEC|FDIC)./, (c) => c.toLowerCase());
  const says = known?.[1] ?? (noun ? `is ${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}` : 'is an organization named in public records');
  const place = !state ? '' : known ? `. Its address is in ${withDistrictArticle(state)}` : ` in ${withDistrictArticle(state)}`;
  return endSentence(`${d.title.trim()} ${says}${place}`);
}

function withDistrictArticle(state: string): string {
  return /^District of/.test(state) ? `the ${state}` : state;
}

function awardsSentence(d: LiveArchetypeDossier): string | null {
  const awards = completeStat(d.stats, /^federal awards$/i);
  return awards ? `It was awarded ${awards} in federal contracts, grants and other aid over the past 12 months.` : null;
}

/** What the company says it spent to influence the government, which its registrations do not tell. */
function ownLobbyingSentence(d: LiveArchetypeDossier): string | null {
  const spent = d.stats.find(({ label }) => label === 'Spent on lobbying');
  return spent?.periodLabel ? `${d.title.trim()} reported spending ${spent.value} on lobbying in ${spent.periodLabel}.` : null;
}

function buildOrganizationAtAGlance(d: LiveArchetypeDossier): string {
  const testified = edgesForRole(d, 'testified_representing', 'object').length > 0;
  const facts = [
    awardsSentence(d),
    testified ? testimonySentence(d) : null,
    ...(testified ? [] : relationshipSentences(d, true)),
  ].filter(Boolean);
  const lobbying = ownLobbyingSentence(d);
  // What the organization is matters most when nothing else is known about it.
  return [lobbying, organizationSentence(d), ...facts.slice(0, 2)].filter(Boolean).join(' ');
}

function buildHospitalResearchAtAGlance(d: LiveArchetypeDossier): string {
  const ccn = findIdentifier(d, /ccn/i);
  if (ccn) {
    // Only the server's sentence can say which fiscal year the reported figures cover.
    return d.plainSummary.trim() || `${d.title.trim()} is a hospital certified by Medicare.`;
  }
  return buildOrganizationAtAGlance(d);
}

const TOP_POST = /^(?:(?:deputy |under )?secretary|attorney general|administrator|director|commissioner|chair(?:man|woman|person)?|ambassador)\b/i;

/** "Secretary of the Treasury; vice Jacob Lew · PN26 (115th Congress)" names the post first. */
function nominatedPosts(d: LiveArchetypeDossier): string[] {
  const posts = edgesForRole(d, 'appointed_to', 'subject')
    .map((e) => (e.roleDetail ?? '').split(/;| · |, for (?:a|the) (?:term|remainder)/)[0].replace(/^(?:of [^,]+, )?to be (?:an? |the )?/i, '').trim())
    .filter((post) => /^[A-Z][^|]{3,110}$/.test(post) && !/^PN\d/.test(post));
  // Several come with one job: a Treasury Secretary is also a governor of development banks.
  return [...new Set(posts)].sort((a, b) => Number(TOP_POST.test(b)) - Number(TOP_POST.test(a)));
}

function buildOfficialAtAGlance(d: LiveArchetypeDossier): string {
  const [first, ...others] = nominatedPosts(d);
  if (!first) return buildPersonAtAGlance(d);
  const more = countNoun(others.length, 'other post');
  // The government's list of appointees marks the staff jobs that never go to the Senate
  const isStaffJob = edgesForRole(d, 'appointed_to', 'subject')
    .some(({ roleDetail, postCode }) => postCode && postCode !== 'PAS' && roleDetail?.includes(first));
  return `${d.title.trim()} was ${isStaffJob ? 'appointed' : 'nominated by the President to be'} ${first.replace(/^Member\b/, 'a member')}${more ? `. These records also name ${more}` : ''}.`;
}

function buildPersonAtAGlance(d: LiveArchetypeDossier): string {
  const facts = relationshipSentences(d);
  if (facts.length > 0) return facts.join(' ');
  if (d.archetype === 'corporate-insider') {
    return `${d.title.trim()} is named in reports to the SEC as a company insider, such as a director or officer. The SEC puts surnames first.`;
  }
  const label = stripProfileWord(d.archetypeLabel || '').toLowerCase();
  return `${d.title.trim()} is listed${label ? ` as ${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}` : ''} in public records.`;
}

function buildMemberAtAGlance(d: LiveArchetypeDossier): string {
  const parts = splitSubtitle(d);
  const party = findIdentifier(d, /^party$/i) ?? parts.find((p) => /^(?:democrat|republican|independent|libertarian)/i.test(p));
  const inSenate = parts.some((p) => /senat/i.test(p));
  const place = findIdentifier(d, /^state$/i) ?? parts.find((p) => /^[A-Z]{2}(?:-\d+)?$/.test(p));
  const span = findIdentifier(d, /service span/i) ?? completeStat(d.stats, /^terms served$/i);
  const since = parts.find((p) => /^serving since \d{4}/i.test(p))?.match(/\d{4}/)?.[0];
  const spans = findIdentifier(d, /service span/i) ?? d.stats.find((s) => /^terms served$/i.test(s.label))?.scopeNote ?? '';
  const years = spans.match(/^(\d{4})\b.*[–-]\s*(present|\d{4})$/i);
  const state = stateName(place);
  if (!state || !(years || since || span)) return d.plainSummary.trim();
  const serving = years ? /present/i.test(years[2]) : Boolean(since);
  const noun = party ? party.replace(/^Independent$/, 'independent').replace(/^Democratic$/, 'Democrat') : null;
  const who = noun ? `, ${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun},` : '';
  const chamber = inSenate ? 'Senate' : 'House';
  if (d.congressNote) return `${d.title.trim()}${who} last represented ${state} in the ${chamber}. ${d.congressNote}`;
  // The span covers both chambers, so it is a time in Congress and not in the present chamber.
  if (serving) return `${d.title.trim()}${who} represents ${state} in the ${chamber} and first joined Congress in ${years?.[1] ?? since}.`;
  if (years && spans.includes(',')) return `${d.title.trim()}${who} served in Congress in ${joinNames(spans.split(', '))}, most recently representing ${state} in the ${chamber}.`;
  return years
    ? `${d.title.trim()}${who} served in Congress from ${years[1]} to ${years[2]}, most recently representing ${state} in the ${chamber}.`
    : d.plainSummary.trim();
}

function buildJudgeAtAGlance(d: LiveArchetypeDossier): string {
  const service = edgesForRole(d, 'judge_of', 'subject');
  const nominations = edgesForRole(d, 'appointed_to', 'subject');
  const current = service.find(isCurrentRole);
  const court = (current ?? service[0] ?? nominations[0])?.objectLabel.trim();
  const latest = d.tables.find((t) => t.id === 'judge-appointments')?.rows[0]?.cells;
  const president = latest?.president?.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const by = president && isReportedValue(president) ? ` appointed by ${president}` : '';
  const isJustice = /^supreme court of the united states$/i.test(court ?? '');

  // A judge with senior status is no longer "current" but may still hear cases.
  let role = 'is a federal judge';
  if (court && (current || service.length === 0)) role = isJustice ? 'is a Supreme Court justice' : `is a judge on ${withThe(court)}`;
  else if (court) role = isJustice ? 'served as a Supreme Court justice' : `has served as a judge on ${withThe(court)}`;
  const listed = joinPhrases([
    countNoun(completeStat(d.stats, /travel reimbursement/i), 'trip paid for by others', 'trips paid for by others'),
    countNoun(completeStat(d.stats, /disclosed gifts/i), 'gift'),
  ]);
  const reports = countNoun(completeStat(d.stats, /financial disclosure/i), 'financial report');
  const disclosures = listed
    ? ` The financial reports on ${SITE_NAME} list ${listed}.`
    : reports ? ` ${SITE_NAME} has ${reports}, with no gifts or paid trips listed.` : '';
  return `${d.title.trim()} ${role}${by}.${disclosures}`;
}

function buildCommitteeAtAGlance(d: LiveArchetypeDossier): string {
  const parts = splitSubtitle(d);
  const chamber = findIdentifier(d, /chamber/i)
    ?? parts.map((p) => p.match(/^(senate|house|joint)\s+committee/i)?.[1]).find(Boolean)
    ?? null;
  const historical = /historical|former|abolished|inactive/i.test(findIdentifier(d, /^status$/i) ?? '')
    || parts.some((p) => /^historical$/i.test(p));
  const parent = findIdentifier(d, /parent committee/i)?.replace(/\s*\([A-Z0-9]+\)\s*$/, '');
  const listedName = d.title.trim().replace(/^the\s+/i, '');
  // Old committees are listed by subject alone: "Commerce and Manufactures"
  const ownName = /\b(?:sub)?committee|commission|caucus|council|office|panel|task force\b/i.test(listedName)
    ? listedName
    : `${parent ? 'Subcommittee' : 'Committee'} on ${listedName}`;
  const prefix = chamber && !new RegExp(`^${chamber}\\b`, 'i').test(ownName) ? `${chamber} ` : '';
  const name = parent ? `The ${ownName} of the ${prefix}${parent}` : `The ${prefix}${ownName}`;

  const names = d.tables.find((t) => t.id === 'committee-names')?.rows.map((r) => r.cells) ?? [];
  const starts = names.map((n) => n.start ?? '').sort();
  const ends = names.map((n) => n.end ?? '').sort();
  const datesKnown = names.length > 0 && [...starts, ...ends].every((x) => ISO_DATE.test(x));
  const seatStat = d.stats.find((s) => s.filterRole === 'committee_member:current');
  const fullOldMatch = seatStat?.label.match(/\bin the (\d+(?:st|nd|rd|th) Congress)\b/i);
  const partialOldMatch = seatStat?.label.match(/\(includes (\d+(?:st|nd|rd|th) Congress)\)/i);
  const members = countNoun(
    seatStat?.value ?? roleTotal(d, 'committee_member:current') ?? completeStat(d.stats, /current members/i),
    'member'
  );
  const former = countNoun(completeStat(d.stats, /former officials/i), 'entry reports', 'entries report');
  const lead = historical
    ? `${name} no longer exists${datesKnown ? `. It was active from ${starts[0].slice(0, 4)} to ${ends[ends.length - 1].slice(0, 4)}` : ''}.`
    : fullOldMatch && members
      ? `${name} had ${members} in the ${fullOldMatch[1]}. ${SITE_NAME} does not have the new Congress’s committees yet.`
      : partialOldMatch && members
        ? `${name} lists ${members}, some still from the ${partialOldMatch[1]} because not all committees have updated yet.`
        : members ? `${name} has ${members}.` : `${name} is active. We have no list of its members.`;
  return `${lead}${former ? ` In lobbying filings, ${former} past work there.` : ''}`;
}

/** "Became Public Law No: 119-21." gives "119-21". */
function enactedLawNumber(action: string | undefined): string | null {
  return action?.match(/\bBecame (?:Public|Private) Law No:?\s*(\d+-\d+)/i)?.[1] ?? null;
}

function buildBillAtAGlance(d: LiveArchetypeDossier): string {
  const parts = splitSubtitle(d);
  const sponsorText = parts.find((p) => /^sponsor:/i.test(p))?.replace(/^sponsor:\s*/i, '').trim();
  const sponsor = sponsorText ? readableMember(sponsorText) : null;
  const introduced = readableDate(parts.find((p) => /^introduced\b/i.test(p))?.replace(/^introduced\s*/i, ''));
  const action = firstRow(d, 'bill-actions');
  const actionDate = readableDate(action?.date);
  const law = enactedLawNumber(action?.action);

  const who = sponsor?.includes(', a') ? `${sponsor},` : sponsor;
  const introduction = who
    ? `${who} introduced ${law ? 'it' : 'this bill'}${introduced ? ` on ${introduced}` : ''}.`
    : introduced ? `${law ? 'It' : 'This bill'} was introduced on ${introduced}.` : '';
  if (law) return `This bill became law${actionDate ? ` on ${actionDate}` : ''}. ${introduction}`.trim();
  const latest = action?.action
    ? `The latest step we have${actionDate ? `, on ${actionDate},` : ''} is: ${endSentence(truncateClause(action.action, 140))}`
    : '';
  return [introduction || 'This bill was introduced in Congress.', latest, d.congressNote].filter(Boolean).join(' ');
}

function buildCourtCaseAtAGlance(d: LiveArchetypeDossier): string {
  const decided = readableDate(findIdentifier(d, /^decided$/i));
  const votes = completeStat(d.stats, /vote split/i);
  const split = votes?.match(/^(\d+)\s*[–-]\s*(\d+)$/);
  const when = decided ? `On ${decided}, the` : 'The';
  const name = d.title.trim();
  if (split && split[1] === split[2]) {
    return endSentence(`${when} Supreme Court split ${votes} in ${name}`) + ' A tie leaves the lower court’s ruling in place.';
  }
  // "Maintained" only means no change was recorded, not that the Court reaffirmed a precedent.
  const altered = /altered/i.test(completeStat(d.stats, /precedent|earlier rulings/i) ?? '');
  if (split || decided) {
    return endSentence(`${when} Supreme Court ${split ? `ruled ${votes}` : 'decided the case'} in ${name}`)
      + courtCaseResult(d)
      + (altered ? ' The ruling changed one of the Court’s earlier decisions.' : '');
  }
  const sub = splitSubtitle(d).join(', ');
  return sub ? `Court case (${sub}).` : 'Court case.';
}

/** What the ruling did to the one before it, and what the case was about. */
function courtCaseResult(d: LiveArchetypeDossier): string {
  const outcome = d.stats.find((s) => s.label === 'Outcome')?.plainNote;
  const issue = completeStat(d.stats, /^issue area$/i);
  const subject = issue && !/^miscellaneous$/i.test(issue)
    ? `The Supreme Court Database files it under ${/^First Amendment$/.test(issue) ? 'the First Amendment' : issue.toLowerCase()}.`
    : '';
  return [outcome, subject].filter(Boolean).map((part) => ` ${part}`).join('');
}

function buildExecutiveOrderAtAGlance(d: LiveArchetypeDossier): string {
  const president = findIdentifier(d, /issuing president/i)?.replace(/^President\s+/i, '');
  const signed = readableDate(findIdentifier(d, /^signed$/i));
  const lead = president
    ? `President ${president} signed this order${signed ? ` on ${signed}` : ''}.`
    : signed ? `This order was signed on ${signed}.` : 'This is a presidential executive order.';
  const later = (relation: string) => {
    const orders = d.documentContent?.referencedOrders.filter((o) => o.relation === relation) ?? [];
    if (orders.length === 0) return null;
    // The source writes "Revoked by: EO 14178, January 23, 2025".
    const date = orders.length === 1 ? orders[0].context.match(/([A-Z][a-z]+ \d{1,2}, \d{4})\s*$/)?.[1] : undefined;
    const names = joinPhrases(orders.map((o) => `Executive Order ${o.eoNumber}`));
    return { names, when: date ? ` on ${shortMonth(date)}` : '' };
  };
  const statuses: Array<[relation: string, says: string]> = [
    ['Revoked by', 'It is no longer in force: %s revoked it'],
    ['Superseded by', 'It is no longer in force: %s replaced it'],
    ['Suspended by', '%s suspended it'],
    ['Revoked in part by', 'Part of it is no longer in force: %s revoked that part'],
    ['Amended by', '%s later changed it'],
  ];
  for (const [relation, says] of statuses) {
    const found = later(relation);
    if (found) return `${lead} ${says.replace('%s', found.names)}${found.when}.`;
  }
  return lead;
}

/** "January 23, 2025" becomes "Jan 23, 2025", like every other date in an opening. */
const shortMonth = (date: string): string => date.replace(/^([A-Z][a-z]{2})[a-z]+/, '$1');

function buildRuleAtAGlance(d: LiveArchetypeDossier): string {
  // A page about one published document, or about a number that many rules share, already says what it is.
  if (findIdentifier(d, /^(?:document number|used for)$/i)) return d.plainSummary;
  const parts = splitSubtitle(d);
  const agency = findIdentifier(d, /^agency$/i) || parts[0];
  const review = firstRow(d, 'rule-oira-reviews');
  const stageText = findIdentifier(d, /latest stage/i) || review?.stage || '';
  const stage = stageText.toLowerCase();
  const reviewStatus = (review?.status ?? '').toLowerCase();
  const isUnpublishedDraft =
    stage.includes('unpublished') ||
    reviewStatus === 'under review';
  const received = readableDate(review?.received);
  const from = agency ? ` from ${withThe(agency)}` : '';
  const commentsUntil = d.stats.find((s) => s.label === 'Comments so far')?.scopeNote?.match(/^Open until (.+)$/)?.[1];
  const meetingsRaw = completeStat(d.stats, /meetings with outside groups/i);
  const meetings = meetingsRaw && /^\d/.test(meetingsRaw) && !/^0\b/.test(meetingsRaw)
    ? countNoun(meetingsRaw, 'time', 'times')
    : null;
  if (isUnpublishedDraft) {
    const draftLabel = stage.includes('final')
      ? 'proposed rule with an unpublished draft final rule under White House (OIRA) review'
      : `unpublished draft ${stageText.replace(/\s*under.*$/i, '').replace(/^draft\s+/i, '') || 'rule'} under White House (OIRA) review`;
    return [
      `This is a ${draftLabel}${from}. It is not yet published in the Federal Register or in effect.`,
      received ? `The White House received this draft for review on ${received}.` : '',
      meetings ? `Outside groups met with White House reviewers about it ${meetings} in 2024.` : '',
    ].filter(Boolean).join(' ');
  }
  const kinds: Array<[RegExp, string]> = [
    [/^final rule/, 'final rule'],
    [/^interim final/, 'interim final rule, which takes effect before public comments are weighed'],
    [/^(?:proposed rule|nprm)/, 'proposed rule'],
    [/^prerule/, 'rule at its earliest stage'],
    [/^notice/, 'notice'],
  ];
  const kind = kinds.find(([pattern]) => pattern.test(stage))?.[1] ?? 'federal rule';
  return [
    `This is ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind.replace(/,.*/, '')}${from}${kind.match(/,.*/)?.[0] ?? ''}.`,
    commentsUntil ? `You can comment on it until ${commentsUntil}.` : '',
    received ? `The White House last received it for review on ${received}.` : '',
    meetings ? `Outside groups met with White House reviewers about it ${meetings} in 2024.` : '',
  ].filter(Boolean).join(' ');
}

function buildPacAtAGlance(d: LiveArchetypeDossier): string {
  const committeeId = findIdentifier(d, /fec committee id/i)?.toUpperCase() ?? '';
  const party = PARTY_COMMITTEES[committeeId];
  const receipts = d.stats.find((s) => /^fec receipts$/i.test(s.label));
  const raised = completeStat(d.stats, /^fec receipts$/i);
  const [, cycles, through] = receipts?.scopeNote?.match(/^(.+? election cycles?)(?:, reported through (.+))?$/) ?? [];
  const name = d.title.trim();
  const money = raised && /^\$/.test(raised)
    ? `${party ? 'It' : name} reported raising ${raised}${cycles ? ` in the ${cycles}` : ''}${through ? `, through ${readableDate(through) ?? through}` : ''}.`
    : null;
  const lead = party ? `${name} is ${party}.` : null;
  if (money) return [lead, money].filter(Boolean).join(' ');
  const links = relationshipSentences(d, Boolean(party));
  if (lead || links.length > 0) return [lead, ...links].filter(Boolean).join(' ');
  return `${name} is a political committee registered with the Federal Election Commission. We found no report of its money.`;
}

/** The national party committees, whose registered names do not say whose they are. */
const PARTY_COMMITTEES: Readonly<Record<string, string>> = {
  C00000935: 'the committee that works to elect Democrats to the House',
  C00075820: 'the committee that works to elect Republicans to the House',
  C00042366: 'the committee that works to elect Democrats to the Senate',
  C00027466: 'the committee that works to elect Republicans to the Senate',
  C00010603: 'the national committee of the Democratic Party',
  C00003418: 'the national committee of the Republican Party',
};

function buildTopicOrDrugAtAGlance(d: LiveArchetypeDossier): string {
  const spending = completeStat(d.stats, /medicare part d spending/i);
  if (spending) {
    const year = completeStat(d.stats, /benefit year|reporting year/i);
    const maker = completeStat(d.stats, /manufacturer/i);
    const named = maker && maker.toLowerCase() !== 'overall' ? `, reported under ${maker}` : '';
    return `Medicare’s pharmacy drug plans (Part D) spent ${spending} on ${d.title.trim()}${year ? ` in ${year}` : ''}${named}, before rebates.`;
  }
  const classes = countNoun(completeStat(d.stats, /classification/i), 'official classification');
  const terms = countNoun(completeStat(d.stats, /related term/i), 'related term');
  const listings = d.tables.find((t) => t.id === 'term-definitions')?.rows.map((r) => r.cells) ?? [];
  const defined = listings.find((l) => isReportedValue(l.meaning));
  // The opening carries a figure, because the page's tables follow it (check 0.1 of docs/IA_STANDARD.md).
  if (defined) {
    return `${endSentence(`${defined.source} defines “${d.title.trim()}” as: ${truncateClause(defined.meaning, 260)}`)} The term is on ${countOf(listings.length, 'official federal list')}.`;
  }
  if (listings.length === 1) return `“${d.title.trim()}” is a term on 1 official federal list, ${listings[0].source}. The list gives no definition.`;
  const facts = listedHere([classes, terms]);
  return `Term from an official federal list${facts ? '.' : ' in the public records index.'}${facts}`;
}

type ProfileSummaryBuilder = (dossier: LiveArchetypeDossier) => string;

/**
 * Types without an entry open with the sentence their server builder writes, which sees
 * every matched row and knows the years each figure covers.
 */
const PROFILE_SUMMARY_TEMPLATES: Partial<Record<EntityArchetypeId, ProfileSummaryBuilder>> = {
  'member-of-congress': buildMemberAtAGlance,
  'federal-judge': buildJudgeAtAGlance,
  'executive-official': buildOfficialAtAGlance,
  'lobbyist-witness': buildPersonAtAGlance,
  'corporate-insider': buildPersonAtAGlance,
  court: buildCourtAtAGlance,
  'corporate-family': buildOrganizationAtAGlance,
  'hospital-research': buildHospitalResearchAtAGlance,
  'pac-committee': buildPacAtAGlance,
  'congressional-committee': buildCommitteeAtAGlance,
  'bill-diff': buildBillAtAGlance,
  'federal-rule': buildRuleAtAGlance,
  'executive-order': buildExecutiveOrderAtAGlance,
  'court-case': buildCourtCaseAtAGlance,
  'atlas-concept': buildTopicOrDrugAtAGlance,
};

/**
 * The sentence each profile opens with. It names the subject and says the fact a reader is most
 * likely to want, not what kind of record this is or how many rows are attached: the page already
 * shows both. Counts are whole counts or left out.
 */
export function buildProfileAtAGlance(dossier: LiveArchetypeDossier): string {
  const describesOneRecord = !dossier.notFound && !isRecordChooser(dossier);
  const builder = describesOneRecord ? PROFILE_SUMMARY_TEMPLATES[dossier.archetype] : undefined;
  const opening = readerProse(builder ? builder(dossier) : dossier.plainSummary.trim());
  if (opening) return opening;
  const noun = getRecordTypeLabel(dossier.archetype, 1);
  return endSentence(`${dossier.title.trim()} is ${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`);
}
