import { ArrowRight, Building2 } from 'lucide-react';
import type { EntityArchetypeId } from '../../types/navigation';
import type { TopicBriefingPayload } from '../../types/entities';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../../utils/destinationModel';

export interface TopicBriefingOverviewProps {
  topicName: string;
  briefing: TopicBriefingPayload;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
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
      <section
        id="topic-agencies"
        className="lg:col-span-5 scroll-mt-24 rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6"
      >
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-[#245c3a]" aria-hidden="true" />
          <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
            Key Federal Agencies
          </h2>
        </div>
        <p className="mt-1 text-xs text-[#4f6055]">
          Federal agencies overseeing {topicName.toLowerCase()}, with sampled OIRA rulemaking and GAO oversight counts.
        </p>
        <ul className="mt-4 divide-y divide-[#edf1eb]">
          {briefing.agencies.map((ag) => {
            const href = buildDestinationHref({
              kind: 'archetype',
              archetype: 'federal-agency',
              key: ag.key,
            });
            return (
              <li key={ag.key} className="py-2.5 first:pt-0 last:pb-0">
                <a
                  href={href}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onOpenArchetype('federal-agency', ag.key);
                  }}
                  className="group flex items-center justify-between gap-3 text-left"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1a211d] group-hover:text-[#245c3a] group-hover:underline truncate">
                      {ag.name}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-muted tabular-nums">
                      {ag.shortName ? `${ag.shortName} · ` : ''}
                      {ag.ruleCount} rules · {ag.gaoCount} GAO recs
                    </div>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-muted group-hover:text-[#245c3a]"
                    aria-hidden="true"
                  />
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="lg:col-span-7 rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
        <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
          Explore Topic-Filtered Dashboards
        </h2>
        <p className="mt-1 text-xs text-[#4f6055]">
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
                className="group flex flex-col justify-between rounded-lg border border-[#dfe5dc] bg-[#fcfcf7] p-4 transition-colors hover:border-[#245c3a] hover:bg-white"
              >
                <div>
                  <div className="text-xs font-semibold text-[#245c3a]">
                    {dl.kicker}
                  </div>
                  <div className="mt-1 font-editorial text-lg leading-snug text-[#1a211d] group-hover:text-[#245c3a] group-hover:underline">
                    {dl.title}
                  </div>
                  <div className="mt-1 text-xs text-[#4f6055] line-clamp-2">
                    {dl.summary}
                  </div>
                </div>
                <div className="mt-3 pt-2 border-t border-[#e8eee6] flex items-center justify-between gap-2 text-xs font-medium text-[#245c3a]">
                  <span className="truncate">{dl.filterHint}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </div>
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
}
