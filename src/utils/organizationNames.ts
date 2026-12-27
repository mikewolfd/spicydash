import { US_STATE_BY_ABBR } from './districtParser.ts';

const US_STATE_NAMES = new Set(Object.values(US_STATE_BY_ABBR).map(({ name }) => name.toLowerCase()));

/**
 * Words that only the names of organizations and governments have. Many people who sue the
 * government or write to it are private, so a name without one of these is not shown.
 */
const ORGANIZATION_WORDS =
  /\b(?:agency|administration|alliance|association|authority|board|bureau|cent(?:er|re)|church|city|clinic|coalition|college|commission|committee|commonwealth|company|cooperative|corp(?:oration)?|council|county|department|district|federation|foundation|fund|group|health|hospital|inc(?:orporated)?|institute|international|l\.?l\.?c|l\.?l\.?p|l\.?p|law school|league|ltd|ministries|nation(?:al)?|network|office|organization|partners(?:hip)?|project|school|service|services|society|state of|tribe|trust|union|united states|university|u\.s\.)(?=\W|$)/i;

/** Names that hold such a word and still are a person's: "John Smith, Secretary of the Department of Labor". */
const PERSON_IN_OFFICE = /\b(?:secretary|director|commissioner|administrator|attorney general|warden|officers?|ranger|chair(?:man|woman|person)?|president|unknown|(?:john|jane|does?) does?|capacity|personally|estate of|on behalf of|individually)\b/i;

/** Titles that only people have, and trusts that carry a family's name. */
const PERSONAL_WORDS = /\b(?:mr|mrs|ms|dr|rev|pastor|jr|sr|esq|ph\.?d|citizen|amateur|operator|(?:family|living|revocable|irrevocable) trust)\b/i;

/** A last word that also is a family name, or ends a family's trust, says nothing by itself: "Jane Church". */
const LAST_WORD_OF_A_PERSON = /\s(?:board|church|power|press|town|trust)$/i;

/** "Acme Towers, LLC" is one name, although a comma stands in it. */
const LEGAL_ENDING = /[\s,]+(?:inc(?:orporated)?|l\.?l\.?c|l\.?l\.?p|l\.?p|ltd|corp(?:oration)?|company)\.?$/i;

/** Between the parts of a name that each can be a person: "Acme Wireless (Jane Sample)". */
const BETWEEN_PARTS = /[,;:()/|]|\s[-–—]+\s/;

/** What follows one of these can be the employer, town or cause of the person named before it. */
const BEFORE_MORE_DETAIL = /\s(?:at|c\/o|for|from|of|with)\s/i;

/** After an organization's name: "Local 12", "NAB" or the state. */
const ADDS_NO_PERSON = /^(?:[Ll]ocal\s+\d+|\d+|et al\.?|[A-Z]{2,5})$/;

/**
 * Whether a name is certainly an organization's. Each part has to say so itself, and before any
 * "of" or "for": "Center for Rural Phones" does, and "Jane Sample of Acme Wireless" does not.
 */
function namesOrganization(name: string, saysSo: (text: string) => boolean): boolean {
  const trimmed = name.trim().replace(/^the\s+/i, '');
  if (PERSON_IN_OFFICE.test(trimmed) || PERSONAL_WORDS.test(trimmed)) return false;
  const bare = trimmed.replace(LEGAL_ENDING, '');
  const [first, ...others] = bare.split(BETWEEN_PARTS).map((part) => part.trim()).filter(Boolean);
  if (!first) return false;
  if (bare !== trimmed && others.length === 0 && !BEFORE_MORE_DETAIL.test(bare)) return true;
  const isOrganization = (part: string): boolean => {
    if (/^state of\s/i.test(part)) return true;
    const [lead] = part.split(BEFORE_MORE_DETAIL);
    return saysSo(lead.replace(LAST_WORD_OF_A_PERSON, ''));
  };
  return isOrganization(first) && others.every((part) => ADDS_NO_PERSON.test(part) || US_STATE_NAMES.has(part.toLowerCase()) || isOrganization(part));
}

export const isOrganizationParty = (name: string): boolean => namesOrganization(name, (text) => ORGANIZATION_WORDS.test(text));

/** Words of company and campaign names that no court would list as a party's kind. */
const TRADE_WORDS =
  /\b(?:academ(?:y|ies)|action|alarm|americans|broadband|broadcast(?:ers|ing)?|cable|citizens|club|communications?|communit(?:y|ies)|conference|consumers|consumer reports|electric|energy|enterprises|firm|holdings|industries|isd|knowledge|labs|librar(?:y|ies)|media|mobility|museum|networks?|police|power|press|radio|satellite|schools|solutions|systems|technolog(?:y|ies)|tele(?:com\w*|phone|vision)|town|tv|utilit(?:y|ies)|wireless)\b/i;

/** One word without a sign of two joined names or an email address: "Lumen", "AT&T", but not "JaneSample". */
const ONE_WORD = /^[\p{L}\d&'’.!+-]+$/u;
const JOINED_NAMES = /\p{Ll}[-.]?\p{Lu}\p{Ll}|\p{Ll}&\p{L}|\p{Ll}\.(?!(?:com|net|org)$)\p{L}|\p{Ll}\d/u;

export const NAME_NOT_SHOWN = 'Name not shown';

/**
 * The name to show for whoever sent a paper to an agency. Agencies take comments from anyone and
 * don't say who is a private person, so a name that could be one is not shown. "&" and digits say
 * nothing: couples write "John & Jane Sample". One word ("Lumen") is never a person's full name.
 */
export function shownFilerName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || (ONE_WORD.test(trimmed) && !JOINED_NAMES.test(trimmed))) return trimmed;
  return namesOrganization(trimmed, (text) => ORGANIZATION_WORDS.test(text) || TRADE_WORDS.test(text)) ? trimmed : NAME_NOT_SHOWN;
}

const CHAMBER_OF_CONGRESS = /^(?:(?:U\.S\.|United States) )?(?:House of Representatives|House|Senate)$/i;

export const isChamberOfCongress = (name: string): boolean => CHAMBER_OF_CONGRESS.test(name.trim());
