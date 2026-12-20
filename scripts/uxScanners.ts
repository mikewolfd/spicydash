/**
 * CL-UX-1 Part C static checks for citizen-safe error rendering (UX-22, UX-43).
 *
 * Rule 19 (`no-raw-error-render`): UI components under `src/components/` must
 * never render raw exception messages (`err.message`, `error.message`) or raw
 * technical error strings (`Failed to fetch`, `Unexpected token`, `HTTP 4xx/5xx`,
 * `SyntaxError`, etc.). Pass errors through `classifyFetchError` / `AsyncState`.
 */
import { isCodeFile, isTestFile, stripComments } from './dagShared.ts';
import { lineNumberAt, type ViolationItem } from './standardsScanners.ts';

const RAW_ERROR_MEMBER_RE = /\b(?:err|error|e|ex|exception|caught)\s*\??\.\s*message\b/g;

const RAW_ERROR_STRING_RE =
  /['"`][^'"`\n]*(?:\bFailed to fetch\b|\bUnexpected token\b|\bNetworkError\b|\bSyntaxError\b|\bHTTP\s*[45]\d{2}\b|\bInternal Server Error\b)[^'"`\n]*['"`]/gi;

export function findRawErrorRenderViolations(
  relPath: string,
  code: string
): ViolationItem[] {
  if (
    !relPath.startsWith('src/components/') ||
    !isCodeFile(relPath) ||
    isTestFile(relPath)
  ) {
    return [];
  }
  const violations: ViolationItem[] = [];
  const noComments = stripComments(code);

  for (const m of noComments.matchAll(RAW_ERROR_MEMBER_RE)) {
    violations.push({
      rule: 'no-raw-error-render',
      file: relPath,
      line: lineNumberAt(noComments, m.index ?? 0),
      detail: `Do not render raw exception text ("${m[0]}") in UI components; use classifyFetchError and <AsyncState kind="failed" />`,
    });
  }

  for (const m of noComments.matchAll(RAW_ERROR_STRING_RE)) {
    violations.push({
      rule: 'no-raw-error-render',
      file: relPath,
      line: lineNumberAt(noComments, m.index ?? 0),
      detail: `Do not embed raw technical error text (${m[0]}) in UI components; use citizen-safe copy in AsyncState`,
    });
  }

  return violations;
}

const BANNED_JARGON_RE =
  /\b(?:entity graph|archetype|dossier|rollup|verified trails|direct joins|DDK)\b/i;

const READER_TEXT_PROP_RE =
  /\b(?:label|title|subtitle|plainNote|scopeNote|plainSummary|whyItMatters|cardSummary|description|kicker|aria-label|ariaLabel|placeholder|emptyText|heading|ctaLabel|actionLabel|headline|detail|summary|note|caption|tooltip|hint|emptyMessage|helpText)\s*[:=]\s*(['"`])((?:\\.|(?!\1).)*)\1/g;

const JSX_TEXT_BANNED_RE =
  />([^<>{}]*\b(?:entity graph|archetype|dossier|rollup|verified trails|direct joins|DDK)\b[^<>{}]*)</gi;

/**
 * Rule 20 (`no-banned-jargon`): Forbids CL-UX-1 UX-31 internal jargon
 * ("entity graph", "archetype", "dossier", "rollup", "verified trails",
 * "direct joins", "DDK") in reader-facing JSX text and UI/server copy properties.
 */
export function findBannedJargonViolations(
  relPath: string,
  code: string
): ViolationItem[] {
  if (!isCodeFile(relPath) || isTestFile(relPath)) return [];
  if (
    relPath === 'src/data/glossaryTerms.ts' ||
    relPath.startsWith('src/types/') ||
    relPath.startsWith('src/server/routes/')
  ) {
    return [];
  }
  const inScope =
    relPath.startsWith('src/components/') ||
    relPath.startsWith('src/data/') ||
    relPath.startsWith('src/server/insights/') ||
    relPath.startsWith('src/server/dossiers/') ||
    relPath.startsWith('src/server/graph/');
  if (!inScope) return [];

  const violations: ViolationItem[] = [];
  const noComments = stripComments(code);

  const isIgnoredValue = (val: string): boolean =>
    val.includes('catalog.ddk.json') ||
    val.includes('federation.ddk.json') ||
    val.includes('/api/') ||
    /^[a-z0-9_:/-]+$/i.test(val.trim());

  if (relPath.startsWith('src/components/') && relPath.endsWith('.tsx')) {
    for (const m of noComments.matchAll(JSX_TEXT_BANNED_RE)) {
      const text = (m[1] ?? '').trim();
      if (!text || isIgnoredValue(text)) continue;
      // Skip JS expressions caught between JSX closing `>` and opening `<`
      if (/&&|\|\||===|!==|=>|\);|\?\s*\(|:\s*[a-zA-Z0-9_(]/.test(text)) continue;
      const word = text.match(BANNED_JARGON_RE)?.[0] ?? text;
      violations.push({
        rule: 'no-banned-jargon',
        file: relPath,
        line: lineNumberAt(noComments, m.index ?? 0),
        detail: `Banned UX-31 jargon "${word}" in JSX text: "${text.slice(0, 80)}"`,
      });
    }
  }

  for (const m of noComments.matchAll(READER_TEXT_PROP_RE)) {
    const val = m[2] ?? '';
    if (!val || isIgnoredValue(val) || !BANNED_JARGON_RE.test(val)) continue;
    const word = val.match(BANNED_JARGON_RE)?.[0] ?? val;
    violations.push({
      rule: 'no-banned-jargon',
      file: relPath,
      line: lineNumberAt(noComments, m.index ?? 0),
      detail: `Banned UX-31 jargon "${word}" in reader-facing text: "${val.slice(0, 80)}"`,
    });
  }

  return violations;
}
