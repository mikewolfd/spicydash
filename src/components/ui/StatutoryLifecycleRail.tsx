import { SISTER_SITES } from '../../data/sisterSites';
import { sanitizeExternalUrl, withoutYear } from '../../utils/civicPrimitives.ts';
import { ExternalLink } from './ExternalLink';

/**
 * Places to look for a law or subject by name, not a claim that it went through every stage.
 * It suits only a name that rule and case titles use. "Armed Forces and National Security" is a
 * heading for bills, and finds nothing. `textUrl` is the law's own text; without a valid http(s) URL the step is left out.
 */
export function StatutoryLifecycleRail({ subject, textUrl }: { subject: string; textUrl?: string }) {
  // Rule and case titles usually leave the law's year out.
  const name = withoutYear(subject);
  const term = encodeURIComponent(name);
  const safeTextUrl = sanitizeExternalUrl(textUrl);
  const steps: [string, string][] = [
    ...(safeTextUrl ? [['Text of the law', safeTextUrl] as [string, string]] : []),
    ['Bills & hearings', SISTER_SITES.congress.url + '?q=' + term],
    ['White House rule reviews', '#/dashboard/federal-rulemaking?q=' + term],
    ['Public comments', SISTER_SITES.regulations.url + '?q=' + term],
    ['Court challenges', '#/dashboard/agency-court-challenges?q=' + term],
  ];
  const linkClassName = 'flex h-full min-h-11 items-center gap-3 px-3 py-2 text-sm font-semibold text-link hover:bg-subtle hover:underline';
  return (
    <nav aria-label="Follow the law" className="my-4">
      <h2 className="font-semibold text-ink">Follow the law</h2>
      <p className="mb-2 text-sm text-ink-secondary">Look for “{name}” by name at each stage. Some stages may have nothing under that name.</p>
      <ol className={`grid grid-cols-1 divide-y divide-line rounded-lg border border-line bg-card lg:divide-x lg:divide-y-0 ${safeTextUrl ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
        {steps.map(([label, href], index) => {
          const isExternal = !href.startsWith('#/');
          const content = (
            <>
              <span className="font-mono text-xs text-ink-secondary">0{index + 1}</span>
              <span className="min-w-0 flex-1">{label}</span>
            </>
          );
          return (
            <li key={label} className="min-w-0">
              {isExternal ? (
                <ExternalLink href={href} variant="plain" className={linkClassName}>
                  {content}
                </ExternalLink>
              ) : (
                <a href={href} className={linkClassName}>
                  {content}
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
