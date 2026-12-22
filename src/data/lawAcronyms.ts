/**
 * Well-known short names of federal laws, each with the law it stands for as the U.S. Code's
 * popular name index lists it. A law is said to be "commonly called" a short name only when it is
 * listed here: many other laws share the same initials (the Air Corps Act is not the ACA).
 */
const LAWS_BY_ACRONYM: Readonly<Record<string, readonly string[]>> = {
  aca: ['Patient Protection and Affordable Care Act', 'Affordable Care Act'],
  ada: ['Americans with Disabilities Act of 1990'],
  apa: ['Administrative Procedure Act'],
  caa: ['Clean Air Act'],
  cares: ['Coronavirus Aid, Relief, and Economic Security Act'],
  cercla: ['Comprehensive Environmental Response, Compensation, and Liability Act of 1980'],
  cfaa: ['Computer Fraud and Abuse Act of 1986'],
  chips: ['CHIPS Act of 2022', 'CHIPS and Science Act of 2022'],
  cobra: ['Consolidated Omnibus Budget Reconciliation Act of 1985'],
  coppa: ["Children's Online Privacy Protection Act of 1998"],
  cwa: ['Clean Water Act', 'Federal Water Pollution Control Act'],
  dmca: ['Digital Millennium Copyright Act'],
  ecoa: ['Equal Credit Opportunity Act'],
  erisa: ['Employee Retirement Income Security Act of 1974'],
  esa: ['Endangered Species Act of 1973'],
  fara: ['Foreign Agents Registration Act of 1938'],
  fcra: ['Fair Credit Reporting Act'],
  fdcpa: ['Fair Debt Collection Practices Act'],
  ferpa: ['Family Educational Rights and Privacy Act of 1974'],
  fisa: ['Foreign Intelligence Surveillance Act of 1978'],
  flsa: ['Fair Labor Standards Act of 1938'],
  fmla: ['Family and Medical Leave Act of 1993'],
  foia: ['Freedom of Information Act'],
  ftca: ['Federal Tort Claims Act'],
  gca: ['Gun Control Act of 1968'],
  glba: ['Gramm-Leach-Bliley Act'],
  hipaa: ['Health Insurance Portability and Accountability Act of 1996'],
  hitech: ['Health Information Technology for Economic and Clinical Health Act'],
  idea: ['Individuals with Disabilities Education Act'],
  ira: ['Inflation Reduction Act of 2022'],
  lda: ['Lobbying Disclosure Act of 1995'],
  nepa: ['National Environmental Policy Act of 1969'],
  nfa: ['National Firearms Act'],
  nlra: ['National Labor Relations Act'],
  osha: ['Occupational Safety and Health Act of 1970'],
  phsa: ['Public Health Service Act'],
  pslra: ['Private Securities Litigation Reform Act of 1995'],
  rcra: ['Resource Conservation and Recovery Act of 1976'],
  respa: ['Real Estate Settlement Procedures Act of 1974'],
  rico: ['Racketeer Influenced and Corrupt Organizations Act (RICO)'],
  sdwa: ['Safe Drinking Water Act', 'Safe Drinking Water Act of 1974'],
  tcpa: ['Telephone Consumer Protection Act of 1991'],
  tila: ['Truth in Lending Act'],
  ucmj: ['Uniform Code of Military Justice'],
  vawa: ['Violence Against Women Act of 1994'],
  vra: ['Voting Rights Act of 1965'],
  warn: ['Worker Adjustment and Retraining Notification Act'],
  wioa: ['Workforce Innovation and Opportunity Act'],
};

const nameKey = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const NAME_KEYS = new Map(
  Object.entries(LAWS_BY_ACRONYM).map(([acronym, names]) => [acronym, new Set(names.map(nameKey))])
);

/** True when this law is the one that the short name stands for. */
export function isCommonlyCalled(lawName: string, acronym: string): boolean {
  return NAME_KEYS.get(acronym.toLowerCase())?.has(nameKey(lawName)) ?? false;
}

export { LAWS_BY_ACRONYM };
