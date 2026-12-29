import { asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { NAME_NOT_SHOWN, shownFilerName } from '../../../utils/organizationNames.ts';
import { spellOutDates } from '../../../utils/readerText.ts';
import {
  buildSearchBlob,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { fccBureauName, parseFccFilingRow } from '../../core/fccFilings.ts';
import { linkTo } from '../../dossiers/dossierHelpers.ts';
import { readWholeTable, sortDescendingBy } from './explorerDatasetHelpers.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

type RawRow = Record<string, unknown>;

function formatFccLabelCase(raw: string): string {
  const cleaned = fccBureauName(raw);
  if (!cleaned) return '';
  return cleaned.replace(/\b(And|Of|The|For|In|On|To|At|By)\b/g, (word, _g, offset: number) =>
    offset === 0 ? word : word.toLowerCase()
  );
}

function asRows(value: unknown): RawRow[] {
  return Array.isArray(value) ? (value as RawRow[]) : [];
}

function andMore(others: number, noun: string): string {
  return `and ${others.toLocaleString('en-US')} more ${others === 1 ? noun : `${noun}s`}`;
}

/**
 * One row per filing. Filers stay plain text: the FCC gives a typed name and no ID, and a name
 * such as "Lumen" also belongs to unrelated companies. Private people are not named.
 */
export function transformFccFilingExplorerRows(raw: RawRow[]): ExplorerRow[] {
  return sortDescendingBy(raw, (r) => s(r.date_received)).map((r, i): ExplorerRow => {
    const proceedings = asRows(r.proceedings);
    const [proceeding = {}] = proceedings;
    const dockets = proceedings.map((p) => s(p.name || p.id_proceeding)).filter(Boolean);
    const filers = asRows(r.filers)
      .map((f) => shownFilerName(s(f.name)))
      .map((name) => (name === NAME_NOT_SHOWN ? name : formatFccLabelCase(normalizeDisplayName(name))))
      .filter(Boolean);
    const [bureau = NOT_REPORTED, ...otherBureaus] = parseFccFilingRow(r).bureauNames.map(formatFccLabelCase);
    const subId = s(r.id_submission);
    const received = s(r.date_received).slice(0, 10);
    const row: ExplorerRow = {
      id: `fcc-f-${subId || i}`,
      _filterVal: bureau,
      ...(otherBureaus.length > 0 ? { _extraFilterVals: otherBureaus } : {}),
      cells: {
        proceeding:
          s(proceeding.description_display || proceeding.description) ||
          (dockets[0] ? `Proceeding ${dockets[0]}` : NOT_REPORTED),
        docket: dockets[0] || NOT_REPORTED,
        filer: filers[0] || NOT_REPORTED,
        type: normalizeDisplayName(s(r.submission_type)) || NOT_REPORTED,
        bureau,
        received: received || NOT_REPORTED,
      },
      cellSubtext: {
        ...(dockets.length > 1 ? { docket: andMore(dockets.length - 1, 'docket') } : {}),
        ...(filers.length > 1 ? { filer: andMore(filers.length - 1, 'filer') } : {}),
        ...(otherBureaus.length > 0 ? { bureau: andMore(otherBureaus.length, 'bureau') } : {}),
      },
      ...(dockets[0] ? { cellDestinations: { proceeding: linkTo('fcc-proceeding', dockets[0]) } } : {}),
      ...(subId
        ? {
            cellHrefs: {
              received: {
                url: `https://www.fcc.gov/ecfs/document/${encodeURIComponent(subId)}/1`,
                label: 'View this filing on FCC.gov',
                external: true,
              },
            },
          }
        : {}),
      sortValues: { received: s(r.date_received) },
    };
    row._searchBlob = [buildSearchBlob(row), ...dockets, ...filers].join(' ').toLowerCase();
    return row;
  });
}

export async function loadTelecomIndependentExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const raw = await readWholeTable(ctx, 'fcc_filings', [
    'id_submission',
    'bureaus',
    'date_received',
    'submission_type',
    'proceedings',
    'filers',
  ]);
  const rows = transformFccFilingExplorerRows(raw);
  const oldest = rows[rows.length - 1]?.cells.received;
  return {
    title: 'All FCC filings',
    subtitle: `Comments, notices, and other papers filed with the Federal Communications Commission${oldest && oldest !== NOT_REPORTED ? ` since ${spellOutDates(oldest)}` : ''}. A name that may be a private person’s is not shown.`,
    searchPlaceholder: 'Search proceeding topic, docket number, filer, or bureau…',
    sourceTable: 'fcc_filings',
    activeTab: 'default',
    filterLabel: 'FCC bureau',
    filterOptions: topFilterOptions(rows.flatMap((r) => [r._filterVal || '', ...(r._extraFilterVals ?? [])])),
    sourceTotalRows: ctx.tableCount('fcc_filings'),
    scannedRows: raw.length,
    columns: [
      { key: 'proceeding', label: 'Proceeding subject' },
      { key: 'docket', label: 'Docket', mono: true },
      { key: 'filer', label: 'Filer' },
      { key: 'type', label: 'Filing type' },
      { key: 'bureau', label: 'Bureau' },
      { key: 'received', label: 'Received (view filing)', mono: true },
    ],
    rows,
  };
}
