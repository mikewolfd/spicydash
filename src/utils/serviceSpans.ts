export interface ServiceSpan {
  start: string;
  end: string;
}

/** "1981–present", or one year for service that began and ended in it. */
export function yearsServed(start: string, end: string): string {
  const [from, to] = [start.slice(0, 4), end === 'present' ? end : end.slice(0, 4)];
  return from === to ? from : `${from}–${to}`;
}

const DAY_MS = 86_400_000;
const MAX_GAP_DAYS = 31;
/** Before 1935 a term began on March 4, but many are dated from the first session, in December. */
const MAX_EARLY_GAP_DAYS = 300;

function isUnbroken(end: string, nextStart: string): boolean {
  if (!end) return true;
  const gapDays = (Date.parse(nextStart) - Date.parse(end)) / DAY_MS;
  return Number.isFinite(gapDays) && gapDays <= (nextStart < '1935' ? MAX_EARLY_GAP_DAYS : MAX_GAP_DAYS);
}

/**
 * The unbroken times that someone served, oldest first. Someone who left and came back gets one
 * for each time, or the years away would count as service. An empty end is a term still open.
 */
export function serviceSpans(terms: readonly ServiceSpan[]): ServiceSpan[] {
  const spans: ServiceSpan[] = [];
  for (const { start, end } of terms.filter((t) => t.start).sort((a, b) => a.start.localeCompare(b.start))) {
    const last = spans.at(-1);
    if (last && isUnbroken(last.end, start)) {
      if (!end || (last.end && end > last.end)) last.end = end;
    } else spans.push({ start, end });
  }
  return spans;
}
