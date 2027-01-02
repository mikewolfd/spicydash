import type { DataTableColumn, DataTableRow } from '../../../types/visualizations';
import { linkOfCell } from '../../../utils/officialRecordLinks';
import { ActionDestination } from '../../ActionDestination';
import { CivicLink } from '../../CivicLink';
import { CellSourceToggle } from '../../ui/CellSourceToggle';
import { GlossaryText } from '../../ui/TermDef';
import { readCellText } from './tableDisplay';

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
  const val = readCellText(row, col.key);
  const cellSubtext = row.cellSubtext?.[col.key];
  const { destination: cellDest, official: sourceLink } = linkOfCell(
    row,
    col,
    Boolean(col.officialIdType) || (linkKnownIdColumns && OFFICIAL_ID_COLUMN_RE.test(col.key))
  );

  const subtext = cellSubtext ? (
    <span className="mt-0.5 block font-sans text-xs font-normal leading-snug text-ink-muted whitespace-normal">
      <GlossaryText text={cellSubtext} />
    </span>
  ) : null;

  return (
    <>
      {/* Not a flex box: ClampedCell counts lines, and a flex box is one line however tall it is. Extra bottom padding prevents descender clipping (e.g. "y" in "company"). */}
      <div
        className={
          colIdx === 0
            ? 'font-medium leading-normal pb-0.5 text-ink'
            : col.mono
              ? 'font-medium leading-normal pb-0.5 text-ink'
              : 'leading-normal pb-0.5 text-ink-secondary'
        }
      >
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
