/**
 * Bill titles from SpicyEngine, which holds over 420,000 bills. This site's own index holds only
 * the newest. The engine is asked only when `SPICYENGINE_URL` is set. A late or failed answer
 * means that the search goes on without it.
 */
import { formatBillIdLabel } from '../../utils/civicPrimitives.ts';
import { postJsonToOwnService } from '../../utils/ddkFetch.ts';
import { logDegradedRead } from '../logger.ts';

export interface EngineBill {
  /** The ID this site opens bills by, such as "111-hr-3590". */
  billId: string;
  congress: string;
  /** "H.R. 3590" */
  code: string;
  title: string;
}

/** Bills whose title has every word, or null when the engine did not answer in time. */
export type FindBillsByTitle = (query: string) => Promise<EngineBill[] | null>;

export interface EngineBillOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  /** How long a reader's search waits. The whole search has 400 ms (UX-54). */
  waitMs?: number;
  /** How long the request itself may run. A late answer is kept for the next search. */
  requestMs?: number;
  now?: () => number;
}

/** The most the engine returns for one request. */
const RESULT_LIMIT = 50;
const CACHE_ENTRIES = 500;
const CACHE_MS = 15 * 60 * 1000;
const MAX_OPEN_REQUESTS = 4;
/** After this many failures in a row the engine is left alone for a while. */
const FAILURES_BEFORE_PAUSE = 3;
const PAUSE_MS = 60 * 1000;
const BILL_ID = /^(\d+)-[a-z]+-\d+$/;

function toBill(hit: unknown): EngineBill | null {
  if (typeof hit !== 'object' || hit === null) return null;
  const { source_id: source, member_key: key, title } = hit as Record<string, unknown>;
  if (source !== 'congress_bills' || typeof key !== 'string' || typeof title !== 'string') return null;
  const congress = key.match(BILL_ID)?.[1];
  if (!congress || !title.trim()) return null;
  return { billId: key, congress, code: formatBillIdLabel(key), title: title.trim() };
}

export function createEngineBillSearch({
  baseUrl,
  fetchImpl,
  waitMs = 250,
  requestMs = 5_000,
  now = Date.now,
}: EngineBillOptions): FindBillsByTitle {
  const url = new URL('/v1/search', baseUrl);
  const answers = new Map<string, { at: number; bills: EngineBill[] }>();
  const open = new Map<string, Promise<EngineBill[] | null>>();
  let failures = 0;
  let pausedUntil = 0;

  async function request(query: string): Promise<EngineBill[]> {
    const body = await postJsonToOwnService<{ results?: unknown }>(
      url,
      {
        query,
        collection: 'legislation',
        source_id: 'congress_bills',
        matching: 'all',
        limit: RESULT_LIMIT,
        hybrid: false,
        search_fields: { text: [], include_title: true, include_identifiers: false },
      },
      { timeoutMs: requestMs, fetchImpl }
    );
    if (!Array.isArray(body.results)) throw new Error('SpicyEngine answered without results');
    return body.results.flatMap((hit) => toBill(hit) ?? []);
  }

  function ask(query: string): Promise<EngineBill[] | null> {
    const asked = request(query)
      .then((bills) => {
        failures = 0;
        answers.delete(query);
        answers.set(query, { at: now(), bills });
        if (answers.size > CACHE_ENTRIES) answers.delete(answers.keys().next().value!);
        return bills;
      })
      .catch((err: unknown) => {
        failures += 1;
        if (failures >= FAILURES_BEFORE_PAUSE) pausedUntil = now() + PAUSE_MS;
        logDegradedRead('spicyEngine', 'bills', err);
        return null;
      })
      .finally(() => open.delete(query));
    open.set(query, asked);
    return asked;
  }

  return async (rawQuery) => {
    const query = rawQuery.trim().replace(/\s+/g, ' ').toLowerCase();
    const saved = answers.get(query);
    if (saved && now() - saved.at < CACHE_MS) return saved.bills;
    let asked = open.get(query);
    if (!asked) {
      if (now() < pausedUntil || open.size >= MAX_OPEN_REQUESTS) return null;
      asked = ask(query);
    }
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), waitMs);
    });
    return Promise.race([asked, late]).finally(() => clearTimeout(timer));
  };
}

/** The engine named by `SPICYENGINE_URL`, or null when the setting is empty. */
export function engineBillSearchFromEnv(env: NodeJS.ProcessEnv = process.env): FindBillsByTitle | null {
  const baseUrl = env.SPICYENGINE_URL?.trim();
  return baseUrl ? createEngineBillSearch({ baseUrl }) : null;
}
