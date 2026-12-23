const LISTED_NAME = /^((?:Sen|Rep|Del|Resident Commissioner|Res\. Comm)\.?) ([^,[]+), ([^[]+?)(?: \[([^\]]*)\])?$/;

/** The bill records list sponsors as "Sen. Murkowski, Lisa [R-AK]"; a sentence needs "Sen. Lisa Murkowski". */
export function formatSponsorInSentence(name: string): string {
  const parts = name.match(LISTED_NAME);
  if (!parts) return name;
  const [, office, last, rest] = parts;
  const [, first, suffix] = rest.match(/^(.*?),? (Jr\.|Sr\.|II|III|IV)$/) ?? [null, rest, ''];
  return [office, first, last, suffix].filter(Boolean).join(' ');
}

/** The same with party and state, for lists: "Sen. Lisa Murkowski (R-AK)". */
export function formatSponsorName(name: string): string {
  const seat = name.match(LISTED_NAME)?.[4];
  return seat ? `${formatSponsorInSentence(name)} (${seat})` : formatSponsorInSentence(name);
}
