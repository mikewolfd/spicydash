import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatIsoDate,
  formatUtcShortDate,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import { countStat, type KeyedStat } from '../insightStats.ts';
import {
  makeBars,
  readableSpan,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

interface PresidentOrders {
  name: string;
  orders: number;
  firstSigned: string;
  lastSigned: string;
  /** Every signing date, oldest first. */
  dates: string[];
}

const NO_PRESIDENT = 'President not reported';

/** Counts each order number once. Notices and memos without a number are not orders. */
function ordersByPresident(rows: Record<string, unknown>[]): PresidentOrders[] {
  const byPresident = new Map<string, { numbers: Set<string>; dates: string[] }>();
  for (const row of rows) {
    const number = str(row.executive_order_number);
    if (!number) continue;
    const name = str(row.president_name, NO_PRESIDENT);
    const entry = byPresident.get(name) ?? { numbers: new Set<string>(), dates: [] };
    entry.numbers.add(number);
    const signed = formatIsoDate(row.signing_date);
    if (signed) entry.dates.push(signed);
    byPresident.set(name, entry);
  }
  return [...byPresident.entries()]
    .map(([name, { numbers, dates }]) => {
      const sorted = dates.sort();
      return {
        name,
        orders: numbers.size,
        firstSigned: sorted[0] ?? '',
        lastSigned: sorted.at(-1) ?? '',
        dates: sorted,
      };
    })
    .sort((x, y) => y.orders - x.orders || x.name.localeCompare(y.name));
}

/** A president with two separate terms gets two spans, or the bar would run through the term between them. */
function describeTerms(p: PresidentOrders, all: readonly PresidentOrders[]): string {
  if (p.name === NO_PRESIDENT) return readableSpan([p.firstSigned, p.lastSigned]);
  const between = all.find(
    (other) => other.name !== NO_PRESIDENT && other !== p && other.firstSigned > p.firstSigned && other.lastSigned < p.lastSigned
  );
  if (!between) return readableSpan([p.firstSigned, p.lastSigned]);
  const before = p.dates.filter((day) => day < between.firstSigned);
  const after = p.dates.filter((day) => day > between.lastSigned);
  return [before, after].map((days) => readableSpan([days[0], days[days.length - 1]])).join(', and ');
}

export function transformExecLegFriction(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  eos: ExtendedTableSlice,
  sapCount: number
): InsightDashboard {
  const presidents = ordersByPresident(eos.rows);
  const orderCount = new Set(
    eos.rows.map((r) => str(r.executive_order_number)).filter(Boolean)
  ).size;
  const unnumbered = eos.rows.filter((r) => !str(r.executive_order_number)).length;
  const firstSigned = presidents.reduce(
    (first, p) => (p.firstSigned && (!first || p.firstSigned < first) ? p.firstSigned : first),
    ''
  );
  const partial = presidents.find((p) => p.firstSigned && p.firstSigned === firstSigned);
  const startNote = firstSigned
    ? `Records start on ${formatUtcShortDate(firstSigned)}, so earlier orders${partial ? ` by ${partial.name}` : ''} are missing.`
    : 'The first signing date is not reported.';

  const recentEos = [...eos.rows]
    .filter((r) => str(r.title) || str(r.executive_order_number))
    .sort((a, b) => {
      const da = formatIsoDate(a.signing_date);
      const db = formatIsoDate(b.signing_date);
      if (da !== db) return db.localeCompare(da);
      const numDiff =
        num(b.executive_order_number) - num(a.executive_order_number);
      if (numDiff !== 0) return numDiff;
      return formatIsoDate(b.publication_date).localeCompare(
        formatIsoDate(a.publication_date)
      );
    })
    .slice(0, 15);

  const rows: DataTableRow[] = recentEos.map((r, idx) => {
    const eoNum = str(r.executive_order_number);
    const docNum = str(r.document_number);
    const frUrl = docNum
      ? `https://www.federalregister.gov/d/${encodeURIComponent(docNum)}`
      : composeOfficialSourceLink(eoNum ? `EO ${eoNum}` : '', 'Executive Order')
          ?.url;
    const cellHrefs: NonNullable<DataTableRow['cellHrefs']> = {};
    if (frUrl) {
      const label = eoNum
        ? `Open Executive Order ${eoNum} on FederalRegister.gov`
        : `Open Federal Register document ${docNum}`;
      cellHrefs.eo = { url: frUrl, label };
      cellHrefs.title = { url: frUrl, label };
    }
    const cellDestinations: NonNullable<DataTableRow['cellDestinations']> = {};
    if (eoNum) {
      cellDestinations.eo = {
        kind: 'archetype',
        archetype: 'executive-order',
        key: eoNum,
      };
      cellDestinations.title = {
        kind: 'archetype',
        archetype: 'executive-order',
        key: eoNum,
      };
    }
    const signed = formatIsoDate(r.signing_date);
    const published = formatIsoDate(r.publication_date);
    return {
      id: `eo-${eoNum || docNum || idx}`,
      cells: {
        eo: eoNum ? `EO ${eoNum}` : docNum || 'Unnumbered',
        title: str(r.title, 'Title not reported'),
        president: str(r.president_name, 'Not reported'),
        signed: signed || 'Undated',
        published: published || 'Undated',
      },
      cellDestinations:
        Object.keys(cellDestinations).length > 0 ? cellDestinations : undefined,
      cellHrefs:
        Object.keys(cellDestinations).length === 0 &&
        Object.keys(cellHrefs).length > 0
          ? cellHrefs
          : undefined,
      sortValues: {
        eo: num(r.executive_order_number),
        signed,
        published,
      },
    };
  });

  const latest = recentEos.find((r) => str(r.executive_order_number));
  const latestTitle = str(latest?.title);
  const latestSigned = formatIsoDate(latest?.signing_date);
  const latestPublished = formatIsoDate(latest?.publication_date);
  const top = presidents[0];
  const headline = top
    ? `${top.name} has signed ${top.orders.toLocaleString('en-US')} of the ${orderCount.toLocaleString('en-US')} executive orders signed since ${firstSigned ? formatUtcShortDate(firstSigned) : 'records began'}, more than any other president in that time`
    : `${orderCount.toLocaleString('en-US')} executive orders are on record`;

  const latestOrder: KeyedStat = {
    key: 'latest-order',
    label: 'Latest order signed',
    value: latestSigned ? formatUtcShortDate(latestSigned) : 'Undated',
    unitKind: 'date',
    asOfDate: latestSigned || undefined,
    plainNote: latest ? `EO ${str(latest.executive_order_number)}` : 'No numbered order',
    scopeNote: latestPublished ? `Published ${formatUtcShortDate(latestPublished)}` : undefined,
    stafferNote: 'executive_order_observations · latest signing date',
  };
  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. The data also holds ${sapCount.toLocaleString('en-US')} White House statements on bills in Congress.`,
    takeaways: latestTitle ? [`The newest order, EO ${str(latest?.executive_order_number)}, is titled “${latestTitle}”.`] : [],
    stats: [
      countStat({
        key: 'orders',
        label: 'Executive orders',
        value: orderCount,
        plainNote: 'Each order number is counted once',
        scopeNote: startNote,
        stafferNote: 'executive_order_observations · distinct order numbers',
      }),
      countStat({
        key: 'policy-statements',
        label: 'White House statements on bills',
        value: sapCount,
        plainNote: 'Official positions sent to Congress on pending bills',
        stafferNote: 'administration_policy_statements · rows',
      }),
      latestOrder,
      countStat({
        key: 'presidents',
        label: 'Presidents covered',
        value: presidents.length,
        plainNote: `From ${partial?.name ?? 'the first president on record'} onward`,
        stafferNote: 'executive_order_observations · distinct presidents',
      }),
    ],
    comparisonChart: {
      id: 'exec-orders-by-president',
      title: 'Executive orders signed, by president',
      subtitle: `${startNote} Presidents served different lengths of time.${unnumbered > 0 ? ` ${unnumbered.toLocaleString('en-US')} related documents without an order number are not counted.` : ''}`,
      sourceTable: 'executive_order_observations',
      primarySeriesName: 'Executive orders',
      unit: 'count',
      points: makeBars(
        presidents.map((p) => ({
          label: p.name,
          value: p.orders,
          valueLabel: `${p.orders.toLocaleString('en-US')} orders`,
          meta: describeTerms(p, presidents),
          tableFilter:
            p.name === NO_PRESIDENT ? undefined : { tab: 'orders', filter: normalizeDisplayName(p.name) },
        }))
      ),
    },
    tables: [
      {
        id: 'exec-recent-orders',
        title: 'Newest executive orders',
        subtitle: 'Sorted by signing date. Documents without a date come last.',
        sourceTable: 'executive_order_observations',
        columns: [
          { key: 'eo', label: 'Order number', mono: true, officialIdType: 'eo' },
          { key: 'title', label: 'Executive order title' },
          { key: 'president', label: 'President' },
          { key: 'signed', label: 'Signed', mono: true },
          { key: 'published', label: 'Published', mono: true },
        ],
        rows,
      },
    ],
  };
}

export async function buildExecLegFrictionInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const saps = ctx.count('administration_policy_statements');
  const eos = await ctx.read(
    'executive_order_observations',
    [
      'executive_order_number',
      'document_number',
      'publication_date',
      'signing_date',
      'title',
      'president_name',
    ],
    5_000
  );
  return transformExecLegFriction(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    eos,
    saps.totalRows
  );
}
