import type { EntityArchetypeId } from '../types/navigation';

export interface SearchStartGroup {
  title: string;
  /** What to type to find a record like these. */
  hint: string;
  records: readonly { archetype: EntityArchetypeId; key: string; label: string }[];
}

// The two party leaders in the Senate, by last name, so the examples favor neither party. Both
// terms end in January 2029. No titles here: who leads the majority changes.
export const LAWMAKER_EXAMPLES: SearchStartGroup['records'] = [
  { archetype: 'member-of-congress', key: 'S000148', label: 'Chuck Schumer' },
  { archetype: 'member-of-congress', key: 'T000250', label: 'John Thune' },
];

// Keys are published identifiers or official names, which stay the same between releases.
export const SEARCH_START_GROUPS: readonly SearchStartGroup[] = [
  {
    title: 'Lawmakers',
    hint: 'Type a name, or a state such as “Ohio senators”. See votes, bills, committees and ratings.',
    records: LAWMAKER_EXAMPLES,
  },
  {
    title: 'Bills and laws',
    hint: 'Type a number such as H.R. 1 or Public Law 119-21, or the name of a law.',
    records: [
      { archetype: 'bill-diff', key: '111-hr-3590', label: 'Affordable Care Act' },
      { archetype: 'bill-diff', key: '117-hr-5376', label: 'Inflation Reduction Act' },
    ],
  },
  {
    title: 'Agencies',
    hint: 'Type a name or its initials. See rules, audits and spending.',
    records: [
      {
        archetype: 'federal-agency',
        key: 'urn:ref:federal-register-agency:145',
        label: 'Environmental Protection Agency',
      },
      {
        archetype: 'federal-agency',
        key: 'urn:ref:federal-register-agency:161',
        label: 'Federal Communications Commission',
      },
    ],
  },
  {
    title: 'Rules and orders',
    hint: 'Type a rule’s ID number, or “Executive Order” and its number.',
    records: [
      { archetype: 'executive-order', key: '14067', label: 'Executive Order 14067: digital assets' },
      { archetype: 'federal-rule', key: '2060-AV09', label: 'Power plant emissions rule' },
    ],
  },
  {
    title: 'Companies',
    hint: 'Type a name. See lobbying, contracts, owners and filings.',
    records: [
      { archetype: 'corporate-family', key: 'cik:0000059478', label: 'Eli Lilly' },
    ],
  },
  {
    title: 'Courts and districts',
    hint: 'Type a Supreme Court case, or a district such as TX-07.',
    records: [
      { archetype: 'court-case', key: '2023-015', label: 'Loper Bright v. Raimondo' },
      { archetype: 'place-district', key: 'TX-07', label: 'Texas 7th District' },
    ],
  },
];
