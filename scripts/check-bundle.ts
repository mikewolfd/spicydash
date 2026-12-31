/**
 * Enforces CL-UX-1 (UX-52) limits on what a first visit downloads from dist/:
 *   - JavaScript the page needs at once: the entry script, every `modulepreload` file, and
 *     every chunk those import statically       < 250 kB gzip
 *   - Stylesheets linked by dist/index.html    < 25 kB gzip
 *   - Query encoder, WebAssembly and model files must wait for a search
 *   - The largest picture on the Home page     <= 200 kB
 *
 * Prints raw and gzip sizes for every emitted chunk so growth is visible.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const MAX_ENTRY_JS_GZIP_BYTES = 250 * 1024;
export const MAX_ENTRY_CSS_GZIP_BYTES = 25 * 1024;
export const MAX_HOME_IMAGE_BYTES = 200 * 1024;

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
  homeImages: Array<{ file: string; bytes: number }>;
  failures: string[];
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} kB`;
}

/** The scripts and stylesheets that dist/index.html names, whatever the tag. */
function filesNamedInHtml(html: string): string[] {
  const re = /<(?:script|link)\b[^>]*(?:src|href)=["']\/?(?:\.\/)?assets\/([^"'?]+\.(?:js|css))["'?]/gi;
  return [...html.matchAll(re)].map((m) => m[1]);
}

/** Adds the chunks that the given ones import with a plain `import`, which the browser fetches at once. */
function withStaticImports(files: string[], assetsDir: string): Set<string> {
  const all = new Set<string>();
  const queue = [...files];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (all.has(file)) continue;
    all.add(file);
    if (!file.endsWith('.js') || !fs.existsSync(path.join(assetsDir, file))) continue;
    const code = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    for (const m of code.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([^"']+\.js)["']/g)) queue.push(m[1]);
  }
  return all;
}

/**
 * Pictures that the first scripts name and dist/ holds. Only pictures the page asks for
 * are counted, so an unused file in dist/ does not fail the check.
 */
function findHomeImages(entryFiles: Set<string>, distDir: string): Array<{ file: string; bytes: number }> {
  const named = new Set<string>();
  const sources = [
    fs.readFileSync(path.join(distDir, 'index.html'), 'utf8'),
    ...[...entryFiles].map((f) => path.join(distDir, 'assets', f)).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8')),
  ];
  for (const text of sources) {
    for (const m of text.matchAll(/["'`(=]\/?([\w./-]+\.(?:png|jpe?g|webp|avif|gif|svg))["'`)?\s>]/gi)) named.add(m[1]);
  }
  return [...named]
    .map((file) => ({ file, full: path.join(distDir, file) }))
    .filter(({ full }) => fs.existsSync(full))
    .map(({ file, full }) => ({ file, bytes: fs.statSync(full).size }))
    .sort((a, b) => b.bytes - a.bytes);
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
      homeImages: [],
      failures: ['Missing dist/ build output. Run `npm run build` before checking bundle sizes.'],
    };
  }

  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  const named = filesNamedInHtml(html);
  const entryFiles = withStaticImports(named, assetsDir);
  const failures: string[] = [];
  if (/<(?:script|link)\b[^>]*(?:src|href)=["'][^"']+\.(?:wasm|fsq1)(?:[?#"'])/i.test(html)) {
    failures.push('First load includes a WebAssembly or model file.');
  }
  const assets: BundleAssetStat[] = fs
    .readdirSync(assetsDir)
    .filter((f) => f.endsWith('.js') || f.endsWith('.css'))
    .sort()
    .map((file) => {
      const buf = fs.readFileSync(path.join(assetsDir, file));
      // A static import can move the encoder into an existing chunk. Check the binding
      // and inline binary headers too, while allowing a dynamic import to name its chunk.
      if (entryFiles.has(file) && (/^browserQuery(?:Worker|Encoder)[.-]/.test(file) ||
          /fromFsq1Bytes|base64,(?:AGFzbQ|RlNRMDAwMDE)/.test(buf.toString('utf8')))) {
        failures.push('First load includes the query encoder or inline binary data in ' + file);
      }
      return {
        file,
        ext: file.endsWith('.css') ? '.css' : '.js',
        isEntry: entryFiles.has(file),
        rawBytes: buf.length,
        gzipBytes: zlib.gzipSync(buf, { level: 9 }).length,
      };
    });

  const total = (ext: '.js' | '.css') =>
    assets.filter((a) => a.ext === ext && a.isEntry).reduce((sum, a) => sum + a.gzipBytes, 0);
  const entryJsGzipBytes = total('.js');
  const entryCssGzipBytes = total('.css');
  const homeImages = findHomeImages(entryFiles, distDir);

  for (const file of entryFiles) {
    if (!assets.some((a) => a.file === file)) failures.push('dist/index.html needs assets/' + file + ', which the build did not write.');
  }
  if (entryJsGzipBytes === 0) failures.push('No entry JS chunk referenced in dist/index.html.');
  if (entryCssGzipBytes === 0) failures.push('No stylesheet referenced in dist/index.html.');
  if (entryJsGzipBytes >= MAX_ENTRY_JS_GZIP_BYTES) {
    failures.push(`First-load JS gzip (${formatKb(entryJsGzipBytes)}) exceeds the UX-52 limit (${formatKb(MAX_ENTRY_JS_GZIP_BYTES)}).`);
  }
  if (entryCssGzipBytes >= MAX_ENTRY_CSS_GZIP_BYTES) {
    failures.push(`First-load CSS gzip (${formatKb(entryCssGzipBytes)}) exceeds the UX-52 limit (${formatKb(MAX_ENTRY_CSS_GZIP_BYTES)}).`);
  }
  for (const image of homeImages.filter((i) => i.bytes > MAX_HOME_IMAGE_BYTES)) {
    failures.push(`First-load picture ${image.file} (${formatKb(image.bytes)}) exceeds the limit (${formatKb(MAX_HOME_IMAGE_BYTES)}).`);
  }
  return { passed: failures.length === 0, assets, entryJsGzipBytes, entryCssGzipBytes, homeImages, failures };
}

function runBundleCheckCli(): void {
  const result = checkBundleSizes(process.cwd());
  console.log('Bundle chunk sizes (measured with zlib level-9 gzip on dist/assets/):');
  for (const a of result.assets) {
    const tag = a.isEntry ? ' [first load]' : ' [later]     ';
    console.log(
      `  ${tag} ${a.file.padEnd(44)} raw ${formatKb(a.rawBytes).padStart(10)} | gzip ${formatKb(a.gzipBytes).padStart(10)}`
    );
  }
  for (const i of result.homeImages) console.log(`   [picture]    ${i.file} ${formatKb(i.bytes)}`);
  console.log(
    `First load: JS ${formatKb(result.entryJsGzipBytes)} / ${formatKb(MAX_ENTRY_JS_GZIP_BYTES)} | CSS ${formatKb(result.entryCssGzipBytes)} / ${formatKb(MAX_ENTRY_CSS_GZIP_BYTES)} | largest picture ${formatKb(result.homeImages[0]?.bytes ?? 0)} / ${formatKb(MAX_HOME_IMAGE_BYTES)}`
  );
  if (!result.passed) {
    for (const msg of result.failures) {
      console.error(`BUNDLE BUDGET FAILED: ${msg}`);
    }
    process.exit(1);
  }
  console.log('PASS: First-load sizes are within UX-52 limits.');
  console.log('First-load gzip bytes:', { js: result.entryJsGzipBytes, css: result.entryCssGzipBytes });
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectRun) {
  runBundleCheckCli();
}
