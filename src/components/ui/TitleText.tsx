import { shortenTitle } from '../../utils/titleParts';

/** The name of a record in a link, list or card. The whole title is on the page of the record and in the tooltip. */
export function TitleText({ text }: { text: string }) {
  const short = shortenTitle(text);
  return short === text ? text : <span title={text}>{short}</span>;
}
