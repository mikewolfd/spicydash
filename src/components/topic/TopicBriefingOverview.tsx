import { ArrowRight, Building2 } from 'lucide-react';
import type { EntityArchetypeId } from '../../types/navigation';
import type { TopicBriefingPayload } from '../../types/entities';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../../utils/destinationModel';
import { Card } from '../ui/Card';
import { GlossaryText } from '../ui/TermDef';

export interface TopicBriefingOverviewProps {
  topicName: string;
  briefing: TopicBriefingPayload;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  onOpenFilteredDashboard: (
    insightId: string,
    explorer?: { query?: string; filter?: string; tab?: string }
  ) => void;
}

export function TopicBriefingOverview({
  topicName,
  briefing,
  onOpenArchetype,
  onOpenFilteredDashboard,
}: TopicBriefingOverviewProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <Card
        as="section"
        id="topic-agencies"
        className="lg:col-span-5 scroll-mt-24"
      >
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-link shrink-0" aria-hidden="true" />
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            Key federal agencies
          </h2>
        </div>
        <p className="mt-1 text-xs text-ink-secondary">
          <GlossaryText text={`Federal agencies overseeing ${topicName.toLowerCase()}, with sampled OIRA rulemaking and GAO oversight counts.`} />
        </p>
        <ul className="mt-4 divide-y divide-line-subtle">
          {briefing.agencies.map((ag) => {
            const href = buildDestinationHref({
              kind: 'archetype',
              archetype: 'federal-agency',
              key: ag.key,
            });
            return (
              <li key={ag.key} className="py-2 first:pt-0 last:pb-0">
                <a
                  href={href}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onOpenArchetype('federal-agency', ag.key, ag.name);
                  }}
                  className="group flex min-h-11 items-center justify-between gap-3 text-left"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink group-hover:text-link group-hover:underline leading-snug">
                      {ag.name}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-muted">
                      {ag.shortName ? (
                        <>
                          <span className="font-mono">{ag.shortName}</span> ·{' '}
                        </>
                      ) : null}
                      <span className="font-mono tabular-nums">{ag.ruleCount}</span>{' '}
                      rules ·{' '}
                      <span className="font-mono tabular-nums">{ag.gaoCount}</span>{' '}
                      GAO recommendations
                    </div>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-ink-muted group-hover:text-link"
                    aria-hidden="true"
                  />
                </a>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card as="section" className="lg:col-span-7">
        <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
          Explore topic-filtered dashboards
        </h2>
        <p className="mt-1 text-xs text-ink-secondary">
          Open full interactive dashboards pre-filtered to {topicName.toLowerCase()} agencies, rules, and disclosures.
        </p>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {briefing.dashboardLinks.map((dl) => {
            const href = buildDestinationHref({
              kind: 'dashboard',
              insightId: dl.insightId,
              explorer: dl.explorer,
            });
            return (
              <a
                key={dl.insightId}
                href={href}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onOpenFilteredDashboard(dl.insightId, dl.explorer);
                }}
                className="group flex flex-col justify-between rounded-md bg-subtle p-4 transition-colors hover:bg-tint"
              >
                <div>
                  <div className="text-xs font-semibold text-ink-secondary">
                    {dl.kicker}
                  </div>
                  <div className="mt-1 font-editorial text-lg leading-snug text-ink group-hover:text-link group-hover:underline">
                    {dl.title}
                  </div>
                  <div className="mt-1 text-xs text-ink-secondary">
                    {dl.summary}
                  </div>
                </div>
                <div className="mt-3 pt-2 border-t border-line-subtle flex items-center justify-between gap-2 text-xs font-medium text-link">
                  <span className="leading-snug">{dl.filterHint}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </div>
              </a>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
