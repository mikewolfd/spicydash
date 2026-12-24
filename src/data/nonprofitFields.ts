/** The IRS's codes for what a tax-exempt group does and under which rule it is exempt. */

/** The first letter of a code in the National Taxonomy of Exempt Entities. */
const FIELDS: Record<string, string> = {
  A: 'Arts and culture', B: 'Education', C: 'Environment', D: 'Animals', E: 'Health care', F: 'Mental health', G: 'Diseases and disorders',
  H: 'Medical research', I: 'Crime and legal aid', J: 'Jobs and work', K: 'Food and farming', L: 'Housing', M: 'Public safety and disaster relief',
  N: 'Recreation and sports', O: 'Youth development', P: 'Human services', Q: 'International affairs', R: 'Civil rights and advocacy',
  S: 'Community improvement', T: 'Grantmaking and foundations', U: 'Science and technology', V: 'Social science', W: 'Public affairs',
  X: 'Religion', Y: 'Member benefits, such as pensions and insurance',
};

/** What people call the groups under each number of section 501(c) of the tax law. */
const KINDS: Record<string, string> = {
  2: 'title-holding company', 3: 'charity', 4: 'social welfare group', 5: 'labor or farm group', 6: 'business league', 7: 'social club',
  8: 'fraternal society', 9: 'employees’ benefit association', 10: 'fraternal society', 12: 'mutual utility or insurer', 13: 'cemetery company', 14: 'credit union',
  15: 'small insurer', 19: 'veterans’ group',
};

export const fieldOfNonprofit = (nteeCode: string): string => FIELDS[nteeCode.trim().charAt(0).toUpperCase()] ?? '';

/** "501(c)(3) charity", or empty when the IRS list does not say. */
export function kindOfNonprofit(subsection: string): string {
  const number = Number(subsection);
  if (!Number.isInteger(number) || number < 1 || number > 29) return '';
  return [`501(c)(${number})`, KINDS[number]].filter(Boolean).join(' ');
}
