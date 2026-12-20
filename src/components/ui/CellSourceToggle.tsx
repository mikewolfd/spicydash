import { useState } from 'react';
import { SourceLink } from '../ActionDestination';

export interface CellSourceToggleProps {
  link: { url: string; label: string };
  val: string;
  mono?: boolean;
}

/**
 * Renders an official identifier cleanly in table cells and mounts its
 * outbound source link only after the reader clicks "Source", keeping default
 * tables well below the 15-external-link ceiling without removing any source.
 */
export function CellSourceToggle({ link, val, mono = false }: CellSourceToggleProps) {
  const [open, setOpen] = useState(false);

  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <span className={mono ? 'font-mono text-ink' : 'text-ink'}>{val}</span>
      {open ? (
        <span className="inline-flex items-center gap-2 text-xs">
          <SourceLink link={link} text={`View source (${val})`} accent={mono} />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
            }}
            className="text-ink-muted underline underline-offset-2 hover:text-ink cursor-pointer"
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
          aria-label={`Show official source link for ${val}`}
          className="text-xs text-ink-muted underline underline-offset-2 decoration-line hover:text-link hover:decoration-accent-line cursor-pointer"
        >
          Source
        </button>
      )}
    </span>
  );
}
