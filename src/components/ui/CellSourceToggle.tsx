import { useState, type ReactNode } from 'react';
import { SourceLink } from '../ActionDestination';

export interface CellSourceToggleProps {
  link: { url: string; label: string; isAction?: boolean };
  val: string;
  /** A second line that belongs to the value, so it stays above the source control. */
  subtext?: ReactNode;
  mono?: boolean;
  rowContext?: string;
  rowNumber?: number;
}

/**
 * Renders an official identifier cleanly in table cells and mounts its
 * outbound source link only after the reader clicks "Source", keeping default
 * tables well below the 15-external-link ceiling without removing any source.
 */
export function CellSourceToggle({
  link,
  val,
  subtext,
  mono = false,
  rowContext,
  rowNumber,
}: CellSourceToggleProps) {
  const [open, setOpen] = useState(false);
  if (link.isAction) {
    return (
      <span className="inline-flex flex-col items-start gap-0.5">
        <SourceLink link={link} text={val} accent={mono} />
        {subtext}
      </span>
    );
  }
  const trimmedVal = val.trim();
  const trimmedContext = rowContext?.trim().slice(0, 90);
  const baseSubject =
    trimmedContext && trimmedContext.toLowerCase() !== trimmedVal.toLowerCase()
      ? trimmedVal
        ? `${trimmedVal} — ${trimmedContext}`
        : trimmedContext
      : trimmedVal || link.label || 'this record';
  const subject = rowNumber ? `${baseSubject} (row ${rowNumber})` : baseSubject;

  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <span className={mono ? 'font-mono text-ink' : 'text-ink'}>{val}</span>
      {subtext}
      {open ? (
        <span className="inline-flex flex-wrap items-center gap-2 text-xs">
          <SourceLink link={link} text={`View source (${val})`} accent={mono} />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
            }}
            aria-label={`Hide official source link for ${subject}`}
            className="inline-flex min-h-11 min-w-11 sm:min-h-6 sm:min-w-6 items-center py-1 sm:py-0 text-ink-muted underline underline-offset-2 hover:text-ink cursor-pointer"
          >
            Hide
          </button>
        </span>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
          aria-expanded={false}
          aria-label={`Show official source link for ${subject}`}
          className="inline-flex min-h-11 min-w-11 sm:min-h-6 sm:min-w-6 items-center py-1 sm:py-0 text-xs text-ink-muted underline underline-offset-2 decoration-line hover:text-link hover:decoration-accent-line cursor-pointer"
        >
          Source
        </button>
      )}
    </span>
  );
}
