import type { DataTableSection } from '../../../types/visualizations';
import { findUnsearchedRows } from '../../../utils/coverageDisplay';
import { AsyncState } from '../../ui/AsyncState';

/** For a table with its filter on: says when the filter could not look through every row. */
export function PartialRowsNotice({ table }: { table: DataTableSection }) {
  const part = findUnsearchedRows(table);
  if (!part) return null;
  return (
    <AsyncState kind="partial" loadedRows={part.loaded} totalRows={part.total} className="mt-4" />
  );
}
