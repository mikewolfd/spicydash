/**
 * How the data gate (scripts/check-data.ts) reads a shown figure and compares it with
 * the value computed from the source.
 */

/** What the site shows: a figure, a text, or a list such as links or record keys. */
export type Shown =
  | { kind: 'figure'; text: string; numericValue?: number }
  | { kind: 'text'; text: string }
  | { kind: 'list'; items: string[] };

/** What the source says. */
export type Truth = number | string | string[];

const SCALE: Record<string, number> = { t: 1e12, trillion: 1e12, b: 1e9, billion: 1e9, m: 1e6, million: 1e6, k: 1e3 };

/** A printed number and the size of its last printed digit: "$7.01T" is 7.01e12, exact to 1e10. */
export function parsePrintedNumber(text: string): { value: number; step: number } | null {
  const m = text
    .trim()
    .match(/^([-−]?)\$?(\d[\d,]*)(?:\.(\d+))?\s*(T|B|M|K|trillion|billion|million)?(?:\s*(?:%|days?|years?))?$/i);
  if (!m) return null;
  const scale = m[4] ? SCALE[m[4].toLowerCase()] : 1;
  const decimals = m[3] ?? '';
  const value = Number(`${m[2].replace(/,/g, '')}.${decimals || '0'}`) * scale;
  return { value: m[1] ? -value : value, step: scale / 10 ** decimals.length };
}

/** Whether a printed number is the source's number. Half the last printed digit is honest rounding; anything more is a different number. */
export function printsValue(printed: { value: number; step: number }, truth: number): boolean {
  return Math.abs(printed.value - truth) <= printed.step / 2 + Math.abs(truth) * 1e-9;
}

function compareNumber(shown: Shown, truth: number): string | null {
  if (truth === 0) return 'the source gives 0, so this case proves nothing; choose another record or figure';
  if (shown.kind !== 'figure') return `a ${shown.kind} is shown where a figure is expected`;
  const printed = parsePrintedNumber(shown.text);
  if (!printed) return `shows "${shown.text}", which is not a number; the source gives ${truth}`;
  if (!printsValue(printed, truth)) return `shows ${shown.text}, the source gives ${truth}`;
  if (shown.numericValue !== undefined && Math.abs(shown.numericValue - truth) > Math.max(0.5, Math.abs(truth) * 1e-6)) {
    return `prints ${shown.text} but carries the value ${shown.numericValue}; the source gives ${truth}`;
  }
  return null;
}

function compareList(shown: Shown, truth: string[]): string | null {
  if (truth.length === 0) return 'the source gives an empty list, so this case proves nothing; choose another record';
  if (shown.kind !== 'list') return `a ${shown.kind} is shown where a list is expected`;
  const have = new Set(shown.items);
  const want = new Set(truth);
  const missing = [...want].filter((x) => !have.has(x));
  const extra = [...have].filter((x) => !want.has(x));
  if (missing.length + extra.length === 0 && shown.items.length === truth.length) return null;
  const parts = [
    missing.length > 0 ? `${missing.length} missing (${missing.slice(0, 4).join(', ')})` : '',
    extra.length > 0 ? `${extra.length} not in the source (${extra.slice(0, 4).join(', ')})` : '',
    `${shown.items.length} shown, ${truth.length} in the source`,
  ];
  return parts.filter(Boolean).join('; ');
}

/** Null when the site shows the truth, else what differs. */
export function compareWithSource(shown: Shown | null, truth: Truth): string | null {
  if (!shown) return `not shown; the source gives ${Array.isArray(truth) ? `${truth.length} items` : truth}`;
  if (typeof truth === 'number') return compareNumber(shown, truth);
  if (Array.isArray(truth)) return compareList(shown, truth);
  if (!truth) return 'the source gives an empty text, so this case proves nothing; choose another record';
  if (shown.kind === 'list') return `a list is shown where the text "${truth}" is expected`;
  return shown.text === truth ? null : `shows "${shown.text}", the source gives "${truth}"`;
}
