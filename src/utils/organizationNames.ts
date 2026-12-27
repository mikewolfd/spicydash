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
const PERSONAL_WORDS = /\b(?:mr|mrs|ms|dr|rev|pastor|jr|sr|esq|ph\.?d|citizen|amateur|operator|member|chief|manager|superintendent|principal|mayor|sheriff|professor|(?:family|living|revocable|irrevocable) trust)\b(?!['’]s)/i;

/**
 * Common first names, without those that places and companies often carry (Virginia, Austin). They
 * catch people who write their name straight before their employer's. A rare first name gets past.
 */
const FIRST_NAMES =
  'aaron|adam|alan|albert|alex|alexander|alice|alicia|allen|amanda|amber|amy|andrea|andrew|angela|anita|ann|anna|anne|anthony|antonio|april|arthur|ashley|barbara|barry|benjamin|bernard|beth|betty|beverly|bill|bob|bonnie|brad|bradley|brandon|brenda|brian|bruce|bryan|carl|carlos|carol|caroline|carolyn|catherine|charles|cheryl|chris|christina|christine|christopher|cindy|craig|crystal|curtis|cynthia|daniel|danielle|david|dawn|deborah|debra|dennis|derek|diana|diane|donald|donna|doris|dorothy|douglas|edward|eileen|elaine|elizabeth|ellen|emily|emma|eric|erica|erin|eugene|evelyn|frank|fred|gary|george|gerald|gloria|greg|gregory|harold|harry|heather|heidi|helen|henry|howard|jack|jacob|jacqueline|james|jamie|jane|janet|janice|jason|jean|jeff|jeffrey|jennifer|jeremy|jerry|jessica|jill|jim|joan|joe|john|jonathan|jose|joseph|joshua|joyce|juan|judith|judy|julia|julie|justin|karen|katherine|kathleen|kathryn|kathy|keith|kelly|kenneth|kevin|kimberly|kyle|larry|laura|lauren|laurie|linda|lisa|lori|louis|louise|luis|margaret|maria|marie|marilyn|mark|martha|mary|matt|matthew|megan|melissa|michael|michelle|mike|nancy|nathan|nicholas|nicole|olivia|pamela|patricia|patrick|paul|paula|peter|philip|phillip|phyllis|rachel|ralph|randy|raymond|rebecca|richard|robert|robin|roger|ronald|roy|russell|ruth|ryan|samantha|samuel|sandra|sara|sarah|scott|sean|sharon|shirley|sophia|stephanie|stephen|steve|steven|susan|tammy|teresa|theresa|thomas|tim|timothy|todd|tom|tony|tracy|tyler|victoria|vincent|walter|wayne|wendy|william|zachary';

/** A first name and the word after it. "St. Joseph" and "San Jose" are places. */
const FIRST_NAME_AND_NEXT = new RegExp(`(?<!\\b(?:st|saint|san|fort|port|mount|prince)\\.?\\s+)\\b(?:${FIRST_NAMES})\\s+(\\S+)`, 'giu');

/** "George Example University" is named after a person, and "John Example Company" is a business. */
const NAMED_AFTER_A_PERSON = /^\S+\s+\S+\s+(?:university|college|foundation|institute)$/i;

/** What a business calls itself says nothing about who owns it. */
const TRADING_AS = /[\s,]+(?:d\/b\/a|d\.b\.a\.?|dba)\s+/i;

/** A last word that also is a family name, or ends a family's trust, says nothing by itself: "Jane Church". */
const LAST_WORD_OF_A_PERSON = /\s(?:board|church|power|press|town|trust)$/i;

/** "Acme Towers, LLC" is one name, although a comma stands in it. */
const LEGAL_ENDING = /[\s,]+(?:inc(?:orporated)?|l\.?l\.?c|l\.?l\.?p|l\.?p|ltd|corp(?:oration)?|company)\.?$/i;

/** Between the parts of a name that each can be a person: "Acme Wireless (Jane Sample)". */
const BETWEEN_PARTS = /[,;:()/|]|\s[-–—]+\s|\svs?\.?\s/i;

/** What follows one of these can be the employer, town or cause of the person named before it. */
const BEFORE_MORE_DETAIL = /\s(?:at|c\/o|for|from|of|with)\s/i;

/** After an organization's name: "Local 12", "NAB" or the state. */
const ADDS_NO_PERSON = /^(?:[Ll]ocal\s+\d+|\d+|et al\.?|[A-Z]{2,5})$/;

/** Before an organization's full name: "NCTA – The Internet & Television Association". */
const SHORT_FORM = /^[A-Z]{2,}[a-z]*$/;

/**
 * Whether a name is certainly an organization's. Each part has to say so itself, and before any
 * "of" or "for": "Center for Rural Phones" does, and "Jane Sample of Acme Wireless" does not.
 */
function namesOrganization(name: string, saysSo: (text: string) => boolean): boolean {
  const trimmed = name.trim().replace(/^the\s+/i, '');
  if (PERSON_IN_OFFICE.test(trimmed) || PERSONAL_WORDS.test(trimmed)) return false;
  const [owner] = trimmed.split(TRADING_AS);
  const bare = owner.replace(LEGAL_ENDING, '');
  const isBusiness = bare !== owner;
  const isOrganization = (part: string): boolean => {
    if (/^state of\s/i.test(part)) return true;
    const [lead] = part.split(BEFORE_MORE_DETAIL);
    return saysSo(lead.replace(LAST_WORD_OF_A_PERSON, ''));
  };
  const namedAfterPerson = NAMED_AFTER_A_PERSON.test(bare) || (isBusiness && bare.split(/\s+/).length <= 3);
  if (!namedAfterPerson && [...trimmed.matchAll(FIRST_NAME_AND_NEXT)].some(([, next]) => !isOrganization(` ${next}`))) return false;
  const [first, ...others] = bare.split(BETWEEN_PARTS).map((part) => part.trim()).filter(Boolean);
  if (!first) return false;
  const [lead, detail] = bare.split(BEFORE_MORE_DETAIL);
  if (isBusiness && others.length === 0 && (detail === undefined || !/\s/.test(lead))) return true;
  if (!isOrganization(first) && !(SHORT_FORM.test(first) && others.some(isOrganization))) return false;
  return others.every((part) => ADDS_NO_PERSON.test(part) || US_STATE_NAMES.has(part.toLowerCase()) || isOrganization(part));
}

export const isOrganizationParty = (name: string): boolean => namesOrganization(name, (text) => ORGANIZATION_WORDS.test(text));

/** Words of company and campaign names that no court would list as a party's kind. */
const TRADE_WORDS =
  /\b(?:academ(?:y|ies)|action|advocates|airlines|aviation|alarm|americans|broadband|broadcast(?:ers|ing)?|cable|citizens|club|communications?|communit(?:y|ies)|conference|consumers|consortium|consumer reports|credit unions|cusd|division|electric|energy|enterprises|fee report|firm|initiative|holdings|industries|isd|knowledge|labs|librar(?:y|ies)|media|mobility|museum|networks?|police|power|press|radio|satellite|schools|solutions|systems|technolog(?:y|ies)|tele(?:com\w*|phone|vision)|town|tv|unified|usd|utilit(?:y|ies)|wireless)\b/i;

/** One word, which is not an email address: "Lumen", "AT&T". */
const ONE_WORD = /^[\p{L}\d&'’.!+-]+$/u;

/** Signs of a first name, or of a first and a last name without a space: "JaneSample", "J.Sample", "JSample", "jsample85". */
const JOINED_NAMES =
  /\p{Ll}-?\p{Lu}\p{Ll}|\p{Ll}&\p{L}|\p{L}\.(?!(?:com|net|org)$)\p{L}{2}|\p{Ll}\d|^\p{Lu}{2,3}\p{Ll}{3}/u;
const STARTS_WITH_FIRST_NAME = new RegExp(`^(?:${FIRST_NAMES})(?:$|\\p{L}{3})`, 'iu');

/** Parts of company names that are written as one word: "CenturyLink". */
const JOINED_COMPANY = /(?:Broadband|Fiber|Link|Media|Net|Tech|Tel|Wifi)/;

const isCompanyWord = (word: string): boolean =>
  ONE_WORD.test(word) && !STARTS_WITH_FIRST_NAME.test(word) && (!JOINED_NAMES.test(word) || (JOINED_COMPANY.test(word) && !/[.\d&]/.test(word)));

export const NAME_NOT_SHOWN = 'Name not shown';

/**
 * The name to show for whoever sent a paper to an agency. Agencies take comments from anyone and
 * don't say who is a private person, so a name that could be one is not shown. "&" and digits say
 * nothing: couples write "John & Jane Sample". One word ("Lumen") is never a person's full name.
 */
export function shownFilerName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || isCompanyWord(trimmed)) return trimmed;
  return namesOrganization(trimmed, (text) => ORGANIZATION_WORDS.test(text) || TRADE_WORDS.test(text)) ? trimmed : NAME_NOT_SHOWN;
}

const CHAMBER_OF_CONGRESS = /^(?:(?:U\.S\.|United States) )?(?:House of Representatives|House|Senate)$/i;

export const isChamberOfCongress = (name: string): boolean => CHAMBER_OF_CONGRESS.test(name.trim());
