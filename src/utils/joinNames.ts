/** "1 review", "1,204 reviews". */
export function countOf(value: number, singular: string, plural = `${singular}s`): string {
  return `${value.toLocaleString('en-US')} ${value === 1 ? singular : plural}`;
}

/** Joins names as prose: "A", "A and B", "A, B, and C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

/** Same, but past `limit` names the rest become "N other <noun>". */
export function joinNamesUpTo(names: readonly string[], limit: number, noun: string): string {
  if (names.length <= limit) return joinNames(names);
  return joinNames([...names.slice(0, limit - 1), `${names.length - limit + 1} other ${noun}`]);
}
