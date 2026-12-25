/**
 * Stops a publish whose files add up to more than GitHub Pages accepts (1 GB, counted as
 * 1,073,741,824 bytes). GitHub itself only warns and says that the publish might fail. Stopping
 * here leaves the site that is up as it is. Before that, a warning shows on the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const MAX_SITE_BYTES = 1024 ** 3;
const WARN_FROM_BYTES = 0.95 * MAX_SITE_BYTES;
const LARGEST_SHOWN = 12;

const megabytes = (bytes: number): string => `${Math.round(bytes / 1e6).toLocaleString('en-US')} MB`;

/** Bytes of each folder, with those of `data/` and `data/lookups/` counted one by one, largest first. */
export function sizeByFolder(dir: string): [folder: string, bytes: number][] {
  const sizes = new Map<string, number>();
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const folders = path.relative(dir, entry.parentPath).split(path.sep);
    const depth = folders[0] !== 'data' ? 1 : folders[1] === 'lookups' ? 3 : 2;
    const folder = folders.slice(0, depth).join('/') || '.';
    sizes.set(folder, (sizes.get(folder) ?? 0) + fs.statSync(file).size);
  }
  return [...sizes].sort((a, b) => b[1] - a[1]);
}

export function judgeSiteSize(bytes: number): { level: 'ok' | 'warning' | 'error'; message: string } {
  const size = `The site is ${megabytes(bytes)}, and GitHub Pages accepts ${megabytes(MAX_SITE_BYTES)}.`;
  if (bytes > MAX_SITE_BYTES) return { level: 'error', message: `${size} It was not published, so the earlier site stays up.` };
  if (bytes > WARN_FROM_BYTES) return { level: 'warning', message: `${size} Make room before adding data.` };
  return { level: 'ok', message: size };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const folders = sizeByFolder('dist');
  if (folders.length === 0) throw new Error('dist is empty');
  for (const [folder, bytes] of folders.slice(0, LARGEST_SHOWN)) console.log(`${megabytes(bytes).padStart(9)}  ${folder}`);
  const { level, message } = judgeSiteSize(folders.reduce((sum, [, bytes]) => sum + bytes, 0));
  // GitHub shows a line that starts like this at the top of the run.
  console.log(level === 'ok' ? message : `::${level}::${message}`);
  if (level === 'error') process.exitCode = 1;
}
