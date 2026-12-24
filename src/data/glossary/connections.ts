/** Ownership, ID matching and connection tracing, as shown on the Entities pages. */
import type { GlossaryEntry } from '../../types/glossary.ts';

export const CONNECTION_TERMS: GlossaryEntry[] = [
  {
    term: 'Ultimate controller',
    definition: 'The owner at the top of a chain of companies. SpicyGov works it out from ownership filings, so no single filing has to say it.',
  },
  {
    term: 'α-ICON',
    definition: 'The method used to work out who controls a company. It adds up what each owner holds directly and through other companies.',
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
    term: 'Ownership cycle',
    definition: 'Companies that own shares in each other, so the chain of owners loops back on itself. Working out who is in control takes extra steps.',
    forms: ['cycle-solved majority', 'crossed cycle', 'quarantined cycle', 'cyclic cross-shareholding'],
  },
  {
    term: 'Holding conduit',
    definition: 'A company in the middle of an ownership chain, between a company and its ultimate controller.',
  },
  {
    term: 'Direct parent',
    definition: 'The company one step up in the ownership chain.',
  },
  {
    term: 'Crosswalk identifier',
    definition: 'The ID numbers that different agencies and registries use for the same organization or person, matched to each other.',
    forms: ['crosswalk'],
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
    term: 'Tier-2',
    expansion: 'Less certain identity',
    definition: 'A name known from a weaker source, such as a state company registration, with no federal record confirming it. It is kept apart from the others.',
    forms: ['Tier-2 reference'],
  },
  {
    term: 'Assumed open',
    definition: 'A company role from SEC insider filings with no recorded end. It is treated as current, but the person may have left.',
    forms: ['assumed_open', 'inferred-open'],
  },
  {
    term: 'Strict link',
    definition: 'A current connection that does not rely on an assumption and that sources do not dispute.',
  },
  {
    term: 'Primary source',
    definition: 'The connection comes from an official filing or registry. SpicyGov did not calculate it.',
  },
  {
    term: 'Hop',
    definition: 'One step from a name to another it is directly connected to. Two names that share a connection are two hops apart.',
    prosePattern: '(?<![\\w-])(?:\\d+[- ][Hh]ops?|[Mm]ax hops|[Hh]op limit)(?![\\w-])',
  },
  {
    term: 'Hub cap',
    definition: 'Names with more connections than this are skipped when looking for a path, because a link through them says little.',
    forms: ['hub-capped'],
  },
  {
    term: 'BiBFS',
    expansion: 'Bidirectional breadth-first search',
    definition: 'A way to find the shortest path between two names: search outward from both at once until the searches meet.',
  },
  {
    term: 'DBA',
    expansion: 'Doing business as',
    definition: 'A trade name a company uses that differs from its legal name.',
    forms: ['DBAs'],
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
  {
    term: 'CHOW',
    expansion: 'Change of ownership',
    definition: 'The sale or transfer of a health care provider, such as a hospital or nursing home, reported to Medicare.',
    prosePattern: '(?<![\\w-])CHOWs?(?![\\w-])',
  },
];
