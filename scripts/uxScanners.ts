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
