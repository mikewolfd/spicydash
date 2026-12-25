import { SISTER_SITES } from '../data/sisterSites';
import type { SisterLink } from '../utils/sisterLinks';
import { ExternalLink } from './ui/ExternalLink';

/** One line at the end of a page, for the question that a sister site takes further. */
export function SisterSiteNote({ link, className = '' }: { link?: SisterLink; className?: string }) {
  if (!link) return null;
  return (
    <p data-testid="sister-site-note" className={`text-sm text-ink-secondary leading-relaxed ${className}`.trim()}>
      {link.question}{' '}
      <ExternalLink href={link.url}>
        {link.action}, on {link.site.name}
      </ExternalLink>
    </p>
  );
}

/** What each sister site is for and who makes it. */
export function SisterSitesList() {
  return (
    <ul className="space-y-4">
      {Object.values(SISTER_SITES).map((site) => (
        <li key={site.url}>
          <ExternalLink href={site.url}>{site.name}</ExternalLink>
          <p>{site.about}</p>
          <p className="mt-1 text-sm text-ink-muted">{site.credit}</p>
        </li>
      ))}
    </ul>
  );
}
