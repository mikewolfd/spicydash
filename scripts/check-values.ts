/**
 * Values gate (`npm run check:values`). Needs a complete build in dist/.
 *
 * `check:data` compares a figure on one sample record of each kind. A fault that only some records
 * have passes it. This gate compares whole tables with the source (scripts/valueSweeps.ts) and takes
 * the ways that readers take (scripts/readerSweeps.ts).
 *
 *   npm run check:values -- --only=<part of what a sweep covers>
 *   npm run check:values -- --base-url=https://spicygov.ai
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSource } from './check-data.ts';
import { askSite, startSiteTarget, type SiteGet } from './checkSite.ts';
import { READER_SWEEPS } from './readerSweeps.ts';
import type { Sweep } from './sweep.ts';
import type { SourceView } from './truthCase.ts';
import { VALUE_SWEEPS } from './valueSweeps.ts';

const PROBLEMS_PRINTED = 8;

/** The lines to print for one sweep. An error, or too little to check, is a problem and never a skipped sweep. */
export async function runSweep(sweep: Sweep, ask: SiteGet, source: SourceView): Promise<{ passed: boolean; lines: string[] }> {
  const label = `${sweep.covers}: ${sweep.what}`;
  try {
    const { checked, problems } = await sweep.run(ask, source);
    if (checked < sweep.atLeast) problems.unshift(`only ${checked} values were found to check; expected at least ${sweep.atLeast}`);
    if (problems.length === 0) return { passed: true, lines: [`[PASS] ${label} (${checked.toLocaleString('en-US')} checked)`] };
    const more = problems.length - PROBLEMS_PRINTED;
    return {
      passed: false,
      lines: [
        `[FAIL] ${label}: ${problems.length.toLocaleString('en-US')} problems in ${checked.toLocaleString('en-US')} checked`,
        ...problems.slice(0, PROBLEMS_PRINTED).map((problem) => `  - ${problem}`),
        ...(more > 0 ? [`  and ${more.toLocaleString('en-US')} more`] : []),
      ],
    };
  } catch (err) {
    return { passed: false, lines: [`[FAIL] ${label}: could not be checked: ${err instanceof Error ? err.message : String(err)}`] };
  }
}

async function runValuesGate(): Promise<boolean> {
  const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const only = option('only') ?? '';
  const sweeps = [...VALUE_SWEEPS, ...READER_SWEEPS].filter(({ covers }) => covers.includes(only));
  if (sweeps.length === 0) throw new Error(`--only=${only} matches no sweep, so nothing would be checked`);
  const ask = askSite(option('base-url') ?? (await startSiteTarget()).baseUrl);
  const source = openSource();
  let failed = 0;
  for (const sweep of sweeps) {
    const startedAt = Date.now();
    const { passed, lines } = await runSweep(sweep, ask, source);
    if (!passed) failed += 1;
    console.log(`${lines.join('\n')}\n  ${((Date.now() - startedAt) / 1000).toFixed(0)} s`);
  }
  console.log(failed > 0 ? `Values gate FAILED: ${failed} of ${sweeps.length} sweeps` : `Values gate PASSED: ${sweeps.length} sweeps`);
  return failed === 0;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runValuesGate().then(
    (passed) => process.exit(passed ? 0 : 1),
    (err: unknown) => {
      console.error('Values gate crashed:', err);
      process.exit(1);
    }
  );
}
