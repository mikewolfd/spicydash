/** Writes the published files, compressed. */
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const compress = promisify(gzip);
/** Text waiting to be compressed. Past this many files, writing waits for the disk. */
const MAX_WAITING_FILES = 64;
const SAFE_FOLDER_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

export class SiteFiles {
  private readonly writes = new Set<Promise<void>>();
  private readonly sizes = new Map<string, number>();

  constructor(private readonly outDir: string) {}

  async addPage(name: string, content: unknown): Promise<void> {
    if (content === undefined || content === null) throw new Error(`Nothing to publish as ${name}`);
    if (this.sizes.has(name)) throw new Error(`Two files would be published as ${name}`);
    this.sizes.set(name, 0);
    const write = this.write(name, JSON.stringify(content)).finally(() => this.writes.delete(write));
    this.writes.add(write);
    if (this.writes.size >= MAX_WAITING_FILES) await Promise.race(this.writes);
  }

  /**
   * Safely removes a single-segment relative folder directly under `outDir` (e.g. stale
   * local shard folders during targeted rebuilds). Refuses traversal, symlinks, and non-directories.
   */
  async removeFolder(folder: string): Promise<void> {
    if (!SAFE_FOLDER_NAME_RE.test(folder)) {
      throw new Error(`Refusing to remove invalid folder name "${folder}"`);
    }
    await Promise.all(this.writes);
    const root = path.resolve(this.outDir);
    const target = path.resolve(root, folder);
    if (path.dirname(target) !== root || target === root) {
      throw new Error(`Refusing to remove path outside output directory: "${folder}"`);
    }
    let stat: fs.Stats;
    try {
      stat = await fs.promises.lstat(target);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw err;
    }
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error(`Refusing to remove non-directory or symlink "${folder}"`);
    }
    const [realRoot, realTarget] = await Promise.all([
      fs.promises.realpath(root),
      fs.promises.realpath(target),
    ]);
    if (path.dirname(realTarget) !== realRoot) {
      throw new Error(`Refusing to remove folder resolving outside output directory: "${folder}"`);
    }
    await fs.promises.rm(target, { recursive: true, force: true });
    for (const key of [...this.sizes.keys()]) {
      if (key.startsWith(`${folder}/`)) this.sizes.delete(key);
    }
  }

  private async write(name: string, text: string): Promise<void> {
    const bytes = await compress(text);
    const file = path.join(this.outDir, `${name}.json.gz`);
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, bytes);
    this.sizes.set(name, bytes.length);
  }

  /** Waits for every file. Returns the number of files and bytes by folder. */
  async finish(): Promise<Record<string, { files: number; bytes: number; largest: number }>> {
    await Promise.all(this.writes);
    const folders: Record<string, { files: number; bytes: number; largest: number }> = {};
    for (const [name, bytes] of this.sizes) {
      const folder = (folders[name.split('/')[0]] ??= { files: 0, bytes: 0, largest: 0 });
      folder.files += 1;
      folder.bytes += bytes;
      folder.largest = Math.max(folder.largest, bytes);
    }
    return folders;
  }
}
