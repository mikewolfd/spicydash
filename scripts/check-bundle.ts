/**
 * Enforces CL-UX-1 (UX-52) initial bundle gzip ceilings on built dist/assets/:
 *   - Initial entry JS chunk (loaded by dist/index.html) <= 250 kB gzip
 *   - Initial CSS loaded by dist/index.html <= 25 kB gzip
 *
 * Prints raw and gzip sizes for every emitted JS and CSS chunk so bundle growth
 * is visible in CI and `npm run check`.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const MAX_ENTRY_JS_GZIP_BYTES = 250 * 1024;
export const MAX_ENTRY_CSS_GZIP_BYTES = 25 * 1024;

export interface BundleAssetStat {
  file: string;
  ext: '.js' | '.css';
  isEntry: boolean;
  rawBytes: number;
  gzipBytes: number;
}

export interface BundleCheckResult {
  passed: boolean;
  assets: BundleAssetStat[];
  entryJsGzipBytes: number;
  entryCssGzipBytes: number;
  failures: string[];
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} kB`;
}

export function checkBundleSizes(rootDir: string): BundleCheckResult {
  const distDir = path.join(rootDir, 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  const assetsDir = path.join(distDir, 'assets');

  if (!fs.existsSync(indexHtmlPath) || !fs.existsSync(assetsDir)) {
    return {
      passed: false,
      assets: [],
      entryJsGzipBytes: 0,
      entryCssGzipBytes: 0,
      failures: ['Missing dist/ build output. Run `npm run build` before checking bundle sizes.'],
    };
  }

  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  const entryAssets = new Set<string>();
  const scriptAndCssRe = /<(?:script|link)\b[^>]*(?:src|href)=["']\/?(assets\/[^"']+\.(?:js|css))["']/gi;
  for (const m of html.matchAll(scriptAndCssRe)) {
    // Exclude modulepreload of non-entry lazy chunks; only <script type="module" src=...> and <link rel="stylesheet" href=...>
    const tag = m[0];
    if (/rel=["']modulepreload["']/i.test(tag)) continue;
    entryAssets.add(path.basename(m[1]));
  }

  const files = fs
    .readdirSync(assetsDir)
    .filter((f) => f.endsWith('.js') || f.endsWith('.css'))
    .sort();

  const assets: BundleAssetStat[] = [];
  for (const file of files) {
    const full = path.join(assetsDir, file);
    const buf = fs.readFileSync(full);
    const gz = zlib.gzipSync(buf, { level: 9 });
    const ext = file.endsWith('.css') ? '.css' : '.js';
    assets.push({
      file,
      ext,
      isEntry: entryAssets.has(file),
      rawBytes: buf.length,
      gzipBytes: gz.length,
    });
  }

  const entryJsGzipBytes = assets
    .filter((a) => a.ext === '.js' && a.isEntry)
    .reduce((sum, a) => sum + a.gzipBytes, 0);
  const entryCssGzipBytes = assets
    .filter((a) => a.ext === '.css' && a.isEntry)
    .reduce((sum, a) => sum + a.gzipBytes, 0);

  const failures: string[] = [];
  if (entryJsGzipBytes === 0) {
    failures.push('No entry JS chunk referenced in dist/index.html.');
  }
  if (entryJsGzipBytes > MAX_ENTRY_JS_GZIP_BYTES) {
    failures.push(
      `Initial entry JS gzip (${formatKb(entryJsGzipBytes)}) exceeds UX-52 ceiling (${formatKb(MAX_ENTRY_JS_GZIP_BYTES)}).`
    );
  }
  if (entryCssGzipBytes > MAX_ENTRY_CSS_GZIP_BYTES) {
    failures.push(
      `Initial CSS gzip (${formatKb(entryCssGzipBytes)}) exceeds UX-52 ceiling (${formatKb(MAX_ENTRY_CSS_GZIP_BYTES)}).`
    );
  }

  return {
    passed: failures.length === 0,
    assets,
    entryJsGzipBytes,
    entryCssGzipBytes,
    failures,
  };
}

function runBundleCheckCli(): void {
  const result = checkBundleSizes(process.cwd());
  console.log('Bundle chunk sizes (measured with zlib level-9 gzip on dist/assets/):');
  for (const a of result.assets) {
    const tag = a.isEntry ? ' [entry]' : ' [lazy] ';
    console.log(
      `  ${tag} ${a.file.padEnd(44)} raw ${formatKb(a.rawBytes).padStart(10)} | gzip ${formatKb(a.gzipBytes).padStart(10)}`
    );
  }
  console.log(
    `Initial entry totals: JS ${formatKb(result.entryJsGzipBytes)} / ${formatKb(MAX_ENTRY_JS_GZIP_BYTES)} | CSS ${formatKb(result.entryCssGzipBytes)} / ${formatKb(MAX_ENTRY_CSS_GZIP_BYTES)}`
  );
  if (!result.passed) {
    for (const msg of result.failures) {
      console.error(`BUNDLE BUDGET FAILED: ${msg}`);
    }
    process.exit(1);
  }
  console.log('PASS: Bundle gzip sizes are within UX-52 limits.');
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectRun) {
  runBundleCheckCli();
}
