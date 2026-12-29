import { CONSULTING_CONTACT_URL, CONSULTING_NAME, SITE_NAME } from '../data/siteName';
import { ExternalLink } from './ui/ExternalLink';

/** Where to take a question that the site and an AI app can't answer. */
export function CustomAnalysisNote({ className = '' }: { className?: string }) {
  return (
    <div className={className}>
      <p>
        Have a specific data question, or need a custom analysis? {CONSULTING_NAME}, run by the maker of{' '}
        {SITE_NAME}, can help for a fee.
      </p>
      <ExternalLink href={CONSULTING_CONTACT_URL}>Contact {CONSULTING_NAME}</ExternalLink>
    </div>
  );
}
