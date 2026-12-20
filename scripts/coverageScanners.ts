/**
 * Static-analysis scanner for Axiom I data-coverage rules (Rule 16),
 * matching the pattern of scripts/visualScanners.ts.
 */
import {
  isCodeFile,
  isTestFile,
  stripCommentsAndStrings,
} from './dagShared.ts';
import {
  lineNumberAt,
  type ViolationItem,
} from './standardsScanners.ts';

/**
 * Rule 16: Require capped/bounded reads in src/server/dossiers/ to receive and
 * propagate CoverageState so no dossier silently emits an unqualified zero or
 * count from a partial slice.
 */
export function findDossierCappedReadViolations(
  relPath: string,
  code: string
): ViolationItem[] {
  if (
    !isCodeFile(relPath) ||
    isTestFile(relPath) ||
    !relPath.startsWith('src/server/dossiers/') ||
    relPath === 'src/server/dossiers/dossierHelpers.ts'
  ) {
    return [];
  }
  const scrubbed = stripCommentsAndStrings(code);
  const callRe = /\b(?:readCachedDossierSlice|readBoundedParquetSlice)\s*\(/g;
  const calls = Array.from(scrubbed.matchAll(callRe));
  if (calls.length === 0) return [];

  const violations: ViolationItem[] = [];
  const hasCoverageHandling = /\.coverage\b|\bcoverage\s*[,:}]/.test(scrubbed);
  if (!hasCoverageHandling) {
    violations.push({
      rule: 'dossier-capped-read-coverage',
      file: relPath,
      line: lineNumberAt(scrubbed, calls[0].index ?? 0),
      detail:
        'Calls readCachedDossierSlice/readBoundedParquetSlice without reading or propagating .coverage (CoverageState)',
    });
    return violations;
  }

  const rowsOnlyDestructureRe =
    /\{\s*rows\s*(?::\s*[A-Za-z0-9_$]+)?\s*\}\s*=\s*await\s+(?:readCachedDossierSlice|readBoundedParquetSlice)\s*\(/g;
  for (const m of scrubbed.matchAll(rowsOnlyDestructureRe)) {
    violations.push({
      rule: 'dossier-capped-read-coverage',
      file: relPath,
      line: lineNumberAt(scrubbed, m.index ?? 0),
      detail:
        'Destructures only { rows } from a dossier slice read without capturing coverage',
    });
  }

  return violations;
}
