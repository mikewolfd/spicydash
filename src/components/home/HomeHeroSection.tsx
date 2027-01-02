import { useState } from 'react';
import { ABOUT_HOW_TO_USE_HREF, GLOBAL_SEARCH_PLACEHOLDER } from '../../config/siteLinks';
import { LAWMAKER_EXAMPLES } from '../../data/searchStartRecords';
import { SITE_DOMAIN_BOUNDARY, SITE_PROMISE } from '../../data/siteName';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { EntityArchetypeId } from '../../types/navigation';
import type {
  InsightDashboard,
  LiveStarterChip,
  TopicLens,
} from '../../types/entities';
import {
  getArchetypeVisual,
  getTopicVisual,
} from '../../utils/dataTypeVisuals';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../../utils/destinationModel';
import { ActionDestination } from '../ActionDestination';
import { ExportConnectButton } from '../ai/ExportConnectButton';
import { SearchBar } from '../SearchBar';

const HERO_ENGRAVING_URL = new URL(
  '../../assets/images/civic-engraving.webp',
  import.meta.url
).href;

// Keys are published identifiers or official names. The catalog generates its own
// organization ids and can change them in a new release.
const STARTER_CHIPS: LiveStarterChip[] = [
  { label: 'Medicare', query: 'Medicare', topicId: 'medicare' },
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
    entityKey: 'cik:0000059478',
  },
  ...LAWMAKER_EXAMPLES.map(({ archetype, key, label }) => ({
    label,
    query: label,
    archetype,
    entityKey: key,
  })),
  {
    label: 'Senate Commerce Committee',
    query: 'Senate Committee on Commerce, Science, and Transportation',
    archetype: 'congressional-committee',
    entityKey: 'SSCM00',
  },
];

// Plain links, not boxed chips: boxes under a search bar read as filters or chosen tags.
const EXAMPLE_LINK_CLASS =
  'inline-flex min-h-11 sm:min-h-8 max-w-full items-center gap-1.5 text-sm font-medium text-link underline-offset-2 hover:underline whitespace-nowrap';

interface HomeHeroSectionProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  insights: InsightDashboard[];
  topics?: TopicLens[];
}

export function HomeHeroSection({
  query,
  onQueryChange,
  onSubmitSearch,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  insights,
  topics = [],
}: HomeHeroSectionProps) {
  const [imgError, setImgError] = useState(false);
  // Browsers download images inside hidden elements, so the picture is only added on wide screens.
  const hasRoomForEngraving = useMediaQuery('(min-width: 64rem)');

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center pt-6 sm:pt-9 pb-8 sm:pb-10">
      <div className="lg:col-span-7 min-w-0">
        <h1 className="font-editorial font-normal text-3xl sm:text-hero text-ink text-balance">
          Answering one question shouldn’t take{' '}
          <em className="italic text-link whitespace-nowrap">50 websites.</em>
        </h1>

        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-secondary">
          {SITE_PROMISE}
        </p>
        <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-ink-muted">
          {SITE_DOMAIN_BOUNDARY}
        </p>
        <a
          href={ABOUT_HOW_TO_USE_HREF}
          className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-link underline-offset-2 hover:underline sm:min-h-8"
        >
          New here? 2-minute guide: search by ID, filter dashboards, or export CSV/Parquet (no AI required).
        </a>

        <div className="mt-4 max-w-2xl">
          <SearchBar
            value={query}
            onChange={onQueryChange}
            onSubmit={onSubmitSearch}
            onSelectInsight={onOpenInsight}
            onSelectTopic={onOpenTopic}
            onSelectArchetype={onOpenArchetype}
            insights={insights}
            topics={topics}
            variant="hero"
            placeholder={GLOBAL_SEARCH_PLACEHOLDER}
          />
        </div>

        <div
          role="group"
          aria-labelledby="home-search-examples"
          className="mt-3 flex flex-wrap items-center gap-x-4 text-sm text-ink-secondary"
        >
          <span id="home-search-examples">Try an example:</span>
          {STARTER_CHIPS.map((chip) => {
            const chipVisual = chip.archetype
              ? getArchetypeVisual(chip.archetype)
              : getTopicVisual();
            const ChipIcon = chipVisual.Icon;
            if (chip.topicId) {
              return (
                <a
                  key={chip.topicId}
                  href={buildDestinationHref({ kind: 'topic', topicId: chip.topicId })}
                  className={EXAMPLE_LINK_CLASS}
                >
                  <ChipIcon className="h-3.5 w-3.5 shrink-0 text-ink-secondary" aria-hidden="true" />
                  <span className="truncate">{chip.label}</span>
                </a>
              );
            }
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
                    onOpenArchetype(chip.archetype!, chip.entityKey!, chip.query || chip.label);
                  }}
                  className={EXAMPLE_LINK_CLASS}
                >
                  <ChipIcon
                    className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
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

        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-secondary">
          Search finds a name, topic, or law. Need a firewall-safe brief or raw Parquet tables?
        </p>
        <ExportConnectButton
          label="Export & Connect"
          className="mt-1 inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 text-sm font-semibold text-link underline-offset-2 hover:underline cursor-pointer"
        />
      </div>

      <div className="hidden lg:flex lg:col-span-5 items-center justify-end">
        {hasRoomForEngraving && !imgError && (
          <img
            src={HERO_ENGRAVING_URL}
            alt="Pen-and-ink architectural engraving of the U.S. Capitol dome surrounded by oak trees and a golden sun"
            width={800}
            height={597}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-auto object-contain hero-engraving select-none"
          />
        )}
        {imgError && (
          <div className="flex h-60 w-full max-w-sm items-center justify-center rounded-lg border border-line bg-subtle p-6 text-center">
            <div>
              <div className="font-editorial text-2xl text-link">✳</div>
              <p className="mt-2 font-editorial text-lg text-ink">
                The public record belongs to you.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
