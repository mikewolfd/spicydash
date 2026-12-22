import type {
  ExecutiveOrderDocumentContent,
  ExecutiveOrderReferenceItem,
} from '../types/entities.ts';
import { escapeRegExp } from './civicPrimitives.ts';

export interface KnownAgencyLookupItem {
  name: string;
  shortName?: string;
  resourceIri: string;
}

type Relation = ExecutiveOrderReferenceItem['relation'];

const EO_REFERENCE = String.raw`\b(?:Executive\s+Order|E\.?O\.?)\s*(?:No\.?\s*)?(\d{4,5})\b`;

const RELATION_PRIORITY: Record<Relation, number> = {
  'Revoked by': 6,
  Revokes: 6,
  'Revoked in part by': 5,
  'Revokes in part': 5,
  'Suspended by': 5,
  Suspends: 5,
  'Superseded by': 4,
  Supersedes: 4,
  'Amended by': 3,
  Amends: 3,
  'See also': 1,
  Cites: 0,
};

/** Actions one order can take on another. "Suspersedes" is a misspelling in the official notes. */
const ACTIONS: ReadonlyArray<{ stem: RegExp; active: Relation; passive: Relation }> = [
  { stem: /\b(?:revok|rescind)/i, active: 'Revokes', passive: 'Revoked by' },
  { stem: /\bsuspend/i, active: 'Suspends', passive: 'Suspended by' },
  { stem: /\b(?:supersed|suspersed|replac)/i, active: 'Supersedes', passive: 'Superseded by' },
  { stem: /\b(?:amend|modif)/i, active: 'Amends', passive: 'Amended by' },
];

const IN_PART_RE = /\bin\s+part\b|\bpartially\b/i;

/** "Revokes" in part is its own relation; other partial actions stay neutral and keep the note's wording. */
function limitToPart(relation: Relation): Relation {
  if (relation === 'Revokes') return 'Revokes in part';
  if (relation === 'Revoked by') return 'Revoked in part by';
  if (relation === 'Supersedes' || relation === 'Superseded by') return 'See also';
  return relation;
}

/**
 * Reads the relation from a note label such as "Revoked by" or "Supersedes in part". The word
 * "by" decides the direction. Labels with no matching relation ("Reinstated by", "Continued by")
 * are "See also", so they are never mistaken for the label before them.
 */
function relationFromLabel(label: string): Relation {
  const action = ACTIONS.find(({ stem }) => stem.test(label));
  if (!action) return /^\s*note\b|federal register/i.test(label) ? 'Cites' : 'See also';
  const relation = /\bby\b/i.test(label) ? action.passive : action.active;
  return IN_PART_RE.test(label) ? limitToPart(relation) : relation;
}

const isDoneByLaterOrder = (relation: Relation): boolean => / by$/.test(relation);
const isNeutral = (relation: Relation): boolean => relation === 'Cites' || relation === 'See also';

/**
 * Executive orders are numbered in signing order, so an order cannot act on one with a higher
 * number, nor be changed by one with a lower number. A few official notes have the direction
 * backwards ("Amends: EO 13286" on EO 13276); those keep their wording but claim no direction.
 */
function dropImpossibleDirection(relation: Relation, eoNumber: string, selfNumber: string): Relation {
  const other = Number(eoNumber);
  const self = Number(selfNumber);
  if (isNeutral(relation) || !(self > 0)) return relation;
  return isDoneByLaterOrder(relation) === other > self ? relation : 'See also';
}

/** One relation per order: disposition notes outrank the order's own text, then the stronger relation wins. */
class OrderReferences {
  private readonly items = new Map<string, ExecutiveOrderReferenceItem & { fromNotes: boolean }>();
  private readonly selfNumber: string;

  constructor(selfNumber: string) {
    this.selfNumber = selfNumber;
  }

  add(eoNumber: string, stated: Relation, context: string, fromNotes: boolean): void {
    if (eoNumber === this.selfNumber) return;
    const relation = dropImpossibleDirection(stated, eoNumber, this.selfNumber);
    const existing = this.items.get(eoNumber);
    const replaces =
      !existing ||
      (fromNotes && !existing.fromNotes) ||
      (fromNotes === existing.fromNotes && RELATION_PRIORITY[relation] > RELATION_PRIORITY[existing.relation]);
    if (replaces) this.items.set(eoNumber, { eoNumber, relation, context, fromNotes });
  }

  toList(): ExecutiveOrderReferenceItem[] {
    return [...this.items.values()].map(({ eoNumber, relation, context }) => ({ eoNumber, relation, context }));
  }
}

const NOTE_LABEL_RE =
  /\b((?:Partially\s+)?(?:See|Note|Revok|Rescind|Amend|Supersed|Suspersed|Suspend|Continu|Reinstat|Supplement|Terminat|Republish|Replac|Modif|Federal\s+Register)[A-Za-z() ]{0,42}?)\s*:/gi;

/** Reads National Archives notes written as "Revokes: EO 1, date; EO 2, date Amended by: EO 3, date". */
function readLabelledNotes(notes: string, refs: OrderReferences): boolean {
  const labels = [...notes.matchAll(NOTE_LABEL_RE)];
  labels.forEach((label, i) => {
    const text = notes.slice(label.index + label[0].length, labels[i + 1]?.index ?? notes.length);
    const relation = relationFromLabel(label[1]);
    const mentions = [...text.matchAll(new RegExp(EO_REFERENCE, 'gi'))];
    mentions.forEach((mention, k) => {
      const entry = text.slice(mention.index, mentions[k + 1]?.index ?? text.length).replace(/[\s;,.]+$/, '');
      const partial = /\(in part\)/i.test(entry);
      refs.add(mention[1], partial ? limitToPart(relation) : relation, `${label[1].trim()}: ${entry}`, true);
    });
  });
  if (labels.length > 0) readPlainNotes(notes.slice(0, labels[0].index), refs);
  return labels.length > 0;
}

/** Reads notes in plain sentences: "Revoked by EO 13992; Amended by EO 13800 and EO 14000." */
function readPlainNotes(notes: string, refs: OrderReferences): void {
  let relation: Relation = 'Cites';
  let cursor = 0;
  for (const mention of notes.matchAll(new RegExp(EO_REFERENCE, 'gi'))) {
    const between = notes.slice(cursor, mention.index);
    if (/\.\s+/.test(between) && !/\b(?:e\.o|no|sec|u\.s\.c)\.\s*$/i.test(between)) relation = 'Cites';
    const verbs = between.match(
      /\b(?:see(?: also)?|(?:revok|rescind|suspend|supersed|replac|amend|modif)\w*(?:\s+\(?in part\)?)?(?:\s+by)?)\b/gi
    );
    if (verbs) relation = relationFromLabel(verbs[verbs.length - 1]);
    cursor = mention.index + mention[0].length;
    const context = notes.slice(Math.max(0, mention.index - 65), cursor + 65).trim();
    refs.add(mention[1], relation, context, true);
  }
}

const ORDER_MENTION = String.raw`Executive\s+Order\s+(?:No\.?\s*)?\d{4,5}`;
const ACTION_VERB = String.raw`(?:revokes?|rescinds?|suspends?|supersedes?|amends?|modif(?:y|ies))`;
const PART_OF = String.raw`(?:(?:sections?|subsections?|paragraphs?|parts?)\s+[^.;:]{1,60}?\s+(?:of|to))`;

/** What may follow an order number inside a list of orders: its date, its title, or the next order. */
const LIST_PIECE = [
  String.raw`(?:of|dated)\s+[A-Z][a-z]+\s+\d{1,2},\s+\d{4}`,
  String.raw`\([^)]{0,220}\)`,
  String.raw`as\s+(?:further\s+)?amended(?:\s+by\s+(?:${PART_OF}\s+)?${ORDER_MENTION})?`,
  String.raw`[,;]`,
  'and',
  ORDER_MENTION,
].join('|');

/** "EO X of May 1, 2021 (Title), as amended, is hereby further revoked in part". */
const PASSIVE_ACTION_RE = new RegExp(
  String.raw`^(?:\s*(?:${LIST_PIECE}))*\s*(?:is|are|shall be)\s+(?:(?:hereby|further)\s+)*(revoked|rescinded|suspended|superseded|amended|modified)(\s+in\s+part)?\b`,
  'i'
);
/** The mention opens its clause; it is not inside a phrase such as "rules under Executive Order 12866". */
const STARTS_CLAUSE_RE = new RegExp(String.raw`(?:^|[.;:),]|\band)\s*$`, 'i');
const ENDS_WITH_PART_OF_RE = new RegExp(String.raw`\b${PART_OF}\s*$`, 'i');
const AMENDED_BY_RE = new RegExp(String.raw`\bas\s+(?:further\s+)?(?:amended|modified|superseded)\s+by\s+(?:${PART_OF}\s*)?$`, 'i');

/** "This order revokes EO A of May 1, 2021 (Title), and amends section 2 of" followed by EO B. */
const ACTIVE_ACTION_RE = new RegExp(
  String.raw`\b(?:this\s+order|I)\s+(?:(?:also|hereby|further|additionally|accordingly)\s+)*(${ACTION_VERB}(?:\s*(?:${LIST_PIECE}|${PART_OF}|(?:also\s+|hereby\s+|further\s+)*${ACTION_VERB}|in\s+part))*)\s*$`,
  'i'
);

const actionOf = (verb: string): Relation => ACTIONS.find(({ stem }) => stem.test(verb))?.active ?? 'Cites';

/**
 * What the order's own text says it does to the order mentioned at `start`. Only two shapes
 * count: "this order revokes EO X" and "EO X is hereby revoked". Everything else is a mention,
 * including "EO 12866, as amended by EO 13563", which says nothing about the order being read.
 */
function relationFromBody(body: string, start: number, end: number, selfNumber: string): Relation {
  const before = body.slice(Math.max(0, start - 400), start).replace(/\s+/g, ' ');
  if (AMENDED_BY_RE.test(before)) return 'Cites';
  const isPart = ENDS_WITH_PART_OF_RE.test(before);

  const passive = body.slice(end, end + 420).replace(/\s+/g, ' ').match(PASSIVE_ACTION_RE);
  if (passive && (isPart || STARTS_CLAUSE_RE.test(before))) {
    return isPart || passive[2] ? limitToPart(actionOf(passive[1])) : actionOf(passive[1]);
  }

  const selfMention = new RegExp(`Executive Order ${escapeRegExp(selfNumber || '0')}\\b`, 'gi');
  const active = before.replace(selfMention, 'this order').match(ACTIVE_ACTION_RE);
  if (!active) return 'Cites';
  // The nearest verb governs the mention: "revokes EO A and amends EO B".
  const withoutTitles = active[1].replace(/\([^)]*\)/g, ' ').replace(/\bas (?:further )?amended\b/gi, ' ');
  const verbs = withoutTitles.match(new RegExp(String.raw`\b${ACTION_VERB}\b`, 'gi')) ?? [];
  const relation = actionOf(verbs[verbs.length - 1] ?? '');
  return isPart || /\bin part\s*$/i.test(withoutTitles) ? limitToPart(relation) : relation;
}

function readOrderText(body: string, selfNumber: string, refs: OrderReferences): void {
  for (const mention of body.matchAll(new RegExp(EO_REFERENCE, 'gi'))) {
    const start = mention.index;
    const end = start + mention[0].length;
    const context = body.slice(Math.max(0, start - 70), end + 70).replace(/\s+/g, ' ').trim();
    refs.add(mention[1], relationFromBody(body, start, end, selfNumber), context, false);
  }
}

/** U.S. Code sections, Public Laws, and CFR parts cited in the text, in canonical form. */
function extractCitedStatutes(body: string): string[] {
  const cited = new Set<string>();
  for (const m of body.matchAll(/\b(\d{1,2})\s+U\.?S\.?C\.?\s*(?:§+\s*)?(\d+[a-zA-Z0-9-]*)/gi)) {
    cited.add(`${m[1]} U.S.C. § ${m[2]}`);
  }
  for (const m of body.matchAll(/\b(?:Public Law|Pub\.?\s*L\.?)\s*(\d{2,3}-\d{1,4})\b/gi)) {
    cited.add(`Public Law ${m[1]}`);
  }
  for (const m of body.matchAll(/\b(\d{1,2})\s+C\.?F\.?R\.?\s+(?:Part\s+(\d+)|(?:§+\s*)?(\d+\.\d+))/gi)) {
    cited.add(m[2] ? `${m[1]} CFR Part ${m[2]}` : `${m[1]} CFR § ${m[3]}`);
  }
  return [...cited];
}

const CABINET_TITLE_TO_AGENCY: Array<{ pattern: RegExp; agencyName: string }> = [
  { pattern: /\bAttorney General\b/i, agencyName: 'Department of Justice' },
  { pattern: /\bSecretary of State\b/i, agencyName: 'Department of State' },
  {
    pattern: /\bSecretary of the Treasury\b/i,
    agencyName: 'Department of the Treasury',
  },
  {
    pattern: /\bSecretary of Defense\b/i,
    agencyName: 'Department of Defense',
  },
  {
    pattern: /\bSecretary of Homeland Security\b/i,
    agencyName: 'Department of Homeland Security',
  },
  {
    pattern: /\bSecretary of Health and Human Services\b/i,
    agencyName: 'Department of Health and Human Services',
  },
  {
    pattern: /\bSecretary of the Interior\b/i,
    agencyName: 'Department of the Interior',
  },
  {
    pattern: /\bSecretary of Energy\b/i,
    agencyName: 'Department of Energy',
  },
  {
    pattern: /\bSecretary of Commerce\b/i,
    agencyName: 'Department of Commerce',
  },
  {
    pattern: /\bSecretary of Labor\b/i,
    agencyName: 'Department of Labor',
  },
  {
    pattern: /\bSecretary of Transportation\b/i,
    agencyName: 'Department of Transportation',
  },
  {
    pattern: /\bSecretary of Education\b/i,
    agencyName: 'Department of Education',
  },
  {
    pattern: /\bSecretary of Agriculture\b/i,
    agencyName: 'Department of Agriculture',
  },
  {
    pattern: /\bSecretary of Veterans Affairs\b/i,
    agencyName: 'Department of Veterans Affairs',
  },
  {
    pattern: /\bSecretary of Housing and Urban Development\b/i,
    agencyName: 'Department of Housing and Urban Development',
  },
  {
    pattern: /\bDirector of the Office of Management and Budget\b/i,
    agencyName: 'Office of Management and Budget',
  },
  {
    pattern: /\bAdministrator of the Environmental Protection Agency\b/i,
    agencyName: 'Environmental Protection Agency',
  },
  {
    pattern: /\bDirector of National Intelligence\b/i,
    agencyName: 'Office of the Director of National Intelligence',
  },
  {
    pattern: /\bUnited States Trade Representative\b/i,
    agencyName: 'Office of the United States Trade Representative',
  },
];

const GENERIC_AGENCY_NAMES = new Set([
  'executive office of the president',
  'the president',
  'federal register',
  'office of the federal register',
  'white house office',
  'united states',
]);

/** Agencies named in the text, matched strictly against the agency directory and cabinet titles. */
function extractMentionedAgencies(
  body: string,
  knownAgencies: KnownAgencyLookupItem[]
): Array<{ name: string; key: string }> {
  const byLowerName = new Map(
    knownAgencies.filter((ag) => ag.name && ag.name.length >= 6).map((ag) => [ag.name.toLowerCase(), ag])
  );
  const found = new Map<string, { name: string; key: string }>();

  for (const { pattern, agencyName } of CABINET_TITLE_TO_AGENCY) {
    if (!pattern.test(body)) continue;
    const known = byLowerName.get(agencyName.toLowerCase());
    found.set(agencyName.toLowerCase(), {
      name: known?.name ?? agencyName,
      key: known?.resourceIri ?? agencyName,
    });
  }

  const lowerBody = body.toLowerCase();
  for (const agency of knownAgencies) {
    const lowerName = agency.name.toLowerCase();
    if (agency.name.length < 14 || GENERIC_AGENCY_NAMES.has(lowerName) || found.has(lowerName)) continue;
    if (!lowerBody.includes(lowerName)) continue;
    if (new RegExp(`\\b${escapeRegExp(agency.name)}\\b`, 'i').test(body)) {
      found.set(lowerName, { name: agency.name, key: agency.resourceIri || agency.name });
    }
  }
  return [...found.values()];
}

/**
 * Extract real referenced Executive Orders, statutes/CFR citations, and federal
 * agencies mentioned in this Executive Order's text and disposition notes.
 */
export function extractExecutiveOrderReferences(
  bodyText: string,
  selfEoNumber: string,
  dispositionNotes?: string,
  knownAgencies: KnownAgencyLookupItem[] = []
): Pick<ExecutiveOrderDocumentContent, 'referencedOrders' | 'citedStatutes' | 'mentionedAgencies'> {
  const body = bodyText ?? '';
  const selfNumber = selfEoNumber.trim();
  const refs = new OrderReferences(selfNumber);
  const notes = (dispositionNotes ?? '').replace(/\s+/g, ' ').trim();
  if (notes && !readLabelledNotes(notes, refs)) readPlainNotes(notes, refs);
  readOrderText(body, selfNumber, refs);

  return {
    referencedOrders: refs.toList(),
    citedStatutes: extractCitedStatutes(body),
    mentionedAgencies: extractMentionedAgencies(body, knownAgencies),
  };
}

/**
 * Separates the orders this one mentions or acts on from what happened to it afterwards.
 * A higher number was signed later, so it cannot be something this order cited.
 */
export function splitExecutiveOrderReferences(
  references: readonly ExecutiveOrderReferenceItem[],
  selfEoNumber: string
): { mentioned: ExecutiveOrderReferenceItem[]; later: ExecutiveOrderReferenceItem[] } {
  const self = Number(selfEoNumber.trim());
  const isLater = (ref: ExecutiveOrderReferenceItem) =>
    isDoneByLaterOrder(ref.relation) || (Number.isFinite(self) && self > 0 && Number(ref.eoNumber) > self);
  return {
    mentioned: references.filter((ref) => !isLater(ref)),
    later: references.filter(isLater),
  };
}
