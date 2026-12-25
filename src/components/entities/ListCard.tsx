import { useId, useState, type ReactNode } from 'react';
import { useIsPhone } from '../../hooks/useMediaQuery.ts';
import { Card } from '../ui/Card.tsx';
import { SectionHeader } from '../ui/SectionHeader.tsx';
import { ShowMore } from '../ui/ShowMore.tsx';

const PHONE_ROWS = 4;
const DESKTOP_ROWS = 6;
const STEP = 20;

/** A titled list that starts short. Every list of the entities pages is one of these. */
export function ListCard<T>({
  id,
  title,
  headingLevel = 'h2',
  source,
  note,
  items,
  initial,
  noun,
  renderItem,
  emptyText,
  footer,
}: {
  id?: string;
  title: string;
  headingLevel?: 'h2' | 'h3';
  /** Whose records the list comes from. */
  source?: string;
  /** What the count covers, or what the list leaves out. */
  note?: ReactNode;
  items: readonly T[];
  /** Rows at first. Left out, it depends on the screen. */
  initial?: number;
  noun: readonly [one: string, many: string];
  /** Returns an `li`. */
  renderItem: (item: T) => ReactNode;
  emptyText?: string;
  footer?: ReactNode;
}) {
  const isPhone = useIsPhone();
  const listId = useId();
  const [asked, setAsked] = useState<number | null>(null);
  const first = initial ?? (isPhone ? PHONE_ROWS : DESKTOP_ROWS);
  const shown = Math.min(asked ?? first, items.length);
  return (
    <Card id={id} padding="none" ariaLabel={title} className="scroll-mt-24">
      <div className="space-y-1 px-4 py-4 sm:px-5">
        <SectionHeader title={title} headingLevel={headingLevel} />
        {note && <p className="text-sm text-ink-secondary">{note}</p>}
        {source && <p className="text-xs text-ink-muted">Source: {source}</p>}
      </div>
      {items.length > 0 ? (
        <ul id={listId} className="divide-y divide-line-subtle border-t border-line-subtle">
          {items.slice(0, shown).map(renderItem)}
        </ul>
      ) : (
        emptyText && (
          <p className="border-t border-line-subtle px-4 py-3 text-sm text-ink-secondary sm:px-5">{emptyText}</p>
        )
      )}
      <ShowMore
        listId={listId}
        shown={shown}
        total={items.length}
        initial={first}
        step={STEP}
        noun={noun}
        listName={title}
        onChange={setAsked}
        className="border-t border-line-subtle px-4 py-3 sm:px-5"
      />
      {footer && <div className="border-t border-line-subtle px-4 py-2 sm:px-5">{footer}</div>}
    </Card>
  );
}
