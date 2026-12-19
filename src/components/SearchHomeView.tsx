import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Code2,
  Copy,
  Database,
  ExternalLink,
  Plug,
  RotateCcw,
} from 'lucide-react';
import { PILLAR_META, PILLAR_ORDER } from '../data/archetypeRegistry';
import { getStableDashboardTitle } from '../data/dashboardDirectory';
import {
  CivicDestination,
  EntityArchetypeId,
  FeedStream,
  InsightDashboard,
  InsightPillar,
  LiveActivityFeedPayload,
  LiveActivityItem,
  LiveDdkIndex,
  LiveStarterChip,
  TopicLens,
} from '../types/civic';
import { buildProposeDashboardGithubUrl } from '../utils/aiPromptBuilder';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  getArchetypeVisual,
  getPillarVisual,
  getTopicVisual,
} from '../utils/dataTypeVisuals';
import { DDK_CATALOG_WEB_URL, DDK_POINTER_URL } from '../utils/ddkBridge';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../utils/destinationModel';
import { formatRowCount } from '../utils/formatters';
import {
  formatActivityRowType,
  formatDashboardCard,
  formatReadableDate,
  SHORT_TOPIC_LABELS,
} from '../utils/homepageFormatting';
import { ActionDestination } from './ActionDestination';
import { BuildWithAiDialog } from './BuildWithAiDialog';
import { LiveErrorPanel } from './blocks/LiveErrorPanel';
import { SearchBar } from './SearchBar';

interface SearchHomeViewProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  liveDdkIndex: LiveDdkIndex | null;
  insights: InsightDashboard[];
  insightsLoading: boolean;
  insightsError: string | null;
  failedInsightCount?: number;
  onRetryInsights: () => void;
  activityFeed: LiveActivityFeedPayload | null;
  activityLoading: boolean;
  activityError: string | null;
  onRetryActivity: () => void;
  activePillar: 'all' | InsightPillar;
  onChangePillar: (pillar: 'all' | InsightPillar) => void;
  showAllInsights: boolean;
  onChangeShowAllInsights: (show: boolean) => void;
  activeStream: FeedStream;
  onChangeStream: (stream: FeedStream) => void;
  showAllFeed: boolean;
  onChangeShowAllFeed: (show: boolean) => void;
}

const HERO_ENGRAVING_URL =
  '/src/assets/images/spicygov_civic_engraving_1797349435370.jpg';
const AI_CONNECTION_URL = 'https://spicygov.ai/mcp';

const STREAM_FILTERS: { key: FeedStream; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'legislation', label: 'Legislation' },
  { key: 'rulemaking', label: 'Executive & Rules' },
  { key: 'courts', label: 'Courts' },
  { key: 'money', label: 'Money' },
  { key: 'oversight', label: 'Oversight' },
];

const STREAM_FALLBACK_DASHBOARD_ID: Partial<Record<FeedStream, string>> = {
  legislation: 'insight-bill-diffs',
  rulemaking: 'insight-rulemaking',
  courts: 'insight-judiciary-precedent',
  money: 'insight-money-influence',
  oversight: 'insight-gao-oversight',
};

const PROPOSE_DASHBOARD_URL = buildProposeDashboardGithubUrl();

const starterChips: LiveStarterChip[] = [
  { label: 'Medicare', query: 'Medicare', archetype: 'atlas-concept', entityKey: 'Medicare' },
  {
    label: 'FCC',
    query: 'Federal Communications Commission',
    archetype: 'federal-agency',
    entityKey: 'urn:ref:federal-register-agency:161',
  },
  {
    label: 'EPA',
    query: 'Environmental Protection Agency',
    archetype: 'federal-agency',
    entityKey: 'urn:ref:federal-register-agency:145',
  },
  {
    label: 'Clean Water Act',
    query: 'Clean Water Act',
    archetype: 'popular-act',
    entityKey: 'Clean Water Act',
  },
  {
    label: 'Eli Lilly',
    query: 'Eli Lilly & Co',
    archetype: 'corporate-family',
    entityKey: 'org:24d2f6d5d536fbb2',
  },
  {
    label: 'EO 14108',
    query: 'Executive Order 14108',
    archetype: 'executive-order',
    entityKey: '14108',
  },
  {
    label: 'Senate Commerce',
    query: 'Senate Committee on Commerce, Science, and Transportation',
    archetype: 'congressional-committee',
    entityKey: 'org:4c41c16f45592986',
  },
];

export function SearchHomeView({
  query,
  onQueryChange,
  onSubmitSearch,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  liveDdkIndex,
  insights,
  insightsLoading,
  insightsError,
  failedInsightCount = 0,
  onRetryInsights,
  activityFeed,
  activityLoading,
  activityError,
  onRetryActivity,
  activePillar,
  onChangePillar,
  showAllInsights,
  onChangeShowAllInsights,
  activeStream,
  onChangeStream,
  showAllFeed,
  onChangeShowAllFeed,
}: SearchHomeViewProps) {
  const [imgError, setImgError] = useState(false);
  const [copiedAiUrl, setCopiedAiUrl] = useState(false);
  const [copyAiFallback, setCopyAiFallback] = useState(false);
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const aiTriggerRef = useRef<HTMLButtonElement | null>(null);

  const insightsById = useMemo(
    () => new Map(insights.map((ins) => [ins.id, ins])),
    [insights]
  );

  const pillarCounts = useMemo(() => {
    const counts: Record<string, number> = { all: insights.length };
    for (const p of PILLAR_ORDER) counts[p] = 0;
    for (const ins of insights) {
      if (ins.pillar) counts[ins.pillar] = (counts[ins.pillar] ?? 0) + 1;
    }
    return counts;
  }, [insights]);

  const filteredInsights = useMemo(() => {
    if (activePillar === 'all') return insights;
    return insights.filter((ins) => ins.pillar === activePillar);
  }, [insights, activePillar]);

  const visibleInsights =
    activePillar === 'all' && !showAllInsights
      ? filteredInsights.slice(0, 6)
      : filteredInsights;

  const activityItems = activityFeed?.items ?? [];

  const filteredFeed = useMemo(() => {
    if (activeStream === 'all') return activityItems;
    return activityItems.filter((item) => item.stream === activeStream);
  }, [activityItems, activeStream]);

  const visibleFeed = showAllFeed ? filteredFeed : filteredFeed.slice(0, 8);

  /**
   * Builds the primary destination for an activity row title using the shared
   * CivicDestination union:
   * - Executive Orders open the complete in-app record view
   * - Substantiated direct document URLs open the official source record
   * - Verified entity/committee records open their profile
   * - Otherwise opens the related named dashboard, or stays plain text (with a separate explicit Search button)
   */
  function getPrimaryActivityDestination(
    item: LiveActivityItem
  ): CivicDestination {
    if (item.targetArchetype === 'executive-order' && item.targetKey) {
      return {
        kind: 'archetype',
        archetype: 'executive-order',
        key: item.targetKey,
      };
    }
    if (item.externalUrl) {
      return {
        kind: 'external',
        url: item.externalUrl,
        publisher: item.externalLabel ?? 'Official source',
        label: `${item.title} (${item.externalLabel ?? 'Official source'})`,
      };
    }
    if (item.targetArchetype && item.targetKey) {
      return {
        kind: 'archetype',
        archetype: item.targetArchetype,
        key: item.targetKey,
      };
    }
    return { kind: 'none' };
  }

  async function handleCopyAiUrl() {
    const ok = await copyTextToClipboard(AI_CONNECTION_URL);
    if (ok) {
      setCopyAiFallback(false);
      setCopiedAiUrl(true);
      setTimeout(() => setCopiedAiUrl(false), 1800);
    } else {
      setCopiedAiUrl(false);
      setCopyAiFallback(true);
    }
  }

  const dashboardCountLabel = useMemo(() => {
    if (insightsLoading && insights.length === 0) return 'Loading...';
    if (insights.length === 0) return '';
    if (activePillar !== 'all') {
      return `${filteredInsights.length} ${
        filteredInsights.length === 1 ? 'dashboard' : 'dashboards'
      }`;
    }
    return visibleInsights.length < insights.length
      ? `${visibleInsights.length} of ${insights.length} dashboards`
      : `${insights.length} dashboards`;
  }, [
    insightsLoading,
    insights.length,
    activePillar,
    filteredInsights.length,
    visibleInsights.length,
  ]);

  return (
    <main className="mx-auto max-w-[1160px] px-4 sm:px-6 pb-16">
      {/* 1. Balanced Editorial Search Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,690px)_minmax(260px,1fr)] gap-6 lg:gap-10 items-center pt-6 sm:pt-9 pb-8 sm:pb-10">
        <div className="min-w-0">
          <h1 className="font-editorial font-normal text-[38px] sm:text-[52px] tracking-tight text-[#1a211d] leading-[1.06] text-balance">
            Search across
            <em className="italic text-[#245c3a] block">government.</em>
          </h1>

          <p className="mt-4 max-w-[690px] text-[15px] sm:text-base leading-relaxed text-[#4f6055]">
            Search federal agencies, lawmakers, judges, bills, rules, court cases, lobbying, and public spending.
          </p>

          <div className="mt-6 max-w-[690px]">
            <SearchBar
              value={query}
              onChange={onQueryChange}
              onSubmit={onSubmitSearch}
              onSelectInsight={onOpenInsight}
              onSelectTopic={onOpenTopic}
              onSelectArchetype={onOpenArchetype}
              insights={insights}
              variant="hero"
            />
          </div>

          <div
            role="group"
            aria-label="Explore examples"
            className="mt-3.5 flex flex-wrap items-center gap-2 text-xs text-[#4f6055]"
          >
            <span className="sr-only">
              Explore examples
            </span>
            {starterChips.map((chip) => {
              const chipVisual = chip.archetype
                ? getArchetypeVisual(chip.archetype)
                : getTopicVisual();
              const ChipIcon = chipVisual.Icon;
              if (chip.archetype && chip.entityKey) {
                const href = buildDestinationHref({
                  kind: 'archetype',
                  archetype: chip.archetype,
                  key: chip.entityKey,
                });
                return (
                  <a
                    key={`${chip.label}-${chip.entityKey}`}
                    href={href}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onOpenArchetype(chip.archetype!, chip.entityKey!);
                    }}
                    className="inline-flex max-w-full items-center gap-1 rounded-md border border-[#d6e0d4] bg-white px-2 py-1.5 text-xs font-medium text-[#1a211d] underline decoration-[#245c3a]/35 underline-offset-2 transition-colors hover:border-[#245c3a] hover:bg-[#f3f7f2] hover:text-[#245c3a] hover:decoration-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] whitespace-nowrap"
                  >
                    <ChipIcon
                      className="h-3 w-3 shrink-0"
                      style={{ color: chipVisual.textHex }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{chip.label}</span>
                  </a>
                );
              }
              return (
                <ActionDestination
                  key={`${chip.label}-${chip.query}`}
                  destination={{ kind: 'search', query: chip.query }}
                  text={chip.label}
                />
              );
            })}
          </div>
        </div>

        <div className="hidden lg:flex items-center justify-end">
          {!imgError ? (
            <img
              src={HERO_ENGRAVING_URL}
              alt="Pen-and-ink architectural engraving of the U.S. Capitol dome surrounded by oak trees and a golden sun"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full max-w-[390px] h-auto object-contain mix-blend-multiply brightness-[1.05] contrast-[1.08] [mask-image:radial-gradient(ellipse_78%_78%_at_50%_50%,black_62%,transparent_100%)] select-none"
            />
          ) : (
            <div className="flex h-60 w-full max-w-[380px] items-center justify-center rounded-xl border border-[#dfe5dc] bg-[#f3f6f1] p-6 text-center">
              <div>
                <div className="font-editorial text-2xl text-[#245c3a]">✳</div>
                <p className="mt-2 font-editorial text-lg text-[#1a211d]">
                  The public record belongs to you.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. Explore Dashboards */}
      <section
        id="explore-dashboards"
        aria-labelledby="dashboards-heading"
        className="scroll-mt-24 border-t border-[#dfe5dc] pt-8 sm:pt-10"
      >
        <div className="mb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-xl">
            <h2
              id="dashboards-heading"
              className="font-editorial font-normal text-2xl sm:text-3xl text-[#1a211d]"
            >
              Explore dashboards
            </h2>
            <p className="mt-1 text-sm text-[#4f6055]">
              {activePillar === 'all'
                ? 'Live searchable federal dashboards across spending, influence, ethics, legislation, rulemaking, healthcare, and courts.'
                : PILLAR_META[activePillar].description}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              ref={aiTriggerRef}
              type="button"
              onClick={() => setAiDialogOpen(true)}
              className="inline-flex w-full sm:w-auto min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-md bg-[#245c3a] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1b472c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2 whitespace-nowrap cursor-pointer"
            >
              <Code2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Build with your AI</span>
            </button>
            <a
              href={PROPOSE_DASHBOARD_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="Opens a public GitHub issue draft in mikewolfd/spicygov"
              aria-label="Propose a dashboard (opens a public GitHub issue draft)"
              className="inline-flex w-full sm:w-auto min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-md border border-input-border bg-white px-3.5 py-2 text-xs font-semibold text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2 whitespace-nowrap"
            >
              <span>Propose a dashboard</span>
              <span className="font-normal text-[#596a5f]">(GitHub)</span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Topic filters: native select on phones, compact tab bar on sm+ */}
        {insights.length > 0 && (
          <div className="mb-5">
            {/* Mobile labeled native select */}
            <div className="flex sm:hidden items-center gap-2">
              <label
                htmlFor="dashboard-topic-select"
                className="text-xs font-semibold text-[#3a4a40] shrink-0"
              >
                Topic
              </label>
              <select
                id="dashboard-topic-select"
                value={activePillar}
                onChange={(e) => {
                  const next = e.target.value as 'all' | InsightPillar;
                  onChangePillar(next);
                  if (next === 'all') onChangeShowAllInsights(false);
                }}
                className="min-h-[44px] flex-1 min-w-0 rounded-md border border-input-border bg-white px-3 py-2 text-sm font-medium text-[#1a211d] focus:border-[#245c3a] focus:outline-none focus:ring-2 focus:ring-[#245c3a]/20"
              >
                <option value="all">All topics ({pillarCounts.all})</option>
                {PILLAR_ORDER.map((pillarKey) => (
                  <option key={pillarKey} value={pillarKey}>
                    {SHORT_TOPIC_LABELS[pillarKey]} (
                    {pillarCounts[pillarKey] ?? 0})
                  </option>
                ))}
              </select>
              {activePillar !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    onChangePillar('all');
                    onChangeShowAllInsights(false);
                  }}
                  className="shrink-0 min-h-[44px] rounded-md border border-[#dfe5dc] bg-white px-3 py-2 text-xs font-semibold text-[#245c3a] hover:border-[#245c3a] cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            {/* Desktop / tablet compact topic controls */}
            <div className="hidden sm:flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-3">
              <div className="flex flex-wrap items-center gap-1 lg:gap-1.5">
                <div
                  role="group"
                  aria-label="Filter dashboards by topic"
                  className="flex flex-wrap items-center gap-1 lg:gap-1.5"
                >
                  <button
                    type="button"
                    aria-pressed={activePillar === 'all'}
                    onClick={() => {
                      onChangePillar('all');
                      onChangeShowAllInsights(false);
                    }}
                    className={`inline-flex items-center gap-1 lg:gap-1.5 rounded-md border px-2.5 lg:px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 cursor-pointer ${
                      activePillar === 'all'
                        ? 'border-[#245c3a] bg-[#245c3a] text-white'
                        : 'border-[#dfe5dc] bg-white text-[#3a4a40] hover:border-[#245c3a]/60 hover:text-[#1a211d]'
                    }`}
                  >
                    <span>All</span>
                  </button>
                  {PILLAR_ORDER.map((pillarKey) => {
                    const active = activePillar === pillarKey;
                    const visual = getPillarVisual(pillarKey);
                    const PillarIcon = visual.Icon;
                    return (
                      <button
                        key={pillarKey}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangePillar(pillarKey)}
                        className={`inline-flex items-center gap-1 lg:gap-1.5 rounded-md border px-2 lg:px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 cursor-pointer ${
                          active
                            ? 'border-[#245c3a] bg-[#245c3a] text-white'
                            : 'border-[#dfe5dc] bg-white text-[#3a4a40] hover:border-[#245c3a]/60 hover:text-[#1a211d]'
                        }`}
                      >
                        <PillarIcon
                          className="h-3.5 w-3.5 shrink-0"
                          style={active ? undefined : { color: visual.textHex }}
                          aria-hidden="true"
                        />
                        <span>{SHORT_TOPIC_LABELS[pillarKey]}</span>
                      </button>
                    );
                  })}
                </div>
                {activePillar !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangePillar('all');
                      onChangeShowAllInsights(false);
                    }}
                    className="ml-1 text-xs font-semibold text-[#245c3a] hover:underline rounded-sm px-1.5 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
              {dashboardCountLabel && (
                <span className="min-w-0 font-mono text-xs text-muted tabular-nums">
                  {dashboardCountLabel}
                </span>
              )}
            </div>
          </div>
        )}

        {failedInsightCount > 0 && insights.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e6cbc6] bg-[#fff9f8] px-4 py-2.5 text-xs text-[#6e2c18]">
            <span>
              {failedInsightCount}{' '}
              {failedInsightCount === 1 ? 'dashboard' : 'dashboards'} could not
              be loaded right now.
            </span>
            <button
              type="button"
              onClick={onRetryInsights}
              className="inline-flex items-center gap-1 font-semibold text-[#245c3a] hover:underline cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {insightsLoading && insights.length === 0 ? (
          <div
            aria-label="Loading dashboards"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5"
          >
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={`insight-skeleton-${idx}`}
                className="flex min-h-[196px] flex-col justify-between rounded-xl border border-[#dfe5dc] bg-white p-5 animate-pulse"
              >
                <div>
                  <div className="h-3.5 w-20 rounded bg-[#e8ede6]" />
                  <div className="mt-3 h-6 w-5/6 rounded bg-[#e8ede6]" />
                  <div className="mt-2.5 h-3.5 w-full rounded bg-[#f1f4ef]" />
                  <div className="mt-1.5 h-3.5 w-4/5 rounded bg-[#f1f4ef]" />
                </div>
                <div className="mt-4 pt-3 border-t border-[#edf1eb] h-3.5 w-2/3 rounded bg-[#eef2ec]" />
              </div>
            ))}
          </div>
        ) : insightsError && insights.length === 0 ? (
          <LiveErrorPanel
            title="Dashboards are temporarily unavailable"
            detail={insightsError}
            onRetry={onRetryInsights}
            retryLabel="Retry dashboards"
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {visibleInsights.map((insight) => {
              const visual = getPillarVisual(insight.pillar);
              const PillarIcon = visual.Icon;
              const card = formatDashboardCard(insight);
              const href = buildDestinationHref({
                kind: 'dashboard',
                insightId: insight.id,
              });
              return (
                <a
                  key={insight.id}
                  href={href}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onOpenInsight(insight);
                  }}
                  aria-label={`Open ${card.topicLabel} dashboard: ${card.heading}`}
                  className="group flex flex-col justify-between rounded-xl border border-[#dfe5dc] bg-white p-5 text-left transition-colors hover:border-[#245c3a]/60 hover:bg-[#fcfcf9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#3a4a40]">
                        <PillarIcon
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: visual.textHex }}
                          aria-hidden="true"
                        />
                        <span>{card.topicLabel}</span>
                      </span>
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-[#7d8d82] transition-transform group-hover:translate-x-0.5 group-hover:text-[#245c3a]"
                        aria-hidden="true"
                      />
                    </div>

                    <h3 className="mt-2.5 font-editorial font-normal text-[19px] sm:text-[20px] leading-snug text-[#1a211d] group-hover:text-[#245c3a] group-hover:underline decoration-[#245c3a]/40 underline-offset-2">
                      {card.heading}
                    </h3>

                    <p className="mt-2 text-xs leading-relaxed text-[#4f6055]">
                      {card.detail}
                    </p>
                  </div>

                  {card.sourceAndPeriod && (
                    <div className="mt-4 pt-3 border-t border-[#edf1eb] text-xs leading-snug text-[#596a5f]">
                      {card.sourceAndPeriod}
                    </div>
                  )}
                </a>
              );
            })}
          </div>
        )}

        {activePillar === 'all' && filteredInsights.length > 6 && (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onChangeShowAllInsights(!showAllInsights)}
              className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-4 py-2 text-xs font-semibold text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
            >
              <span>
                {showAllInsights
                  ? 'Show 6 featured dashboards'
                  : `Show all ${filteredInsights.length} dashboards`}
              </span>
            </button>
          </div>
        )}
      </section>

      {/* 3. Recent Activity */}
      <section
        id="recent-activity"
        aria-labelledby="activity-feed-heading"
        className="scroll-mt-24 mt-12 sm:mt-14 border-t border-[#dfe5dc] pt-8 sm:pt-10"
      >
        <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="max-w-2xl">
            <h2
              id="activity-feed-heading"
              className="font-editorial font-normal text-2xl sm:text-3xl text-[#1a211d]"
            >
              Recent activity
            </h2>
            <p className="mt-1 text-sm text-[#4f6055]">
              {activityFeed?.sampledScopeNote
                ? activityFeed.sampledScopeNote
                : 'Latest dated orders, policy statements, rules, court filings, disclosures, and oversight reports from sampled federal sources.'}
            </p>
          </div>
          <span className="min-w-0 font-mono text-xs text-muted tabular-nums">
            {activityLoading && !activityFeed
              ? 'Loading...'
              : activityFeed
                ? activityFeed.windowStart && activityFeed.windowEnd
                  ? `${formatReadableDate(activityFeed.windowStart)} – ${formatReadableDate(activityFeed.windowEnd)} · ${visibleFeed.length} shown`
                  : `${visibleFeed.length} recent ${
                      visibleFeed.length === 1 ? 'item' : 'items'
                    } shown`
                : ''}
          </span>
        </div>

        {/* Category filters: native select on phones, compact bar on sm+ */}
        {activityFeed && activityItems.length > 0 && (
          <div className="mb-4">
            <div className="flex sm:hidden items-center gap-2">
              <label
                htmlFor="activity-category-select"
                className="text-xs font-semibold text-[#3a4a40] shrink-0"
              >
                Category
              </label>
              <select
                id="activity-category-select"
                value={activeStream}
                onChange={(e) => {
                  onChangeStream(e.target.value as FeedStream);
                  onChangeShowAllFeed(false);
                }}
                className="min-h-[42px] flex-1 min-w-0 rounded-md border border-input-border bg-white px-3 py-2 text-sm font-medium text-[#1a211d] focus:border-[#245c3a] focus:outline-none focus:ring-2 focus:ring-[#245c3a]/20"
              >
                {STREAM_FILTERS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
              {activeStream !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeStream('all');
                    onChangeShowAllFeed(false);
                  }}
                  className="shrink-0 rounded-md border border-[#dfe5dc] bg-white px-2.5 py-2 text-xs font-semibold text-[#245c3a] hover:border-[#245c3a] cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="hidden sm:flex flex-wrap items-center gap-1.5">
              <div
                role="group"
                aria-label="Filter recent activity by category"
                className="flex flex-wrap items-center gap-1.5"
              >
                {STREAM_FILTERS.map((f) => {
                  const active = activeStream === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        onChangeStream(f.key);
                        onChangeShowAllFeed(false);
                      }}
                      className={`inline-flex items-center rounded-md border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 cursor-pointer ${
                        active
                          ? 'border-[#245c3a] bg-[#245c3a] text-white'
                          : 'border-[#dfe5dc] bg-white text-[#3a4a40] hover:border-[#245c3a]/60 hover:text-[#1a211d]'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
              {activeStream !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeStream('all');
                    onChangeShowAllFeed(false);
                  }}
                  className="ml-1 text-xs font-semibold text-[#245c3a] hover:underline rounded-sm px-1.5 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        )}

        {activityLoading && !activityFeed ? (
          <div
            aria-label="Loading recent activity"
            className="divide-y divide-[#e4eae1] border-t border-b border-[#dfe5dc]"
          >
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={`feed-skeleton-${idx}`}
                className="py-4 flex flex-col sm:flex-row gap-3 sm:gap-6 animate-pulse"
              >
                <div className="sm:w-36 shrink-0 space-y-1.5">
                  <div className="h-3.5 w-24 rounded bg-[#e8ede6]" />
                  <div className="h-3 w-20 rounded bg-[#f1f4ef]" />
                </div>
                <div className="flex-1 space-y-2">
                  <div className="h-5 w-3/4 rounded bg-[#e8ede6]" />
                  <div className="h-3.5 w-1/2 rounded bg-[#f1f4ef]" />
                </div>
              </div>
            ))}
          </div>
        ) : activityError && !activityFeed ? (
          <LiveErrorPanel
            title="Recent activity is temporarily unavailable"
            detail={activityError}
            onRetry={onRetryActivity}
            retryLabel="Retry activity"
          />
        ) : visibleFeed.length === 0 ? (
          (() => {
            const fallbackId = STREAM_FALLBACK_DASHBOARD_ID[activeStream];
            const fallbackInsight = fallbackId
              ? insightsById.get(fallbackId)
              : undefined;
            const fallbackTitle = fallbackId
              ? getStableDashboardTitle(fallbackId, fallbackInsight?.title ?? '')
              : undefined;
            return (
              <div className="border-t border-b border-[#dfe5dc] py-8 text-sm text-[#4f6055] flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <p>
                    No sampled records in this category fall within the recent
                    activity window
                    {activityFeed?.windowStart && activityFeed?.windowEnd
                      ? ` (${formatReadableDate(activityFeed.windowStart)} – ${formatReadableDate(activityFeed.windowEnd)})`
                      : ''}
                    .
                  </p>
                  {fallbackId && fallbackTitle && (
                    <p className="text-xs text-[#596a5f]">
                      Explore related records in{' '}
                      <ActionDestination
                        destination={{
                          kind: 'dashboard',
                          insightId: fallbackId,
                        }}
                        text={fallbackTitle}
                        accent
                        className="font-semibold"
                      />
                      .
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onChangeStream('all')}
                  className="text-xs font-semibold text-[#245c3a] underline decoration-[#245c3a]/40 underline-offset-2 hover:decoration-[#245c3a] cursor-pointer"
                >
                  Reset filter
                </button>
              </div>
            );
          })()
        ) : (
          <ol className="divide-y divide-[#e4eae1] border-t border-b border-[#dfe5dc]">
            {visibleFeed.map((item, idx) => {
              const rowType = formatActivityRowType(item.ddkTable, item.stream);
              const readableDate = formatReadableDate(item.date);
              const primaryDest = getPrimaryActivityDestination(item);
              const targetInsight =
                item.targetInsightId ? insightsById.get(item.targetInsightId) : undefined;
              const targetInsightTitle = item.targetInsightId
                ? getStableDashboardTitle(
                    item.targetInsightId,
                    targetInsight?.title ?? ''
                  )
                : undefined;
              const showRelatedEntity =
                primaryDest.kind !== 'archetype' &&
                Boolean(item.targetArchetype && item.targetKey) &&
                item.entityName.toLowerCase() !== item.title.toLowerCase();
              const showRelatedDashboard =
                primaryDest.kind !== 'dashboard' &&
                Boolean(item.targetInsightId && targetInsight && targetInsightTitle);
              const showExplicitSearch =
                primaryDest.kind === 'none' && !showRelatedDashboard && Boolean(item.entityName);

              return (
                <li
                  key={`${item.id}-${idx}`}
                  className="py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-baseline gap-1.5 sm:gap-6"
                >
                  {/* Date & Record Type */}
                  <div className="sm:w-40 shrink-0 flex sm:flex-col items-baseline gap-x-2 gap-y-0.5 text-xs">
                    <time
                      dateTime={item.date || undefined}
                      className="font-mono font-medium text-[#1a211d] tabular-nums whitespace-nowrap"
                    >
                      {readableDate}
                    </time>
                    <span
                      aria-hidden="true"
                      className="text-[#9aa89e] sm:hidden"
                    >
                      ·
                    </span>
                    <span className="text-[#4f6055] font-medium whitespace-nowrap">
                      {rowType}
                    </span>
                  </div>

                  {/* Title, Factual Metadata, Named Dashboard, and Original Source */}
                  <div className="flex-1 min-w-0">
                    <h3 className="font-editorial font-normal text-[17px] sm:text-[18px] leading-snug text-[#1a211d]">
                      <ActionDestination
                        destination={primaryDest}
                        text={item.title}
                        className="text-left"
                      />
                    </h3>

                    {(item.plainDetail ||
                      showRelatedEntity ||
                      showRelatedDashboard ||
                      showExplicitSearch ||
                      item.externalUrl ||
                      item.sourceBrowse) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#4f6055]">
                        {item.plainDetail && (
                          <span className="leading-snug">{item.plainDetail}</span>
                        )}

                        {showRelatedEntity && (
                          <ActionDestination
                            destination={{
                              kind: 'archetype',
                              archetype: item.targetArchetype!,
                              key: item.targetKey!,
                            }}
                            text={item.entityName}
                            accent
                            className="font-medium"
                          />
                        )}

                        {showRelatedDashboard &&
                          item.targetInsightId &&
                          targetInsightTitle && (
                            <ActionDestination
                              destination={{
                                kind: 'dashboard',
                                insightId: item.targetInsightId,
                              }}
                              text={targetInsightTitle}
                              accent
                              className="font-medium"
                            />
                          )}

                        {item.externalUrl && primaryDest.kind !== 'external' && (
                          <ActionDestination
                            destination={{
                              kind: 'external',
                              url: item.externalUrl,
                              publisher: item.externalLabel ?? 'Original source',
                              label: item.externalLabel ?? 'Original source',
                            }}
                            text={item.externalLabel ?? 'Original source'}
                            accent
                            className="font-medium whitespace-nowrap"
                          />
                        )}

                        {item.externalUrl &&
                          primaryDest.kind === 'external' &&
                          item.externalLabel && (
                            <span className="text-[#596a5f]">
                              {item.externalLabel}
                            </span>
                          )}

                        {item.sourceBrowse && (
                          <ActionDestination
                            destination={{
                              kind: 'external',
                              url: item.sourceBrowse.url,
                              publisher: item.sourceBrowse.publisher,
                              label: item.sourceBrowse.label,
                              isGenericBrowse: true,
                            }}
                            text={item.sourceBrowse.label}
                          />
                        )}

                        {showExplicitSearch && (
                          <ActionDestination
                            destination={{
                              kind: 'search',
                              query: item.entityName,
                            }}
                            text={item.entityName}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {filteredFeed.length > 8 && (
          <div className="mt-4 flex justify-start">
            <button
              type="button"
              onClick={() => onChangeShowAllFeed(!showAllFeed)}
              className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-4 py-2 text-xs font-semibold text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
            >
              <span>
                {showAllFeed ? 'Show fewer items' : 'Show more recent items'}
              </span>
            </button>
          </div>
        )}
      </section>

      {/* 4. Practical Catalog & AI Access Strip */}
      <section
        aria-label="Direct data catalog and AI access"
        className="mt-12 sm:mt-14 border-t border-[#dfe5dc] pt-8 sm:pt-10"
      >
        <div className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 divide-y lg:divide-y-0 lg:divide-x divide-[#edf1eb]">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#e9f1ea] text-[#245c3a]">
                  <Database className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-editorial font-normal text-xl text-[#1a211d]">
                    Query the data catalog
                  </h2>
                  {liveDdkIndex && (
                    <p className="font-mono text-xs text-[#596a5f] tabular-nums">
                      SpicyGov: {liveDdkIndex.tableCount} public tables ·{' '}
                      {formatRowCount(liveDdkIndex.totalRows)} rows
                    </p>
                  )}
                </div>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#4f6055]">
                Query Parquet tables directly in DuckDB, Polars, or curl with no
                account or API key.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <a
                  href={DDK_CATALOG_WEB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#245c3a] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1b472c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2"
                >
                  <span>Open data catalog</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                {liveDdkIndex?.catalogDdkUrl ? (
                  <a
                    href={liveDdkIndex.catalogDdkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`SpicyGov catalog.ddk.json (release ${liveDdkIndex.releaseShortId})`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 font-mono text-xs font-medium text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
                  >
                    <span>Catalog JSON</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : (
                  <a
                    href={DDK_POINTER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 font-mono text-xs font-medium text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
                  >
                    <span>Release pointer</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>

            <div className="pt-6 lg:pt-0 lg:pl-8 min-w-0">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#e9f1ea] text-[#245c3a]">
                  <Plug className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-editorial font-normal text-xl text-[#1a211d]">
                    Connect to AI (MCP)
                  </h2>
                  <p className="font-mono text-xs text-muted break-all">
                    {AI_CONNECTION_URL}
                  </p>
                </div>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#4f6055]">
                Connect Claude, ChatGPT, or a local coding agent to inspect
                tables and ask cross-government questions directly — e.g.,{' '}
                <span className="italic text-[#1a211d]">
                  “Which top Medicare drug makers lobbied Congress while FDA rules were under review?”
                </span>
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyAiUrl}
                  className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3.5 py-2 text-xs font-semibold text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
                >
                  {copiedAiUrl ? (
                    <>
                      <Check
                        className="h-3.5 w-3.5 text-[#245c3a]"
                        aria-hidden="true"
                      />
                      <span>URL copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy MCP URL</span>
                    </>
                  )}
                </button>
                <a
                  href="https://spicygov.ai/mcp/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-semibold text-[#245c3a] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
                >
                  <span>Setup guide</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                {copyAiFallback && (
                  <span role="status" className="text-xs text-[#4f6055]">
                    Clipboard unavailable — select and copy the URL above.
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <BuildWithAiDialog
        open={aiDialogOpen}
        onClose={() => setAiDialogOpen(false)}
        liveDdkIndex={liveDdkIndex}
        triggerRef={aiTriggerRef}
      />
    </main>
  );
}
