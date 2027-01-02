import { flushSync } from 'react-dom';
import type { DataTableSection } from '../../types/visualizations';
import { jumpToSectionById } from '../../utils/destinationModel';
import { Button } from './Button';
import { Card } from './Card';
import { GlossaryText } from './TermDef';

/**
 * Stands in for a table until the reader opens it. The button goes away with this
 * card, so focus moves on to the table, which must take over the card's ID.
 */
export function CollapsedTableCard({
  table,
  onOpen,
}: {
  table: Pick<DataTableSection, 'id' | 'title' | 'rows' | 'totalMatches'>;
  onOpen: () => void;
}) {
  const loaded = table.rows.length;
  const total = table.totalMatches ?? loaded;
  const rowCount = `${loaded.toLocaleString('en-US')} ${loaded === 1 ? 'row' : 'rows'}`;
  const statusLine =
    loaded === 0 && total > 0
      ? `${total.toLocaleString('en-US')} ${total === 1 ? 'record' : 'records'} on file — individual rows are not loaded in this preview`
      : loaded === 0
        ? 'No rows loaded in this preview'
        : total > loaded
          ? `${loaded.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} rows loaded`
          : `${rowCount} available`;
  const buttonLabel = loaded === 0 ? 'Show details' : `Show ${rowCount}`;
  return (
    <Card id={table.id} className="scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-editorial font-semibold text-xl text-ink">
            <GlossaryText text={table.title} as="label" />
          </h2>
          <p className="mt-0.5 font-sans text-xs text-ink-secondary">{statusLine}</p>
        </div>
        <Button
          data-opens-section="true"
          onClick={() => {
            flushSync(onOpen);
            jumpToSectionById(table.id);
          }}
        >
          <span>
            {buttonLabel}
            <span className="sr-only"> of {table.title}</span>
          </span>
        </Button>
      </div>
    </Card>
  );
}
