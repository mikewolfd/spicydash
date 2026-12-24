import type { DataTableColumn, DataTableRow } from '../../../types/visualizations';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer';
import { ActionDestination } from '../../ActionDestination';
import { CivicLink } from '../../CivicLink';
import { CellSourceToggle } from '../../ui/CellSourceToggle';

const OFFICIAL_ID_COLUMN_RE =
  /^(?:rin|docket|usc|stat|cfr|plaw|table3|gaoReport|bill|cik|ein|bioguide|uei|npi|govinfo)$/i;

export interface DataTableCellProps {
  row: DataTableRow;
  col: DataTableColumn;
  colIdx: number;
  rowNumber?: number;
  /** Also link values in well-known ID columns that carry no explicit officialIdType. */
  linkKnownIdColumns?: boolean;
}

function officialLinkFor(
  row: DataTableRow,
  col: DataTableColumn,
  val: string,
  linkKnownIdColumns: boolean
) {
  if (row.cellHrefs?.[col.key]?.url) return row.cellHrefs[col.key];
  const isOfficialCol =
    Boolean(col.officialIdType) ||
    (linkKnownIdColumns && OFFICIAL_ID_COLUMN_RE.test(col.key));
  if (!isOfficialCol) return null;
  const idType = col.officialIdType ?? col.label;
  return composeOfficialSourceLink(
    val,
    row.cells.congress ? `${idType} ${row.cells.congress}` : idType
  );
}

function rowContextFor(row: DataTableRow, colKey: string): string | undefined {
  return (
    row.cells.title ||
    row.cells.name ||
    row.cells.agency ||
    row.cells.entity ||
    row.cells.subject ||
    row.cells.summary ||
    Object.entries(row.cells).find(([k, v]) => k !== colKey && Boolean(v?.trim()))?.[1]
  );
}

/** One table cell: value, its link or source button, and subtext. Shared by every dashboard table. */
export function DataTableCell({
  row,
  col,
  colIdx,
  rowNumber,
  linkKnownIdColumns = false,
}: DataTableCellProps) {
  const val = row.cells[col.key] ?? '';
  const cellDest = row.cellDestinations?.[col.key];
  const cellSubtext = row.cellSubtext?.[col.key];
  const sourceLink =
    cellDest?.kind === 'external'
      ? { url: cellDest.url, label: cellDest.label }
      : cellDest
        ? null
        : officialLinkFor(row, col, val, linkKnownIdColumns);

  const subtext = cellSubtext ? (
    <span className="mt-0.5 block font-sans text-xs font-normal leading-snug text-ink-muted whitespace-normal">
      {cellSubtext}
    </span>
  ) : null;

  return (
    <>
      {/* Not a flex box: ClampedCell counts lines, and a flex box is one line however tall it is. */}
      <div className={colIdx === 0 ? 'font-medium text-ink' : 'text-ink-secondary'}>
        {sourceLink ? (
          <CellSourceToggle
            link={sourceLink}
            val={val}
            subtext={subtext}
            mono={col.mono}
            rowContext={rowContextFor(row, col.key)}
            rowNumber={rowNumber}
          />
        ) : cellDest ? (
          <ActionDestination destination={cellDest} text={val} accent={col.mono} />
        ) : (
          <CivicLink
            text={val}
            colKey={col.key}
            colLabel={col.label}
            targetRecordId={colIdx === 0 ? row.targetRecordId : undefined}
            accent={col.mono}
          />
        )}
      </div>
      {!sourceLink && subtext}
    </>
  );
}
