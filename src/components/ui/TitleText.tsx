import { shortenTitle } from '../../utils/titleParts';

/**
 * The name of a record in a link, list or card. A long official title shows its first part and how
 * many more there are; the whole title is on the page of the record and in the tooltip.
 */
export function TitleText({ text }: { text: string }) {
  const short = shortenTitle(text);
  if (short.text === text) return text;
  return (
    <span title={text}>
      {short.text}
      {short.more > 0 && <span className="font-normal text-ink-secondary"> and {short.more} more</span>}
    </span>
  );
}
