/** Writes the published files, compressed. */
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const compress = promisify(gzip);
/** Text waiting to be compressed. Past this many files, writing waits for the disk. */
const MAX_WAITING_FILES = 64;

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
