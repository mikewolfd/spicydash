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
