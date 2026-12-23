import { useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Button, type ButtonSize } from './Button';
import { ControlRow } from './ControlRow';

export interface ShowMoreProps {
  /** ID of the element whose children are the rows or items. */
  listId: string;
  shown: number;
  total: number;
  /** How many show at first, and again after "Show first N". */
  initial: number;
  /** How many one press adds. Leave it out to show all the rest. */
  step?: number;
  /** The word for one and for many, such as `['row', 'rows']`. */
  noun: readonly [one: string, many: string];
  /** Read out after the button text, for a page with several lists. */
  listName?: string;
  onChange: (shown: number) => void;
  size?: ButtonSize;
  className?: string;
  /** Text beside the buttons. */
  children?: ReactNode;
}

/**
 * The buttons under a list that starts short. A pressed button can go away or be
 * pushed far down by what it adds, so focus moves: to the first item it added, or
 * back to "Show more" when the list is short again.
 */
export function ShowMore({
  listId,
  shown,
  total,
  initial,
  step = Infinity,
  noun,
  listName,
  onChange,
  size,
  className = '',
  children,
}: ShowMoreProps) {
  const moreButton = useRef<HTMLButtonElement>(null);
  if (total <= initial) return null;

  const added = Math.min(step, total - shown);
  const nameEnd = listName ? <span className="sr-only"> in {listName}</span> : null;

  function showMore() {
    const lastItem = document.getElementById(listId)?.lastElementChild;
    flushSync(() => onChange(shown + added));
    const firstAdded = lastItem?.nextElementSibling;
    if (!(firstAdded instanceof HTMLElement)) return;
    if (!firstAdded.hasAttribute('tabindex')) firstAdded.setAttribute('tabindex', '-1');
    firstAdded.focus();
  }

  function showFirst() {
    flushSync(() => onChange(initial));
    moreButton.current?.focus();
  }

  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 ${className}`.trim()}>
      {children}
      <ControlRow>
        {added > 0 && (
          <Button ref={moreButton} size={size} aria-controls={listId} onClick={showMore}>
            <span>
              Show {added.toLocaleString('en-US')} more {added === 1 ? noun[0] : noun[1]}
              {nameEnd}
            </span>
          </Button>
        )}
        {shown > initial && (
          <Button variant="ghost" size={size} aria-controls={listId} onClick={showFirst}>
            <span>
              Show first {initial.toLocaleString('en-US')} {initial === 1 ? noun[0] : noun[1]}
              {nameEnd}
            </span>
          </Button>
        )}
      </ControlRow>
    </div>
  );
}
