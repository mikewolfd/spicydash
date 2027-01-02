import type { LiveArchetypeDossier } from '../../types/entities';
import {
  buildDossierAppearsIn,
  buildDossierPolicyTopics,
} from '../../utils/dossierAppearsIn';
import { endSentence } from '../../utils/readerText';
import { shortRecordLabel } from '../../utils/recordNextQuestions';
import { Card } from '../ui/Card';

/** Cross-links from a standalone record dossier back to dashboards and policy topics. */
export function ProfileAppearsInSection({ dossier }: { dossier: LiveArchetypeDossier }) {
  const appearsIn = buildDossierAppearsIn(dossier);
  const topics = buildDossierPolicyTopics(dossier);
  if (appearsIn.length === 0 && topics.length === 0) return null;
  return (
    <section
      data-testid="profile-appears-in"
      aria-labelledby="profile-appears-in-heading"
      className="mt-8"
    >
      <Card>
        <h2 id="profile-appears-in-heading" className="font-editorial text-xl font-semibold text-ink">
          Appears in
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Dashboards and policy topics linked to {endSentence(shortRecordLabel(dossier))}
        </p>
        {appearsIn.length > 0 && (
          <ul className="mt-3 grid grid-cols-1 gap-x-8 md:grid-cols-2">
            {appearsIn.map((item) => (
              <li key={item.slug} className="border-t border-line-subtle">
                <a
                  href={item.href}
                  className="group flex min-h-11 items-baseline justify-between gap-3 py-2.5 text-sm"
                >
                  <span className="min-w-0 font-medium text-link underline-offset-2 group-hover:underline">
                    {item.title}
                  </span>
                  <span className="shrink-0 text-xs text-ink-secondary tabular-nums">
                    {item.countLabel}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        {topics.length > 0 && (
          <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
            <span className="text-xs font-medium text-ink-secondary">Policy topics:</span>
            {topics.map((t) => (
              <a
                key={t.slug}
                href={t.href}
                className="inline-flex min-h-11 sm:min-h-8 items-center rounded-md bg-subtle px-2.5 text-xs font-medium text-link hover:bg-tint hover:underline"
              >
                {t.name}
              </a>
            ))}
          </div>
        )}
      </Card>
    </section>
  );
}
