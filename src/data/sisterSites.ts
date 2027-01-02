import { CONSULTING_NAME, SITE_NAME } from './siteName.ts';

/** A site that answers questions this one doesn't. Its name, address and credit live only here. */
export interface SisterSite {
  name: string;
  url: string;
  /** The question it answers, for a reader who has never seen it. */
  about: string;
  /** Who makes it. */
  credit: string;
}

export const SISTER_SITES = {
  elections: {
    name: 'Data and Democracy',
    url: 'https://vote.civictechdc.org/',
    about:
      'How were elections run where you live? See how many mail ballots were rejected, how many people were taken off voter lists, and whether polling places had enough staff.',
    credit: `Made by Civic Tech DC and sponsored by ${CONSULTING_NAME}, which is run by the maker of ${SITE_NAME}.`,
  },
  congress: {
    name: `${SITE_NAME} Congress`,
    url: 'https://congress.govdataatlas.com/',
    about:
      'Who did Congress hear from? Follow a bill to the hearings behind it, or a hearing to the bills that came next.',
    credit:
      'Its hearing records come from Congressional Tech, a Civic Tech DC project in partnership with the American Governance Institute.',
  },
  reference: {
    name: 'RefSpec',
    url: 'https://ref.formspec.org/',
    about: 'Look up the official names, definitions and codes used across government records.',
    credit: 'The reference dictionary links each definition to its source.',
  },
  regulations: {
    name: `${SITE_NAME} Rules`,
    url: 'https://govdataatlas.com/rules/',
    about: 'Follow proposed rules, final rules, public inspection filings, and public comments across federal agencies.',
    credit: `Made by ${CONSULTING_NAME} from official Federal Register, Regulations.gov, OIRA, and GAO public records.`,
  },
} as const satisfies Record<string, SisterSite>;
