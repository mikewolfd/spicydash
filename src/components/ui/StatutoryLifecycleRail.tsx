import { SISTER_SITES } from '../../data/sisterSites';
import { US_CODE_COLLECTION } from '../../config/siteLinks';

/** These are places to look for records, not a claim that a law went through all five stages. */
export function StatutoryLifecycleRail({ subject }: { subject: string }) {
  const term = encodeURIComponent(subject);
  const steps = [
    ['Statute / U.S. Code', US_CODE_COLLECTION],
    ['Bills & Hearings', SISTER_SITES.congress.url + '?q=' + term],
    ['Federal Rules & OIRA', '#/dashboard/federal-rulemaking?q=' + term],
    ['Public Comments', SISTER_SITES.regulations.url + '?q=' + term],
    ['Court Challenges', '#/dashboard/agency-court-challenges?q=' + term],
  ];
  return (
    <nav aria-label="Follow the law" className="my-4">
      <h2 className="mb-2 font-semibold text-ink">Follow the law</h2>
      <ol className="grid grid-cols-1 divide-y divide-line rounded-lg border border-line bg-card lg:grid-cols-5 lg:divide-x lg:divide-y-0">
        {steps.map(([label, href], index) => (
          <li key={label} className="min-w-0">
            <a href={href} className="flex h-full min-h-11 items-center gap-3 px-3 py-2 text-sm font-semibold text-link hover:bg-subtle hover:underline">
              <span className="font-mono text-xs text-ink-secondary">0{index + 1}</span>{label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
