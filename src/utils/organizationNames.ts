import { US_STATE_BY_ABBR } from './districtParser.ts';

const US_STATE_NAMES = new Set(Object.values(US_STATE_BY_ABBR).map(({ name }) => name.toLowerCase()));

/**
 * Words that only the names of organizations and governments have. Many people who sue the
 * government or write to it are private, so a name without one of these is not shown.
 */
const ORGANIZATION_WORDS =
  /\b(?:agency|administration|alliance|association|authority|board|bureau|cent(?:er|re)s?|chamber|church|city|clinic|coalition|college|commission|committee|commonwealth|company|cooperative|corp(?:oration)?|council|county|department|dept\.?|district|federation|foundation|fund|group|health|hospital|inc(?:orporated)?|institute|international|l\.?l\.?c|l\.?l\.?p|l\.?p|law school|league|lutheran|ltd|ministries|nation(?:al)?|network|office|organization|partners(?:hip)?|project|school|service|services|society|state of|tribe|trust|union|united states|university|u\.s\.)(?=\W|$)/i;

/** Names that hold such a word and still are a person's: "John Smith, Secretary of the Department of Labor". */
const PERSON_IN_OFFICE = /\b(?:secretary|director|commissioner|administrator|attorney general|warden|officers?|ranger|chair(?:man|woman|person)?|president|unknown|(?:john|jane|does?) does?|capacity|personally|estate of|on behalf of|individually)\b/i;

/** Titles that only people have, and trusts that carry a family's name. */
const PERSONAL_WORDS = /\b(?:mr|mrs|ms|dr|rev|pastor|jr|sr|esq|ph\.?d|citizen|comptroller(?! of the currency)|executive(?! (?:branch|committee|council|office))|amateur|operator|member|chief|manager|superintendent(?! of schools)|principal|reviewer|a\/?k\/?a|mayor(?! and\b)|sheriff|professor|(?:family|living|revocable|irrevocable) trust)\b(?!['’]s)/i;

/**
 * Common first names, without those that places and companies often carry (Virginia, Austin). They
 * catch people who write their name straight before their employer's. A rare first name gets past.
 */
const FIRST_NAMES =
  'aaron|abby|abigail|abraham|adam|alan|albert|alejandro|alex|alexander|alfred|ali|alice|alicia|alison|allen|allison|alyssa|amanda|amy|ana|andrea|andrew|andy|angela|angie|anita|ann|anna|anne|annie|anthony|antonio|arthur|ashley|barbara|barry|ben|benjamin|bernard|bernie|bert|beth|betty|beverly|bill|billy|bob|bobby|bonnie|brad|bradley|brandon|brenda|brian|brittany|bruce|bryan|caleb|cameron|carl|carla|carlos|carmen|carol|caroline|carolyn|casey|catherine|cathy|chad|charles|charlie|cheryl|chris|christina|christine|christopher|chuck|cindy|claire|clara|cody|colin|connie|corey|courtney|craig|curtis|cynthia|dan|dana|daniel|danielle|danny|darrell|darren|dave|david|dean|debbie|deborah|debra|denise|dennis|derek|derrick|diana|diane|diego|don|donald|donna|doris|dorothy|doug|douglas|duane|dustin|dylan|earl|ed|eddie|edward|edwin|eileen|elaine|eli|elijah|elizabeth|ellen|emily|emma|eric|erica|erin|ernest|esther|ethan|eugene|eva|evan|evelyn|ezekiel|ezra|felicia|fernando|francis|francisco|frank|fred|gabriel|gail|gary|gene|geoff|geoffrey|george|gerald|gina|glenn|gloria|gordon|grace|greg|gregory|greta|hannah|harold|harry|heather|hector|heidi|helen|henry|holly|howard|ian|isaac|isaiah|ivan|jack|jackie|jacob|jacqueline|jake|james|jamie|jane|janet|janice|jared|jasmine|jason|jay|jean|jeanne|jeff|jeffery|jeffrey|jennifer|jeremiah|jeremy|jerry|jesse|jessica|jesus|jill|jim|jimmy|joan|joanna|joanne|joe|joel|john|johnny|jon|jonathan|jorge|jose|joseph|josh|joshua|josiah|joyce|juan|judah|judith|judy|julia|julie|justin|kaitlyn|karen|karl|kate|katherine|kathleen|kathryn|kathy|katie|kayla|keith|kelly|ken|kenneth|kenny|kevin|kim|kimberly|kristen|kristin|kurt|kyle|larry|laura|lauren|laurie|lawrence|leah|leonard|leslie|liam|lillian|linda|lisa|lloyd|lori|lorraine|louis|louise|lucas|lucy|luis|luke|lynn|malcolm|manuel|marcia|marcus|margaret|margie|maria|marie|marilyn|mario|marjorie|mark|marsha|martha|marvin|mary|matt|matthew|maureen|megan|melanie|melissa|melvin|micah|michael|michelle|miguel|mike|mitchell|molly|monica|nancy|naomi|nate|nathan|nathaniel|neil|nicholas|nick|nicole|nina|noah|nora|norma|norman|olivia|oscar|pam|pamela|pat|patricia|patrick|patty|paul|paula|pedro|peggy|penny|pete|peter|phil|philip|phillip|phyllis|rachel|rafael|ralph|randy|ray|raymond|rebecca|richard|rick|ricky|rita|rob|robbie|robert|roberta|robin|rodney|roger|ron|ronald|ronnie|rosa|roy|russell|ruth|ryan|sally|sam|samantha|sammy|samuel|sandra|sara|sarah|saul|scott|sean|seth|shane|shannon|sharon|shawn|sheila|sherry|shirley|silas|simon|sophia|spencer|stacy|stan|stephanie|stephen|steve|steven|stuart|sue|susan|suzanne|sylvia|tammy|ted|teresa|terri|terry|theresa|thomas|tiffany|tim|timothy|tina|todd|tom|toni|tony|tracy|travis|trevor|troy|tyler|valerie|vanessa|vernon|veronica|vicki|victor|victoria|vincent|vivian|walter|wayne|wendy|wesley|william|yolanda|yvonne|zach|zachary|zack|zeke';

/** A first name and the word after it. "St. Joseph" and "San Jose" are places. */
const FIRST_NAME_AND_NEXT = new RegExp(`(?<!\\b(?:st|saint|san|city of|fort|port|mount|prince)\\.?\\s+)\\b(?:${FIRST_NAMES})\\s+(\\S+)`, 'giu');

/** "George Example University" is named after a person, and "John Example Company" is a business. */
const NAMED_AFTER_A_PERSON = /^\S+\s+\S+\s+(?:university|college|foundation|institute)$/i;

/** What a business calls itself says nothing about who owns it. */
const TRADING_AS = /[\s,]+(?:d\/b\/a|d\.b\.a\.?|dba)\s+/i;

/** A last word that also is a family name, or ends a family's trust, says nothing in a short name: "Jane Church". */
const LAST_WORD_OF_A_PERSON = /^(\s*(?:\S+\s+){0,1}\S*(?<!\b(?:canyon|conservation|land|lutheran|river|safety|wildlife)))\s(?:board|chamber|church|power|press|town|trust)$/i;

/** "Acme Towers, LLC" is one name, although a comma stands in it. */
const LEGAL_ENDING = /[\s,]+(?:inc(?:orporated)?|l\.?l\.?c|l\.?l\.?p|l\.?p|ltd|corp(?:oration)?|company)\.?$/i;

/** Between the parts of a name that each can be a person: "Acme Wireless (Jane Sample)". */
const BETWEEN_PARTS = /[,;:()/|]|\s[-–—]+\s|\s(?:vs?|ex\.? rel(?:ator)?)\.?\s/i;

/** What follows one of these can be the employer, town or cause of the person named before it. */
const BEFORE_MORE_DETAIL = /\s(?:at|c\/o|for|from|of|with)\s/i;

/** The commas of a list in one name: "Bureau of Alcohol, Tobacco, Firearms and Explosives". */
const COMMAS_OF_A_LIST = /,\s+(?=(?:[\w-]+,\s+)*(?:[\w-]+\s+)?(?:and|&)\s)/g;

/** Courts turn some names around: "Kansas, State of". */
const TURNED_AROUND = /^([^,]+),\s+((?:state|commonwealth|city|county|town) of|the)$/i;

/** After an organization's name: "Local 12", "NAB" or the state. */
const ADDS_NO_PERSON = /^(?:(?:[Ll]ocal|LOCAL)(?:\s+[Nn]o\.?)?\s+\d+|\d+|et al\.?|(?:AFL|afl)-(?:CIO|cio)|[Ii]nt['’]l\.?|N\.A\.|[A-Z]{2,5})$/;

/** Before an organization's full name: "NCTA – The Internet & Television Association". */
const SHORT_FORM = /^[A-Z]{2,}[a-z]*$/;

/**
 * Whether a name is certainly an organization's. Each part has to say so itself, and before any
 * "of" or "for": "Center for Rural Phones" does, and "Jane Sample of Acme Wireless" does not.
 */
function namesOrganization(name: string, saysSo: (text: string) => boolean): boolean {
  const trimmed = name.trim().replace(TURNED_AROUND, '$2 $1').replace(/^the\s+/i, '');
  if (PERSON_IN_OFFICE.test(trimmed) || PERSONAL_WORDS.test(trimmed)) return false;
  const [owner] = trimmed.split(TRADING_AS);
  const bare = owner.replace(LEGAL_ENDING, '');
  const isBusiness = bare !== owner;
  const isOrganization = (part: string): boolean => {
    if (/^(?:state|people|friends|regents) of\s|\b(?:board (?:of|for)|chamber of commerce)\b/i.test(part)) return true;
    const [lead] = part.split(BEFORE_MORE_DETAIL);
    return saysSo(lead.replace(LAST_WORD_OF_A_PERSON, '$1'));
  };
  const namedAfterPerson = NAMED_AFTER_A_PERSON.test(bare) || (isBusiness && bare.split(/\s+/).length <= 3);
  if (!namedAfterPerson && [...trimmed.matchAll(FIRST_NAME_AND_NEXT)].some(([, next]) => !isOrganization(` ${next}`))) return false;
  const [first, ...others] = bare.replace(COMMAS_OF_A_LIST, ' ').split(BETWEEN_PARTS).map((part) => part.trim()).filter(Boolean);
  if (!first) return false;
  const [lead, detail] = bare.split(BEFORE_MORE_DETAIL);
  if (isBusiness && others.length === 0 && (detail === undefined || !/\s/.test(lead))) return true;
  if (!isOrganization(first) && !(SHORT_FORM.test(first) && others.some(isOrganization))) return false;
  return others.every((part) => ADDS_NO_PERSON.test(part) || US_STATE_NAMES.has(part.toLowerCase()) || (isBusiness && !/\s/.test(part)) || isOrganization(part));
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
const STARTS_WITH_FIRST_NAME = new RegExp(`^(?:${FIRST_NAMES})(?:$|(?<!eric(?=sson))\\p{L}{3})`, 'iu');

/** Parts of company names that are written as one word: "CenturyLink". */
const JOINED_COMPANY = /(?:Broadband|Fiber|Link|Media|Micro|Net|Tech|Tel|Wifi)/;

const isCompanyWord = (word: string): boolean =>
  US_STATE_NAMES.has(word.toLowerCase()) ||
  (ONE_WORD.test(word) && !STARTS_WITH_FIRST_NAME.test(word) && (!JOINED_NAMES.test(word) || (JOINED_COMPANY.test(word) && !/[.\d&]/.test(word))));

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
