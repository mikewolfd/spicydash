/** Ownership, ID matching and connection tracing, as shown on the Entities pages. */
import type { GlossaryEntry } from '../../types/glossary.ts';
import { SITE_NAME } from '../siteName.ts';

export const CONNECTION_TERMS: GlossaryEntry[] = [
  {
    term: 'Ultimate controller',
    definition: `The owner at the top of a chain of companies. ${SITE_NAME} works it out from ownership filings, so no single filing has to say it.`,
  },
  {
    term: 'Integrated share',
    definition: 'How much of a company one owner holds in total: what it owns directly plus what it owns through other companies.',
    forms: ['integrated direct and indirect'],
  },
  {
    term: 'Sole majority',
    definition: 'One owner holds at least half of the company, counting what it owns through other companies.',
  },
  {
    term: 'Blocking minority',
    definition: 'A stake of at least 25% that is not a majority. A stake that size can often stop major company decisions.',
  },
  {
    term: 'Less certain',
    definition: 'A name that we could not match to a confirmed company or person. It may be the same as another name here, but we keep it apart.',
    prosePattern: '(?<![\\w-])Less certain(?: identity)?(?![\\w-])',
  },
  {
    term: 'May have ended',
    definition: 'A company role or government appointment with no recorded end. The records do not show whether the person has left.',
    prosePattern: '(?<![\\w-])May have ended(?![\\w-])',
  },
  {
    term: 'E1',
    expansion: 'Strongest match',
    definition: 'How sure an ID match is, from E1 to E5. E1 means the publisher runs both ID systems and states the match itself.',
    prosePattern: '(?!)',
  },
  {
    term: 'E2',
    expansion: 'Match from one publisher',
    definition: 'How sure an ID match is, from E1 to E5. E2 means one publisher gives the other ID in an official filing.',
    prosePattern: '(?!)',
  },
  {
    term: 'E3',
    expansion: 'Match from a third party',
    definition: 'How sure an ID match is, from E1 to E5. E3 means a separate institution’s list links the two IDs.',
    prosePattern: '(?!)',
  },
  {
    term: 'E4',
    expansion: 'Match made by review',
    definition: 'How sure an ID match is, from E1 to E5. E4 means a reviewer matched the IDs and cited public records.',
    prosePattern: '(?!)',
  },
  {
    term: 'E5',
    expansion: 'Inferred match',
    definition: 'How sure an ID match is, from E1 to E5. E5 is the least certain: it was worked out from other matches or by a rule.',
    prosePattern: '(?!)',
  },
  {
    term: 'LEI',
    expansion: 'Legal Entity Identifier',
    definition: 'A 20-character ID, used worldwide, for companies and other organizations that take part in financial deals.',
  },
  {
    term: 'GLEIF',
    expansion: 'Global Legal Entity Identifier Foundation',
    definition: 'The nonprofit that runs the worldwide system of company IDs called LEIs.',
  },
  {
    term: 'ROR',
    expansion: 'Research Organization Registry',
    definition: 'A public list that gives universities and other research organizations an ID.',
  },
];
