import { CONSULTING_CONTACT_URL, CONSULTING_NAME, SITE_NAME } from '../data/siteName';
import { ExternalLink } from './ui/ExternalLink';

/** Operator disclosure and optional paid inquiry link — rendered only on About / More help. */
export function CustomAnalysisNote({ className = '' }: { className?: string }) {
  return (
    <div className={className}>
      <p>
        {SITE_NAME} is free and self-funded by {CONSULTING_NAME} LLC. Paid clients have zero role
        in dashboard selection, methodology, or corrections. For separate custom data engineering or
        research engagements:
      </p>
      <ExternalLink href={CONSULTING_CONTACT_URL}>Contact {CONSULTING_NAME}</ExternalLink>
    </div>
  );
}
