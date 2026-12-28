/** Names the "strip the initials" rule cannot read. */
const IRREGULAR_NAMES: Record<string, string | undefined> = {
  SDOConnor: 'O’Connor',
  WVanDevanter: 'Van Devanter',
};

/** The source writes initials and surname together: "KBJackson", "JHarlan2". */
export function justiceSurname(raw: string): string {
  const name = raw.trim();
  return IRREGULAR_NAMES[name] ?? name.replace(/^[A-Z]+(?=[A-Z][a-z])/, '').replace(/\d+$/, '');
}

/** Issue areas as defined in the Supreme Court Database codebook. */
export const SCDB_ISSUE_AREAS: Record<number, string | undefined> = {
  1: 'Criminal procedure',
  2: 'Civil rights',
  3: 'First Amendment',
  4: 'Due process',
  5: 'Privacy',
  6: 'Attorneys',
  7: 'Unions',
  8: 'Economic activity',
  9: 'Judicial power',
  10: 'Federalism',
  11: 'Interstate relations',
  12: 'Federal taxation',
  13: 'Miscellaneous',
  14: 'Private action',
};
