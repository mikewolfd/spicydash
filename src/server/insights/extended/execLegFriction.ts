import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import { distinctKeys } from '../../dashboardSources.ts';
import {
  makeBars,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { partOf, takeawayList } from '../findings.ts';

export function transformExecLegFriction(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  eos: ExtendedTableSlice,
  sapCount: number
): InsightDashboard {
  const distinctEoNumbers = new Set(
    eos.rows.map((r) => str(r.executive_order_number)).filter(Boolean)
  ).size;

  const byPresident = topCounts(eos.rows, 'president_name', 'Unspecified', normalizeDisplayName);
  const topPresident = byPresident.find((p) => p.key !== 'Unspecified');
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
        title: str(r.title, 'Executive order'),
        president: str(r.president_name, 'Not listed'),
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

  const latestEo = recentEos[0];
  const latestEoNum = str(latestEo?.executive_order_number);
  const latestSigned = formatIsoDate(latestEo?.signing_date);
  const latestPub = formatIsoDate(latestEo?.publication_date);
  const latestEoSummary = latestEoNum
    ? `EO ${latestEoNum}${latestSigned ? ` (signed ${latestSigned}${latestPub ? `, published ${latestPub}` : ''})` : ''}`
    : latestSigned || 'Available in table';

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${distinctEoNumbers.toLocaleString('en-US')} distinct executive orders (${eos.totalRows.toLocaleString('en-US')} observations) and ${sapCount.toLocaleString('en-US')} SAPs`,
    cardSummary: `Browse ${distinctEoNumbers.toLocaleString('en-US')} executive orders by signing date and read the White House position on selected bills.`,
    whyItMatters: `Executive orders and formal White House Statements of Administration Policy document presidential directives and positions on pending bills.`,
    takeaways: takeawayList(
      topPresident &&
        `${topPresident.key} has the most records in this archive: ${partOf(topPresident.count, eos.totalRows, 'records')}. One order can have more than one record.`,
      latestEo && latestSigned && `The most recent order with a date is ${latestEoSummary}.`
    ),
    stats: [
      {
        label: 'Distinct order numbers',
        value: distinctEoNumbers.toLocaleString('en-US'),
        plainNote: `${eos.totalRows.toLocaleString('en-US')} observations. ${eos.rows.filter((r) => !str(r.executive_order_number)).length} have no order number.`,
        stafferNote:
          'Distinct executive_order_number in executive_order_observations',
      },
      {
        label: 'White House SAPs',
        value: sapCount.toLocaleString('en-US'),
        plainNote: 'Statements of Administration Policy',
        stafferNote: 'Total rows in administration_policy_statements',
      },
      {
        label: 'Latest order signed',
        value: latestSigned || 'Undated',
        plainNote: latestEoNum ? `EO ${latestEoNum}` : 'Most recent signed EO',
        scopeNote: latestPub ? `Published ${latestPub}` : undefined,
        stafferNote: 'Max signing_date in executive_order_observations',
      },
      {
        label: 'Presidents covered',
        value: String(distinctKeys(eos.rows, (r) => str(r.president_name))),
        plainNote: 'Distinct president names in the archive',
        stafferNote:
          'Distinct president_name values in executive_order_observations',
      },
    ],
    comparisonChart: {
      id: 'exec-orders-by-president',
      title: 'Executive order records by president',
      subtitle: `All ${eos.totalRows.toLocaleString('en-US')} records in the archive. One order can have more than one record.`,
      sourceTable: 'executive_order_observations',
      primarySeriesName: 'Records',
      unit: 'count',
      points: makeBars(
        byPresident.map((p) => ({
          label: p.key,
          value: p.count,
          valueLabel: `${p.count.toLocaleString('en-US')} records`,
          explorerFilter: { tab: 'orders', filter: p.key },
        }))
      ),
    },
    tables: [
      {
        id: 'exec-recent-orders',
        title: 'Recent executive order records',
        subtitle: 'Newest signing date first. Orders without a date come last.',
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
  const [eos, saps] = await Promise.all([
    ctx.read(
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
    ),
    ctx.count('administration_policy_statements'),
  ]);
  return transformExecLegFriction(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    eos,
    saps.totalRows
  );
}
