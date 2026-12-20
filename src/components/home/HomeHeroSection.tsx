import { useState } from 'react';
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
import { SearchBar } from '../SearchBar';

const HERO_ENGRAVING_URL =
  '/src/assets/images/spicygov_civic_engraving_1797349435370.jpg';

const STARTER_CHIPS: LiveStarterChip[] = [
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

interface HomeHeroSectionProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  insights: InsightDashboard[];
}

export function HomeHeroSection({
  query,
  onQueryChange,
  onSubmitSearch,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  insights,
}: HomeHeroSectionProps) {
  const [imgError, setImgError] = useState(false);

  return (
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
          <span className="sr-only">Explore examples</span>
          {STARTER_CHIPS.map((chip) => {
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
  );
}
