import { splitLongTitle } from '../../utils/titleParts';

/** A heading longer than this takes a smaller size, so it doesn't fill a phone screen. */
const LARGE_SIZE_LENGTH = 70;
/** Official titles without a semicolon can run to a paragraph. */
const MEDIUM_SIZE_LENGTH = 180;

function sizeOf(heading: string): string {
  if (heading.length <= LARGE_SIZE_LENGTH) return 'text-2xl sm:text-3xl';
  return heading.length <= MEDIUM_SIZE_LENGTH ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl';
}

/** The page heading of a record. A long official title shows its first part large and lists the rest. */
export function RecordHeading({ title, className = '' }: { title: string; className?: string }) {
  const { heading, others } = splitLongTitle(title);
  return (
    <h1 className={`max-w-4xl text-ink ${className}`.trim()}>
      <span className={`block font-editorial font-normal leading-tight ${sizeOf(heading)}`}>{heading}</span>
      {others.length > 0 && (
        <span className="mt-3 block space-y-1.5 font-sans text-sm sm:text-base font-normal text-ink-secondary">
          {others.map(({ text, joint }, i) => (
            <span key={i} className="flex gap-2">
              <span className="sr-only">{joint}</span>
              <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-sm bg-line-strong" />
              <span className="min-w-0">{text}</span>
            </span>
          ))}
        </span>
      )}
    </h1>
  );
}
