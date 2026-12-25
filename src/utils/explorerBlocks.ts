/**
 * Large records tables, cut into files that a page can read one at a time. A table of 160,000 rows
 * is 12 MB, and a reader sees ten rows of it. The build files the rows in blocks, with lists of
 * the rows that hold each word and each filter value and the place of each row in every order. The
 * browser reads the lists that a question needs, and then the blocks of the rows that it shows.
 */
import { billQuestion, billRowsForBlocks } from './billExplorer.ts';
import type { PublishedExplorer } from './explorerPages.ts';
import { buildSearchBlob, pageRange, rankRows, type DashboardExploreParams, type ExplorerRow } from './explorerRows.ts';
import { loadSiteFile } from './siteData.ts';

/** Length of a table's text from which it is cut: about 300 KB as a download. */
const LARGE_TABLE_LENGTH = 3_000_000;
/** Length of the text of one file: 30 to 100 KB as a download. */
const FILE_LENGTH = 250_000;

/** Lists of rows by word or value, in order. `starts` has the first word of each file. */
type ListKind = 'words' | 'filters';

/** What the page needs to know to find the files. */
export interface ExplorerBlocks {
  rows: number;
  /** The table of bills has its own rules of search. */
  isBills?: true;
  rowsPerFile: number;
  starts: Record<ListKind, string[]>;
}

export type BlockedExplorer = Omit<PublishedExplorer, 'rows' | 'bills'> & { blocks: ExplorerBlocks };

/** A word and its rows. Each number is the distance from the row before. */
type RowList = [word: string, steps: number[]];

/** The words to search by. The build and the browser cut text in the same way. */
const searchedWordsOf = (text: string): string[] =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const filterValuesOf = (row: ExplorerRow): string[] =>
  [row._filterVal ?? '', ...(row._extraFilterVals ?? [])].map((value) => value.toLowerCase()).filter(Boolean);

function listRows(rows: readonly ExplorerRow[], textsOf: (row: ExplorerRow) => string[]): RowList[] {
  const lists = new Map<string, { steps: number[]; last: number }>();
  rows.forEach((row, at) => {
    for (const text of new Set(textsOf(row))) {
      const list = lists.get(text);
      if (list) {
        list.steps.push(at - list.last);
        list.last = at;
      } else lists.set(text, { steps: [at], last: at });
    }
  });
  return [...lists].map(([text, { steps }]): RowList => [text, steps]).sort(([a], [b]) => (a < b ? -1 : 1));
}

function cutLists(lists: readonly RowList[]): RowList[][] {
  const files: RowList[][] = [];
  let length = FILE_LENGTH;
  for (const list of lists) {
    if (length >= FILE_LENGTH) {
      files.push([]);
      length = 0;
    }
    files[files.length - 1].push(list);
    length += JSON.stringify(list).length;
  }
  return files;
}

/** The files of a large table by name, or nothing for a table that is small enough to load whole. */
export function cutExplorer({ rows: listed, bills, ...described }: PublishedExplorer): { head: BlockedExplorer; files: Map<string, unknown> } | null {
  const rows = bills ? billRowsForBlocks(bills) : listed;
  const length = rows.reduce((sum, row) => sum + JSON.stringify(row).length, 0);
  if (length < LARGE_TABLE_LENGTH) return null;
  const files = new Map<string, unknown>();
  const rowsPerFile = Math.ceil(rows.length / Math.ceil(length / FILE_LENGTH));
  for (let start = 0; start < rows.length; start += rowsPerFile) {
    // The lists stand in for these.
    const block = rows.slice(start, start + rowsPerFile).map(({ _filterVal: _f, _extraFilterVals: _e, _searchBlob: _b, ...row }) => row);
    files.set(`rows/${start / rowsPerFile}`, block);
  }
  const addLists = (kind: ListKind, textsOf: (row: ExplorerRow) => string[]): string[] =>
    cutLists(listRows(rows, textsOf)).map((lists, n) => {
      files.set(`${kind}/${n}`, lists);
      return lists[0][0];
    });
  const starts = {
    words: addLists('words', (row) => searchedWordsOf(row._searchBlob ?? buildSearchBlob(row))),
    filters: addLists('filters', filterValuesOf),
  };
  for (const { key, sortable } of described.columns) {
    if (sortable !== false) files.set(`order/${key}`, rankRows(rows, key));
  }
  return { head: { ...described, blocks: { rows: rows.length, ...(bills && { isBills: true as const }), rowsPerFile, starts } }, files };
}

/** Reads one file of a table by the name that the build gave it. */
type ReadFile = <T>(name: string) => Promise<T>;

/** Marks the rows of every word that fits: the word itself, or each word that begins with it. */
async function findRows(read: ReadFile, { rows, starts }: ExplorerBlocks, kind: ListKind, text: string): Promise<Uint8Array> {
  const isFit = (word: string): boolean => (kind === 'words' ? word.startsWith(text) : word === text);
  const names = starts[kind].flatMap((start, n) => {
    const next = starts[kind][n + 1];
    return (start <= text || isFit(start)) && (next === undefined || next > text) ? [`${kind}/${n}`] : [];
  });
  const found = new Uint8Array(rows);
  for (const lists of await Promise.all(names.map((name) => read<RowList[]>(name)))) {
    for (const [word, steps] of lists) {
      if (!isFit(word)) continue;
      let at = 0;
      for (const step of steps) found[(at += step)] = 1;
    }
  }
  return found;
}

async function readRows(read: ReadFile, { rowsPerFile }: ExplorerBlocks, numbers: readonly number[]): Promise<ExplorerRow[]> {
  const wanted = [...new Set(numbers.map((at) => Math.floor(at / rowsPerFile)))];
  const files = new Map(await Promise.all(wanted.map(async (n) => [n, await read<ExplorerRow[]>(`rows/${n}`)] as const)));
  return numbers.map((at) => files.get(Math.floor(at / rowsPerFile))![at % rowsPerFile]);
}

/** One page of the matching rows. `readAll` reads every one of them, for a download. */
export async function selectBlockedRows({ blocks, columns }: BlockedExplorer, params: DashboardExploreParams, read: ReadFile) {
  const filter = (params.filter ?? 'all').trim().toLowerCase();
  const { filters, words, first } = blocks.isBills
    ? billQuestion(params)
    : { filters: filter && filter !== 'all' ? [filter] : [], words: params.query ?? '', first: undefined };
  const isSorted = columns.some((c) => c.key === params.sort && c.sortable !== false);
  const [ranks, best, limits, texts] = await Promise.all([
    isSorted ? read<(number | null)[]>(`order/${params.sort}`) : null,
    first ? findRows(read, blocks, 'filters', first) : null,
    Promise.all(filters.map((value) => findRows(read, blocks, 'filters', value))),
    Promise.all([...new Set(searchedWordsOf(words))].map((word) => findRows(read, blocks, 'words', word))),
  ]);
  const matching: number[] = [];
  for (let at = 0; at < blocks.rows; at++) {
    if (limits.every((rows) => rows[at]) && (best?.[at] || texts.every((rows) => rows[at]))) matching.push(at);
  }
  if (ranks) {
    const sign = params.dir === 'asc' ? 1 : -1;
    // A missing value comes last in either direction.
    matching.sort((a, b) => (ranks[a] === null || ranks[b] === null ? Number(ranks[a] === null) - Number(ranks[b] === null) : sign * (ranks[a] - ranks[b])));
  } else if (best) {
    matching.sort((a, b) => best[b] - best[a]);
  }
  const { start, end, ...page } = pageRange(matching.length, params);
  return {
    ...page,
    pageRows: await readRows(read, blocks, matching.slice(start, end)),
    readAll: () => readRows(read, blocks, matching),
  };
}

/** Reads the files of one published table. */
export const tableFiles = (folder: string, signal?: AbortSignal): ReadFile => (name) => loadSiteFile(`${folder}/${name}`, signal);
