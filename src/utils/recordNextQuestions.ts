import { fromDefinitions } from '../data/recordDefinitions.ts';
import type { LiveArchetypeDossier, NextQuestionLink } from '../types/entities.ts';
import { DEFINED_RECORD_TYPES, type EntityArchetypeId } from '../types/navigation.ts';
import type { DataTableSection } from '../types/visualizations.ts';
import { formatDisplayRecordTitle } from './dataTypeVisuals.ts';
import { US_STATE_BY_ABBR } from './districtParser.ts';
import {
  countNoun,
  courtPeople,
  edgesForRole,
  hasOwnRelationships,
  isRecordChooser,
  joinPhrases,
  relationshipsAreComplete,
  roleTotal,
  tableTotal,
  withThe,
} from './dossierFacts.ts';
import {
  AGENCY_CHALLENGES,
  GENERAL_QUESTIONS,
  popularActQuestion,
  ROLE_QUESTIONS,
  SUPREME_COURT_VOTES,
  TABLE_QUESTIONS,
} from './recordQuestionCatalog.ts';
import { formatRecordDate, latestDatedLink } from './recordDates.ts';
import { isCurrentRole } from './relationshipGrouping.ts';

const MAX_QUESTIONS = 3;
const MIN_QUESTIONS = 2;
const MAX_NAME_LENGTH = 50;
const CONNECTIONS_HREF = '#profile-relationships';

/** Stands in for a title too long to repeat inside a question. */
const SHORT_NOUNS: Partial<Record<EntityArchetypeId, string>> = {
  'bill-diff': 'this bill',
  'federal-rule': 'this rule',
  'executive-order': 'this order',
  'hearing-video': 'this hearing',
  'court-case': 'this case',
  'popular-act': 'this law',
  'atlas-concept': 'this topic',
  'place-district': 'this district',
  'federal-agency': 'this agency',
  'congressional-committee': 'this committee',
  'corporate-family': 'this company',
  court: 'this court',
  ...fromDefinitions(({ shortNoun }) => shortNoun),
};

/** Brackets at the end of these titles name something the document is about, not the document. */
const DOCUMENTS = new Set<EntityArchetypeId>(['federal-rule', 'bill-diff', 'executive-order', 'hearing-video', 'court-case', ...DEFINED_RECORD_TYPES]);

const PUBLIC_BODIES = new Set<EntityArchetypeId>([
  'federal-agency',
  'congressional-committee',
  'court',
]);

/** Profiles whose own tables say more than their list of connections. */
const TABLES_FIRST = new Set<EntityArchetypeId>([
  'federal-judge',
  'pac-committee',
  'nonprofit-527',
]);

/** "the Clean Water Act", "the Civil Rights Act of 1964". */
function withTheAct(name: string): string {
  return /\bAct(?: of \d{4})?$/.test(name) && !/^the\b/i.test(name) ? `the ${name}` : name;
}

/** How a sentence or question names the record: its name, or "this rule" when the title is long. */
export function shortRecordLabel(dossier: LiveArchetypeDossier): string {
  const clean = formatDisplayRecordTitle(dossier.title).trim();
  // A short name in brackets needs a letter: "(2024)" is a year.
  const bracketed = clean.match(/\((?=[^)]*[A-Z])([A-Z0-9-]{2,8})\)$/);
  if (bracketed && !DOCUMENTS.has(dossier.archetype)) return bracketed[1];
  if (clean && clean.length <= MAX_NAME_LENGTH) {
    if (PUBLIC_BODIES.has(dossier.archetype)) return withThe(clean);
    return dossier.archetype === 'popular-act' ? withTheAct(clean) : clean;
  }
  return SHORT_NOUNS[dossier.archetype] ?? 'this record';
}

class QuestionList {
  readonly items: NextQuestionLink[] = [];

  push(item: NextQuestionLink): void {
    if (this.items.length >= MAX_QUESTIONS) return;
    // Two questions with one address would send the reader to the same place twice
    if (this.items.some((q) => q.question === item.question || q.href === item.href)) return;
    this.items.push(item);
  }
}

/** "100 of 4,569 reviews, newest first." Never promises more rows than the page holds. */
function rowCountHint(
  tbl: DataTableSection,
  [singular, plural]: [string, string],
  newestFirst = false
): string {
  const shown = tbl.rows.length;
  const total = tableTotal(tbl);
  const order = newestFirst && shown > 1 ? ', newest first' : '';
  if (total !== null && total > shown) {
    return `${shown.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} ${plural}${order}.`;
  }
  return `${shown.toLocaleString('en-US')} ${shown === 1 ? singular : plural} listed${order}.`;
}

function pushTableQuestion(out: QuestionList, dossier: LiveArchetypeDossier, tableId: string, name: string): void {
  const tbl = dossier.tables.find((t) => t.id === tableId);
  const entry = tableId === 'popular-act-sections'
    ? popularActQuestion(dossier.archetype)
    : TABLE_QUESTIONS[tableId];
  if (!tbl || !entry || tbl.rows.length === 0) return;
  out.push({
    question: entry.question(name),
    href: `#${tbl.id}`,
    hint: entry.hint ?? rowCountHint(tbl, entry.rows, entry.newestFirst),
  });
}

function pushLatestTestimonyQuestion(out: QuestionList, dossier: LiveArchetypeDossier, name: string): void {
  const testimony = edgesForRole(dossier, 'testified_representing', 'object');
  if (testimony.length === 0) return;
  const latestLink = latestDatedLink(testimony);
  const latest = latestLink?.validFrom;
  // Without a single date nobody can say which appearance was the latest.
  if (!latest) return;
  const witnesses = Array.from(
    new Set(testimony.filter((r) => (r.validFrom ?? '') === latest).map((r) => r.subjectLabel).filter(Boolean))
  );
  const others = witnesses.length - 2;
  const who = others > 0
    ? `${witnesses.slice(0, 2).join(', ')} and ${countNoun(others, 'other')}`
    : joinPhrases(witnesses);
  const date = formatRecordDate(latest, latestLink.datePrecision);
  const when = /^(?:[A-Z][a-z]{2} )?\d{4}$/.test(date) ? ` in ${date}` : ` on ${date}`;
  const total = roleTotal(dossier, 'testified_representing')
    ?? (relationshipsAreComplete(dossier) ? testimony.length.toLocaleString('en-US') : null);
  const appearances = total && total !== '1' ? ` ${total} total appearances for ${name.replace(/\.$/, '')}.` : '';
  out.push({
    question: `Who testified for ${name} most recently?`,
    href: CONNECTIONS_HREF,
    hint: `${who}${when}.${appearances}`,
  });
}

function pushRoleQuestions(out: QuestionList, dossier: LiveArchetypeDossier, name: string): void {
  if (!hasOwnRelationships(dossier)) return;
  pushLatestTestimonyQuestion(out, dossier, name);
  const complete = relationshipsAreComplete(dossier);
  for (const role of ROLE_QUESTIONS) {
    const edges = edgesForRole(dossier, role.type, role.side).filter(
      (e) => !role.currentOnly || isCurrentRole(e)
    );
    if (edges.length === 0) continue;
    // Counts come from the server total or from a list known to be whole.
    const total = roleTotal(dossier, role.currentOnly ? `${role.type}:current` : role.type)
      ?? (complete ? edges.length : null);
    const records = countNoun(total, 'record');
    out.push({
      question: role.question(name),
      href: CONNECTIONS_HREF,
      hint: records ? `${records} in the connections list.` : 'See the connections list.',
    });
  }
}

function pushAgencyQuestions(out: QuestionList, dossier: LiveArchetypeDossier, name: string): void {
  pushTableQuestion(out, dossier, 'agency-oira-rules', name);
  pushTableQuestion(out, dossier, 'agency-gao-recommendations', name);
  // Every recorded reorganization has a date. The stage without one is a "none recorded" notice.
  const events = (dossier.lineageStages ?? []).filter((s) => s.date);
  if (events.length > 0) {
    out.push({
      question: `How has ${name} been reorganized?`,
      href: '#agency-history',
      hint: `${countNoun(events.length, 'recorded change')}.`,
    });
  }
  pushTableQuestion(out, dossier, 'agency-executive-orders', name);
}

function pushMemberQuestions(out: QuestionList, dossier: LiveArchetypeDossier, name: string): void {
  pushTableQuestion(out, dossier, 'member-sponsored-bills', name);
  pushTableQuestion(out, dossier, 'member-house-trades', name);
  pushTableQuestion(out, dossier, 'member-senate-trades', name);
  pushTableQuestion(out, dossier, 'member-scorecards', name);
}

function pushCourtQuestions(out: QuestionList, dossier: LiveArchetypeDossier, name: string): void {
  const { judges, otherNominees } = courtPeople(dossier);
  if (judges + otherNominees > 0) {
    const people = joinPhrases([
      countNoun(judges, 'federal judge'),
      countNoun(otherNominees, judges > 0 ? 'other nominee' : 'nominee'),
    ]);
    out.push({
      question: `Which judges have served on or been nominated to ${name}?`,
      href: CONNECTIONS_HREF,
      hint: `${relationshipsAreComplete(dossier) ? '' : 'At least '}${people} listed.`,
    });
  }
  out.push(AGENCY_CHALLENGES);
  out.push(SUPREME_COURT_VOTES);
}

/** The links on a bill page are its sponsor's, so the question has to say so. */
function pushSponsorQuestion(out: QuestionList, dossier: LiveArchetypeDossier): void {
  if (dossier.archetype !== 'bill-diff' || dossier.relationships.length === 0) return;
  out.push({
    question: 'Which committees and political groups is the bill’s sponsor tied to?',
    href: CONNECTIONS_HREF,
    hint: 'See the sponsor’s connections.',
  });
}

function pushFallbackQuestions(out: QuestionList, dossier: LiveArchetypeDossier, name: string): void {
  const sameName: NextQuestionLink = {
    question: `Are there other records under the name ${name}?`,
    href: `#/search?q=${encodeURIComponent(dossier.title)}`,
    hint: 'Search this site for the same name.',
  };
  if (dossier.archetype === 'corporate-family' || dossier.archetype === 'hospital-research') {
    out.push(sameName);
  }
  const stateCode = dossier.identifiers.find((id) => /^state$/i.test(id.label))?.value.trim() ?? '';
  const state = US_STATE_BY_ABBR[stateCode];
  if (state && dossier.archetype !== 'place-district') {
    out.push({
      question: `Which federal elections and leased buildings are on record in ${state.name}?`,
      href: `#/entity/place-district/${stateCode}`,
      hint: `See election results, federal leases and Census figures in ${state.name}.`,
    });
  }
  out.push(GENERAL_QUESTIONS[dossier.archetype]);
  if (out.items.length < MIN_QUESTIONS) out.push(sameName);
}

/**
 * Builds two or three next questions from what the profile holds (CL-IA-1 Rule 0.3).
 * Each links to a section on the page or a view that answers it.
 */
export function buildRecordNextQuestions(dossier: LiveArchetypeDossier): NextQuestionLink[] {
  if (dossier.notFound || isRecordChooser(dossier)) return [];
  const name = shortRecordLabel(dossier);
  const out = new QuestionList();

  if (dossier.archetype === 'federal-agency') pushAgencyQuestions(out, dossier, name);
  else if (dossier.archetype === 'member-of-congress') pushMemberQuestions(out, dossier, name);
  else if (dossier.archetype === 'court') pushCourtQuestions(out, dossier, name);

  if (dossier.documentContent) {
    out.push({
      question: `What does the full text of ${name} say?`,
      href: '#executive-order-document',
      hint: 'Read the published text on this page.',
    });
  }
  const pushTables = () => {
    for (const tbl of dossier.tables) pushTableQuestion(out, dossier, tbl.id, name);
  };
  if (TABLES_FIRST.has(dossier.archetype)) pushTables();
  pushRoleQuestions(out, dossier, name);
  pushTables();
  pushSponsorQuestion(out, dossier);
  if (out.items.length < MIN_QUESTIONS && dossier.inConnectionGraph && hasOwnRelationships(dossier)) {
    out.push({
      question: `How is ${name} connected to other people or groups?`,
      href: '#dossier-connection-tracer',
      hint: 'Trace a documented path between two records.',
    });
  }
  if (out.items.length < MIN_QUESTIONS) pushFallbackQuestions(out, dossier, name);
  return out.items;
}
