/**
 * Words that only the names of organizations and governments have. Many people who sue the
 * government or write to it are private, so a name without one of these is not shown.
 */
const ORGANIZATION_WORDS =
  /\b(?:agency|administration|alliance|association|authority|board|bureau|cent(?:er|re)|church|city|clinic|coalition|college|commission|committee|commonwealth|company|cooperative|corp(?:oration)?|council|county|department|district|federation|foundation|fund|group|health|hospital|inc(?:orporated)?|institute|international|l\.?l\.?c|l\.?l\.?p|l\.?p|law school|league|ltd|ministries|nation(?:al)?|network|office|organization|partners(?:hip)?|project|school|service|services|society|state of|tribe|trust|union|united states|university|u\.s\.)(?=\W|$)/i;

/** Names that hold such a word and still are a person's: "John Smith, Secretary of the Department of Labor". */
const PERSON_IN_OFFICE = /\b(?:secretary|director|commissioner|administrator|attorney general|warden|officers?|ranger|chair(?:man|woman|person)?|president|unknown|(?:john|jane|does?) does?|capacity|personally|estate of|on behalf of|individually)\b/i;

export const isOrganizationParty = (name: string): boolean => ORGANIZATION_WORDS.test(name) && !PERSON_IN_OFFICE.test(name);

/** Words of company and campaign names that no court would list as a party's kind. */
const TRADE_WORDS =
  /\b(?:academ(?:y|ies)|action|alarm|america|americans?|broadband|broadcast(?:ers|ing)?|cable|citizens|club|communications?|communit(?:y|ies)|consumers?|electric|energy|enterprises|firm|for|global|holdings|industries|isd|knowledge|labs?|librar(?:y|ies)|media|museum|networks?|of|police|policy|power|press|public|radio|satellite|schools|solutions|systems|technolog(?:y|ies)|tele(?:com\w*|phone|vision)|the|town|tv|utilit(?:y|ies)|wireless)\b/i;

export const NAME_NOT_SHOWN = 'Name not shown';

/**
 * The name to show for whoever sent a paper to an agency. Agencies take comments from anyone and
 * don't say who is a private person, so a name that could be one is not shown. One word ("Lumen")
 * or a digit or "&" ("AT&T") is never a person's full name.
 */
export function shownFilerName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || !/\s/.test(trimmed) || /[&\d]/.test(trimmed)) return trimmed;
  if (PERSON_IN_OFFICE.test(trimmed)) return NAME_NOT_SHOWN;
  return ORGANIZATION_WORDS.test(trimmed) || TRADE_WORDS.test(trimmed) ? trimmed : NAME_NOT_SHOWN;
}

const CHAMBER_OF_CONGRESS = /^(?:(?:U\.S\.|United States) )?(?:House of Representatives|House|Senate)$/i;

export const isChamberOfCongress = (name: string): boolean => CHAMBER_OF_CONGRESS.test(name.trim());
