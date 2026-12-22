/**
 * The rules of the UX gate (scripts/check-ux.ts), as plain functions on what was read
 * from the page, so tests can feed them a bad page without a browser.
 */
import type { GateFailure } from './browserGate.ts';

const CLS_LIMIT = 0.05;
const SCROLL_RESTORE_TOLERANCE_PX = 40;

type Problem = [isBroken: boolean, check: string, detail: string];

function collect(problems: Problem[]): GateFailure[] {
  return problems.filter(([isBroken]) => isBroken).map(([, check, detail]) => ({ check, detail }));
}

export interface ComboboxFacts {
  activeOption: string | null;
  spokenText: string;
  isOpenAfterEscape: boolean;
}

export function findComboboxProblems(facts: ComboboxFacts): GateFailure[] {
  const check = 'Journey 1 (Combobox)';
  return collect([
    [!facts.activeOption, check, 'ArrowDown did not set aria-activedescendant on the combobox input.'],
    [!/\d/.test(facts.spokenText), check, `Expected a spoken status with the option count; got "${facts.spokenText}".`],
    [facts.isOpenAfterEscape, check, 'Pressing Escape did not close the combobox listbox.'],
  ]);
}

export function findFocusProblems(atOnce: string, afterLoad: string): GateFailure[] {
  return collect([
    [atOnce !== 'H1' || afterLoad !== 'H1', 'Focus on H1 after click', `Focus must be on the heading at once and after loading; got ${atOnce}, then ${afterLoad}.`],
  ]);
}

export function findLostFilterProblems(before: string, afterBack: string): GateFailure[] {
  const filterOf = (hash: string) => new URLSearchParams(hash.split('?')[1] ?? '').get('type');
  return collect([
    [!filterOf(before) || filterOf(before) !== filterOf(afterBack), 'Journey 2 (Search ?type= filter)', `The filter must survive Back: before="${before}", after="${afterBack}".`],
  ]);
}

export function findScrollRestoreProblems(before: number, afterBack: number): GateFailure[] {
  return collect([
    [
      !(Math.abs(afterBack - before) <= SCROLL_RESTORE_TOLERANCE_PX),
      'Journey 3 (Back scroll restore)',
      `Expected a scroll position within ${SCROLL_RESTORE_TOLERANCE_PX}px of ${before}; got ${afterBack}.`,
    ],
  ]);
}

export interface NotFoundFacts {
  h1Count: number;
  h1Text: string;
  bodyText: string;
  retryCount: number;
}

export function findNotFoundPageProblems(label: string, facts: NotFoundFacts): GateFailure[] {
  const check = `Journey 4 (${label})`;
  const length = facts.bodyText.trim().length;
  const saysNotFound = /\b(?:not found|couldn.t find|doesn.t exist|no matching|unknown)\b/i.test(facts.bodyText);
  return collect([
    [facts.h1Count !== 1 || !facts.h1Text || length < 40, check, `Rendered blank or without a single H1 (h1Count=${facts.h1Count}, textLen=${length}).`],
    [!saysNotFound, check, 'Did not render honest Not Found wording.'],
    [facts.retryCount > 0, check, 'Rendered a Retry / Try again button on a Not Found view.'],
  ]);
}

export interface LandmarkFacts {
  headers: number;
  mains: number;
  footers: number;
  h1s: number;
  hasSkipLink: boolean;
}

export function findDirectProfileProblems(bodyText: string, landmarks: LandmarkFacts): GateFailure[] {
  const { headers, mains, footers, h1s, hasSkipLink } = landmarks;
  return collect([
    [/back to search/i.test(bodyText), 'Journey 5 (Direct profile back label)', 'Direct profile load incorrectly rendered "Back to search".'],
    [[headers, mains, footers, h1s].some((n) => n !== 1) || !hasSkipLink, 'Journey 6 (Landmarks & skip link)', `Landmark mismatch: ${JSON.stringify(landmarks)}`],
  ]);
}

export interface MatrixFacts {
  /** Not a number when the browser did not measure it, which fails. */
  cls: number;
  shifts: unknown[];
  scrollWidth: number;
  innerWidth: number;
  h1Count: number;
  thirdPartyHosts: string[];
  apiCallCounts: ReadonlyMap<string, number>;
  axeViolations: Array<{ id: string; impact: string; count: number; sample: string }>;
}

export function findMatrixProblems(tag: string, facts: MatrixFacts): GateFailure[] {
  const repeated = [...facts.apiCallCounts].filter(([, count]) => count > 1).map(([url, count]) => `${url} (x${count})`);
  const axe = facts.axeViolations.map((v) => `${v.id}[${v.impact}]x${v.count}: ${v.sample}`);
  return collect([
    [!(facts.cls <= CLS_LIMIT), `CLS (${tag})`, `CLS ${facts.cls} must be at most ${CLS_LIMIT} (shifts=${JSON.stringify(facts.shifts.slice(0, 3))})`],
    [facts.scrollWidth > facts.innerWidth, `Sideways scroll (${tag})`, `scrollWidth ${facts.scrollWidth}px > innerWidth ${facts.innerWidth}px`],
    [facts.h1Count !== 1, `Single H1 (${tag})`, `Expected 1 <h1>, found ${facts.h1Count}`],
    [facts.thirdPartyHosts.length > 0, `Zero 3P hosts before click (${tag})`, `Contacted third-party hosts: ${facts.thirdPartyHosts.join(', ')}`],
    [repeated.length > 0, `No duplicate API calls (${tag})`, `Duplicate GETs: ${repeated.join(', ')}`],
    [axe.length > 0, `axe-core WCAG 2.2 AA (${tag})`, axe.join(' | ')],
  ]);
}

/** Names that only the data pipeline needs: hashes, record keys, positions in a source file. */
const INTERNAL_COLUMN_RE =
  /^_|(?:^|_)(?:sha256|md5|hash|checksum|digest|fingerprint|uuid|guid|urn|json|blob|payload|locator|pointer|record_id|snapshot_id|observation_id|commit_sha|release_id|row_index|ingest\w*|extracted_at|loaded_at)$/;

/** Internal columns among the headers of a source-table preview, however they are written. */
export function findInternalColumns(headers: string[]): string[] {
  return headers.filter((h) => INTERNAL_COLUMN_RE.test(h.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_')));
}

export function findDrawerProblems(slug: string, headers: string[], isOpenAfterEscape: boolean): GateFailure[] {
  const check = `Source drawer (${slug})`;
  const leaked = findInternalColumns(headers);
  return collect([
    [headers.length === 0, check, 'The preview shows no columns, so nothing could be checked'],
    [leaked.length > 0, check, `Internal columns in the default view: ${leaked.join(', ')}`],
    [isOpenAfterEscape, check, 'Escape does not close the drawer'],
  ]);
}
