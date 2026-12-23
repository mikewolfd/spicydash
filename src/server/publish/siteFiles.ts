/** Writes the published files. Everything waits in a work folder until all record pages are known. */
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { recordFileOf, type PublishedRecord } from '../../utils/siteData.ts';
import { removeDeadLinks, visitLinks, type RecordLink } from './siteLinks.ts';

const compress = promisify(gzip);

/** Record text held in memory before it goes to the work folder. */
const MAX_WAITING_CHARS = 200_000_000;
const FILES_AT_ONCE = 8;

export interface PublishReport {
  files: number;
  bytes: number;
  deadLinks: number;
}

export class SiteFiles {
  private readonly waiting = new Map<string, string[]>();
  private waitingChars = 0;
  private readonly recordFiles = new Set<string>();
  private readonly pages = new Set<string>();

  constructor(
    private readonly workDir: string,
    private readonly onLink: (link: RecordLink) => void
  ) {
    fs.mkdirSync(workDir, { recursive: true });
  }

  private workFile(name: string): string {
    const file = path.join(this.workDir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    return file;
  }

  addPage(name: string, content: unknown): void {
    if (content === undefined || content === null) throw new Error(`Nothing to publish as ${name}`);
    visitLinks(content, this.onLink);
    fs.writeFileSync(this.workFile(name), JSON.stringify(content));
    this.pages.add(name);
  }

  /** A record, or the ID under which the same record is published. */
  addRecord(id: string, record: PublishedRecord | string): void {
    if (typeof record !== 'string') visitLinks(record, this.onLink);
    const file = recordFileOf(id);
    const line = `${JSON.stringify(id)}:${JSON.stringify(record)}`;
    const lines = this.waiting.get(file);
    if (lines) lines.push(line);
    else this.waiting.set(file, [line]);
    this.waitingChars += line.length;
    if (this.waitingChars > MAX_WAITING_CHARS) this.flushRecords();
  }

  private flushRecords(): void {
    for (const [file, lines] of this.waiting) {
      fs.appendFileSync(this.workFile(file), `${lines.join('\n')}\n`);
      this.recordFiles.add(file);
    }
    this.waiting.clear();
    this.waitingChars = 0;
  }

  /** Removes dead links and writes the compressed files. */
  async publish(outDir: string, hasPage: (id: string) => boolean): Promise<PublishReport> {
    this.flushRecords();
    const report: PublishReport = { files: 0, bytes: 0, deadLinks: 0 };
    const write = async (name: string, isRecordFile: boolean): Promise<void> => {
      const text = await fs.promises.readFile(path.join(this.workDir, name), 'utf8');
      const content: unknown = JSON.parse(isRecordFile ? `{${text.trimEnd().replaceAll('\n', ',')}}` : text);
      report.deadLinks += removeDeadLinks(content, hasPage);
      const bytes = await compress(JSON.stringify(content), { level: 9 });
      const file = path.join(outDir, `${name}.json.gz`);
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, bytes);
      report.files += 1;
      report.bytes += bytes.length;
    };
    const jobs = [
      ...[...this.pages].map((name) => () => write(name, false)),
      ...[...this.recordFiles].map((name) => () => write(name, true)),
    ];
    await Promise.all(
      Array.from({ length: FILES_AT_ONCE }, async () => {
        for (let job = jobs.pop(); job; job = jobs.pop()) await job();
      })
    );
    return report;
  }
}
