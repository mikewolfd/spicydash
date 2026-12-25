/**
 * What U.S. aid to each country paid for, who ran it and which agency was in charge. Our catalog
 * holds only the total of each year, so the build adds up the publisher's file of every payment.
 * That file is almost 4 GB and changes a few times a year, so the sums are kept between builds.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { FOREIGN_AID_PAYMENTS_URL } from '../../config/catalogUrls.ts';
import { asString as s, truncateText } from '../../utils/civicPrimitives.ts';
import { isMostlyUppercase, normalizeDisplayName } from '../../utils/displayNormalization.ts';
import { ddkFetch } from '../../utils/ddkFetch.ts';
import { createCsvRowReader, type CsvRowReader, type ReadCsvField } from './csvRows.ts';

const LISTED = 10;
const PART_BYTES = 64 * 1024 * 1024;
const LONGEST_ABOUT = 220;
const COLUMNS = {
  country: 'Country Code',
  year: 'Fiscal Year',
  measure: 'Transaction Type Name',
  amount: 'Current Dollar Amount',
  agency: 'Managing Agency Name',
  group: 'US Category Name',
  purpose: 'US Sector Name',
  partner: 'Implementing Partner Name',
  partnerKind: 'Implementing Partner Category Name',
  project: 'Activity Name',
  about: 'Activity Description',
} as const;
type Column = keyof typeof COLUMNS;

/** The largest entries of one list, each with its amount last, and how many there are in all. */
interface AidList {
  rows: (string | number)[][];
  total: number;
}

export interface AidDetails {
  /** Everything paid out in the year, by this file. */
  paid: number;
  purposes: AidList;
  projects: AidList;
  partners: AidList;
  agencies: AidList;
}
const LISTS = ['purposes', 'projects', 'partners', 'agencies'] as const;

const PARTNER_KINDS: Record<string, string> = {
  Enterprises: 'Company',
  NGO: 'Nonprofit',
  Multilateral: 'International organization',
  Government: 'Government',
  'Church and Faith Based': 'Faith-based group',
  'Universities and Research Institutes': 'University or research institute',
};

/** "Enterprise - United States Redacted" stands for all U.S. companies that the agency does not name. */
export function describePartner(name: string, kind: string): [name: string, kind: string] {
  const type = PARTNER_KINDS[kind] ?? kind;
  const unnamed = name.match(/^[\w ]+? - (.+) (Redacted|Other)$/);
  if (unnamed) {
    const place = unnamed[1] === 'United States' ? ' in the U.S.' : unnamed[1] === 'Non United States' ? ' outside the U.S.' : '';
    return [unnamed[2] === 'Redacted' ? 'Names withheld by the agency' : 'Not named', `${type}${place}`];
  }
  const ownAgency = name.match(/^U\.S\. Government - (.+)$/)?.[1];
  return ownAgency ? [ownAgency, 'U.S. government'] : [name, type];
}

const isWithheld = (text: string): boolean => /\bredacted\b/i.test(text);

export function describeProject(name: string, about: string): [name: string, about: string] {
  const title = isWithheld(name) || !name || name === 'NULL' ? 'Name withheld by the agency' : isMostlyUppercase(name) ? normalizeDisplayName(name) : name;
  const repeats = about.trim().toLowerCase() === name.trim().toLowerCase();
  // Texts in capitals are contract notes that few readers can use.
  return [title, repeats || about === 'NULL' || isWithheld(about) || isMostlyUppercase(about) ? '' : truncateText(about.replace(/\s+/g, ' ').trim().replace(/^[a-z]/, (first) => first.toUpperCase()), LONGEST_ABOUT)];
}

/** Adds up the payments of one fiscal year. */
export function createAidAdder(year: number): CsvRowReader & { details(): Record<string, AidDetails> } {
  let columns: Record<Column, number> | undefined;
  const countries = new Map<string, { paid: number; lists: Record<(typeof LISTS)[number], Map<string, number>> }>();
  const readHeader = (field: ReadCsvField, count: number) => {
    const names = Array.from({ length: count }, (_, i) => field(i).replace(/^\uFEFF?"?|"$/g, ''));
    const places = Object.entries(COLUMNS).map(([column, name]) => [column, names.indexOf(name)] as const);
    const missing = places.filter(([, place]) => place < 0).map(([column]) => COLUMNS[column as Column]);
    if (missing.length > 0) throw new Error(`The file of aid payments has no column ${missing.join(', ')}`);
    return Object.fromEntries(places) as Record<Column, number>;
  };
  const reader = createCsvRowReader((field, count) => {
    if (!columns) {
      columns = readHeader(field, count);
      return;
    }
    const places = columns;
    const read = (column: Column) => field(places[column]).trim();
    if (read('year') !== String(year) || read('measure') !== 'Disbursements') return;
    const amount = Number(read('amount'));
    if (!Number.isFinite(amount)) return;
    const key = read('country').toLowerCase();
    const country = countries.get(key) ?? { paid: 0, lists: { purposes: new Map(), projects: new Map(), partners: new Map(), agencies: new Map() } };
    countries.set(key, country);
    country.paid += amount;
    const add = (list: (typeof LISTS)[number], parts: string[]) => {
      const id = JSON.stringify(parts);
      country.lists[list].set(id, (country.lists[list].get(id) ?? 0) + amount);
    };
    const partner = describePartner(read('partner'), read('partnerKind'));
    add('purposes', [read('purpose'), read('group')]);
    add('partners', partner);
    add('agencies', [read('agency')]);
    add('projects', [...describeProject(read('project'), read('about')), partner[0], read('agency')]);
  });
  const largest = (sums: Map<string, number>): AidList => {
    const paid = [...sums].filter(([, amount]) => amount > 0).sort(([, a], [, b]) => b - a);
    return { total: paid.length, rows: paid.slice(0, LISTED).map(([id, amount]) => [...(JSON.parse(id) as string[]), Math.round(amount)]) };
  };
  return {
    ...reader,
    details: () =>
      Object.fromEntries(
        [...countries].map(([key, { paid, lists }]) => [
          key,
          { paid: Math.round(paid), purposes: largest(lists.purposes), projects: largest(lists.projects), partners: largest(lists.partners), agencies: largest(lists.agencies) },
        ])
      ),
  };
}

async function readPayments(from: number, to: number, version: string): Promise<Buffer> {
  const res = await ddkFetch(FOREIGN_AID_PAYMENTS_URL, { headers: { Range: `bytes=${from}-${to}`, 'If-Match': version } }, { retries: 5 });
  if (res.status !== 206) throw new Error(`Could not read the file of aid payments: HTTP ${res.status}`);
  const part = Buffer.from(await res.arrayBuffer());
  if (part.length !== to - from + 1) throw new Error(`Could not read the file of aid payments: ${part.length} bytes instead of ${to - from + 1}`);
  return part;
}

interface SavedDetails {
  version: string;
  year: number;
  countries: Record<string, AidDetails>;
}
const SAVED_FILE = path.resolve('.cache/foreign-aid.json');

async function readSaved(): Promise<SavedDetails | undefined> {
  try {
    return JSON.parse(await fs.readFile(SAVED_FILE, 'utf8')) as SavedDetails;
  } catch {
    // Expected: a first build has no saved sums, and damaged ones are added up again.
    return undefined;
  }
}

/** The file's version and size, or nothing while the publisher cannot be reached. */
async function readFileVersion(): Promise<{ version: string; size: number } | undefined> {
  try {
    const { ok, status, headers } = await ddkFetch(FOREIGN_AID_PAYMENTS_URL, { method: 'HEAD' });
    const [version, size] = [s(headers.get('etag')), Number(headers.get('content-length'))];
    if (ok && version && size) return { version, size };
    console.warn(`[publish] The file of aid payments answered HTTP ${status} without a version and a size`);
  } catch (err) {
    console.warn('[publish] The file of aid payments cannot be reached:', err);
  }
  return undefined;
}

/** By country code in lower case. The sums of an earlier build are used while the file is the same. */
export async function loadAidDetails(year: number): Promise<Record<string, AidDetails>> {
  const saved = await readSaved();
  const file = await readFileVersion();
  if (saved?.year === year && (!file || saved.version === file.version)) return saved.countries;
  if (!file) throw new Error('The file of aid payments cannot be reached, and no earlier sums are saved');
  const { version, size } = file;
  const startedAt = Date.now();
  const adder = createAidAdder(year);
  const readFrom = (from: number) => readPayments(from, Math.min(from + PART_BYTES, size) - 1, version);
  let next = readFrom(0);
  for (let from = PART_BYTES; from < size; from += PART_BYTES) {
    // The next part arrives while this one is added up.
    const part = await next;
    next = readFrom(from);
    adder.add(part);
  }
  adder.add(await next);
  adder.end();
  const countries = adder.details();
  console.log(`[publish] Added up aid payments of ${year} for ${Object.keys(countries).length} places in ${((Date.now() - startedAt) / 1000).toFixed(0)} s`);
  await fs.mkdir(path.dirname(SAVED_FILE), { recursive: true });
  await fs.writeFile(SAVED_FILE, JSON.stringify({ version, year, countries } satisfies SavedDetails));
  return countries;
}
