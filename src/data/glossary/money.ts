/** Lobbying, campaign money, federal spending, companies and drug payments. */
import type { GlossaryEntry } from '../../types/glossary.ts';

export const MONEY_TERMS: GlossaryEntry[] = [
  {
    term: 'In-house expenses',
    definition: 'What an organization reports spending on its own lobbying, such as pay for lobbyists on its staff. The total can include fees it paid to outside lobbying firms, so it overlaps with firm income.',
    forms: ['in-house lobbying expense', 'in-house lobbying cost', 'in-house lobbying', 'in-house costs'],
  },
  {
    term: 'Firm income',
    definition: 'What outside lobbying firms report being paid by their clients. The same money can also appear in a client’s in-house expenses, so the two should not be added together.',
    forms: ['lobbying firm income', 'outside firm income'],
  },
  {
    term: 'Lobbying firm',
    definition: 'A company that other organizations hire to lobby for them.',
  },
  {
    term: 'Registrant',
    definition: 'The person or organization that filed a registration. In lobbying records it is the firm or organization that lobbies. In foreign agent records it is the person or firm working for the foreign client.',
  },
  {
    term: 'Foreign agent',
    definition: 'A person or firm in the U.S. that represents a foreign government, party, company or person and has to register with the Justice Department. Being registered is not a sign of wrongdoing.',
  },
  {
    term: 'Foreign client',
    definition: 'The foreign government, party, company or person that a registered foreign agent works for. The law calls it a “foreign principal”.',
    forms: ['foreign principal'],
  },
  {
    term: 'Conviction disclosure',
    definition: 'Lobbyists have to report past convictions for certain crimes, such as bribery, embezzlement and fraud, in the reports they file with Congress.',
  },
  {
    term: 'Outside spending',
    definition: 'Money spent for or against a candidate by groups and people who are not the campaign and did not coordinate with it. The FEC calls these “independent expenditures”.',
    forms: ['independent expenditure', 'outside spender'],
  },
  {
    term: 'Super PAC',
    definition: 'A political committee that can raise and spend unlimited sums for or against candidates, but cannot give money to them or coordinate its spending with them.',
  },
  {
    term: 'Leadership PAC',
    definition: 'A political committee set up by a candidate or officeholder that is separate from their own campaign. It is often used to support other candidates.',
  },
  {
    term: 'Joint fundraising committee',
    definition: 'A committee that two or more candidates, parties or PACs set up to raise money together and share it by an agreed formula.',
    forms: ['joint fundraising'],
  },
  {
    term: 'Connected organization',
    definition: 'The group that a political committee names as the one behind it or tied to it, such as a company, a union or a trade association.',
  },
  {
    term: 'Cash on hand',
    definition: 'The money a political committee still had at the end of the reporting period.',
  },
  {
    term: 'Election cycle',
    definition: 'The two years ending with a federal election year. The 2024 cycle covers 2023 and 2024.',
    prosePattern: '\\b[Ee]lection cycles?\\b|(?<=\\b20\\d\\d )cycle\\b',
  },
  {
    term: 'Schedule A',
    definition: 'The part of a political group’s report that lists money received and who gave it.',
    prosePattern: '\\bSchedule A\\b',
  },
  {
    term: 'Schedule B',
    definition: 'The part of a political group’s report that lists money paid out and who received it.',
    prosePattern: '\\bSchedule B\\b',
  },
  {
    term: 'Form 8872',
    definition: 'The report in which a Section 527 political organization tells the IRS what it raised and spent.',
  },
  {
    term: 'Administrative fine',
    definition: 'A penalty the FEC sets, using a published formula, when a political committee files a report late or not at all.',
  },
  {
    term: 'Outlays',
    definition: 'Money the government actually paid out during the period.',
    prosePattern: '\\b[Oo]utlays?\\b',
  },
  {
    term: 'Obligated',
    definition: 'Money the government has legally committed to pay, for example by signing a contract or awarding a grant. The payment itself can come later.',
    forms: ['net obligation', 'obligated amount'],
  },
  {
    term: 'Mandatory spending',
    definition: 'Federal spending set by standing law instead of yearly funding bills. Social Security and Medicare are the largest examples.',
    forms: ['(mandatory)', 'mandatory program'],
  },
  {
    term: 'Discretionary spending',
    definition: 'Federal spending that Congress decides each year in funding bills, such as most defense, education and research money.',
    forms: ['(discretionary)', 'nondefense discretionary', 'defense discretionary', 'discretionary program'],
  },
  {
    term: 'Net interest',
    definition: 'What the government pays in interest on its debt, minus the interest it receives.',
  },
  {
    term: 'Deficit',
    definition: 'The amount by which federal spending exceeds revenue in a year. The debt is what has built up over all years.',
    prosePattern: '\\b(?:[Ff]ederal |[Bb]udget )?[Dd]eficits?\\b(?! [Hh]yperactivity|/)',
  },
  {
    term: 'Gross debt',
    definition: 'Everything the federal government owes, including what it owes to its own trust funds, such as Social Security’s.',
    forms: ['gross federal debt', 'total public debt'],
  },
  {
    term: 'Appropriations',
    definition: 'Laws that give agencies permission to spend money.',
  },
  {
    term: 'Bid protest',
    definition: 'A challenge by a company to how an agency ran or decided a contract competition. The GAO rules on many of them.',
  },
  {
    term: 'Solicitation',
    definition: 'An agency’s published request for companies to offer goods or services.',
    prosePattern: '\\b[Ss]olicitation(?: number)?\\b',
  },
  {
    term: 'SAM.gov exclusion',
    definition: 'A record that a person or company is barred from getting new federal contracts, or certain other federal aid, for a set time or until the bar is lifted.',
    forms: ['federal exclusion', 'exclusion record'],
  },
  {
    term: 'Subsidiary',
    definition: 'A company that another company, its parent, owns or controls.',
    forms: ['subsidiaries'],
  },
  {
    term: 'Parent company',
    definition: 'A company that owns or controls other companies.',
    forms: ['parent companies'],
  },
  {
    term: '10-K',
    definition: 'The yearly report a public company files with the SEC on its business, finances and risks.',
    forms: ['Form 10-K'],
  },
  {
    term: '10-Q',
    definition: 'The report a public company files with the SEC after each of the first three quarters of its year.',
    forms: ['Form 10-Q'],
  },
  {
    term: '8-K',
    definition: 'A report a public company files with the SEC soon after a major event, such as a merger or a change of chief executive.',
    forms: ['Form 8-K'],
  },
  {
    term: 'Company insider',
    definition: 'A director, an officer or an owner of more than 10% of a public company. They may trade its stock, but must report it to the SEC. Trading on secret information is a crime, and a report is not a sign of it.',
    forms: ['company insiders', 'insider trade', 'insider trades'],
  },
  {
    term: 'Planned in advance',
    definition: 'The report says the trade followed a plan the insider set up earlier, known as a Rule 10b5-1 plan. It covers the whole report, so a trade in it may still be unplanned.',
    forms: ['10b5-1 plan'],
  },
  {
    term: 'Trading suspension',
    definition: 'An SEC order that stops all trading in a stock for up to 10 trading days, often because public information about the company is missing or may be false.',
    forms: ['trading suspensions'],
  },
  {
    term: 'SEC proceeding',
    definition: 'A case that the SEC decides itself, or before one of its own judges, and not in a federal court. It can end in a fine or a ban from the industry.',
    forms: ['SEC proceedings'],
  },
  {
    term: '10% owner',
    definition: 'An investor who owns more than 10% of a public company’s stock and has to report trades in it to the SEC.',
  },
  {
    term: 'Beneficial owner',
    definition: 'Someone who has the power to vote or sell shares, even if the shares are held in another name.',
    forms: ['beneficial ownership'],
  },
  {
    term: 'Amount range',
    definition: 'Officials report the value of a trade or gift as a range, such as $1,001 to $15,000, so the exact amount is not public.',
    forms: ['reported range'],
  },
  {
    term: 'Periodic transaction report',
    definition: 'The report that members of Congress and senior officials file after a stock trade above $1,000. It is due within 45 days of the trade at the latest.',
    forms: ['transaction report'],
  },
  {
    term: 'Open Payments',
    definition: 'A federal database of what drug and medical device companies pay to doctors, some other clinicians and teaching hospitals.',
    prosePattern: '\\bOpen Payments\\b',
  },
  {
    term: 'General payments',
    definition: 'Payments from drug and device companies to clinicians that are not for research, such as meals, travel, speaking and consulting fees.',
    forms: ['general payment'],
  },
  {
    term: 'Research payments',
    definition: 'Payments from drug and device companies tied to a research study.',
    forms: ['research payment'],
  },
  {
    term: 'Medicare Part B',
    definition: 'The part of Medicare that covers doctor visits, outpatient care and drugs given in a clinic.',
    prosePattern: '\\bMedicare Part B\\b|\\bPart B\\b(?= (?:drugs?|patients?|spending|\\(\\d))',
  },
  {
    term: 'Medicare Part D',
    definition: 'The part of Medicare that covers prescription drugs from a pharmacy.',
    prosePattern: '\\bMedicare Part D\\b|\\bPart D\\b(?= (?:drugs?|patients?|spending|manufacturers?|and Medicaid|\\+|\\(\\d))',
  },
  {
    term: 'Beneficiaries',
    definition: 'The people covered by a program such as Medicare.',
    prosePattern: '\\b(?:[Mm]edicare )?[Bb]eneficiar(?:y|ies)\\b',
  },
  {
    term: 'Before rebates',
    definition: 'Drug makers later pay part of the price back to health plans and states as rebates, which are mostly confidential. The final cost is therefore lower than the figure shown.',
  },
  {
    term: 'Cost report',
    definition: 'The yearly report in which a hospital tells Medicare what it cost to run and what it was paid.',
    forms: ['hospital cost report'],
  },
  {
    term: 'Net patient revenue',
    definition: 'What a hospital expects to be paid for care after discounts and other reductions are taken off its list prices.',
  },
  {
    term: 'Section 515',
    definition: 'A USDA Rural Development direct-loan program financing affordable rural rental apartments, alongside Section 514 farmworker housing. Affordability limits end when loans mature unless renewed.',
    forms: ['Section 514'],
  },
  {
    term: 'Crop insurance subsidy',
    definition: 'The taxpayer-funded share of a farmer’s federal crop insurance premium paid by the USDA Risk Management Agency, separate from disaster indemnities paid after a loss.',
    forms: ['crop insurance subsidies'],
  },
  {
    term: 'MacDonald midpoint',
    definition: 'The farm size at which half of all farmland acres sit on larger farms and half on smaller farms, showing land concentration better than a simple average.',
    forms: ['MacDonald midpoint farm size'],
  },
  {
    term: 'Disclosure suppression (D)',
    definition: 'USDA withholds a county figure marked (D) when publishing it would reveal data for an individual farm. Withheld values are never counted as zero.',
    forms: ['withheld for privacy (D)'],
  },
];
