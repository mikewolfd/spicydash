import { useEffect, useState } from 'react';
import { ArrowRight, Code2 } from 'lucide-react';
import type {
  EntityArchetypeId,
  PrecomputedTrail,
} from '../../types/civic';
import { CivicLink } from '../CivicLink';

interface ConnectedTrailsStripProps {
  trails: PrecomputedTrail[];
  loading?: boolean;
  onInspectTrail: (trailId: string) => void;
  onOpenRecordId?: (recordId: string) => void;
  onOpenArchetype?: (archetype: EntityArchetypeId, key: string) => void;
}

export function ConnectedTrailsStrip({
  trails,
  loading = false,
  onInspectTrail,
  onOpenRecordId,
  onOpenArchetype,
}: ConnectedTrailsStripProps) {
  const [activeId, setActiveId] = useState<string>(trails[0]?.id ?? '');

  useEffect(() => {
    if (trails.length > 0 && !trails.some((t) => t.id === activeId)) {
      setActiveId(trails[0].id);
    }
  }, [trails, activeId]);

  if (loading && trails.length === 0) {
    return (
      <section
        aria-label="Connected across government"
        className="rounded-xl border border-[#dfe5dc] bg-white px-5 py-4 sm:px-6 sm:py-5"
      >
        <div className="h-3 w-44 rounded bg-[#edf1eb]" />
        <div className="mt-2.5 h-6 w-2/3 rounded bg-[#edf1eb]" />
        <div className="mt-2 h-4 w-5/6 rounded bg-[#f3f6f1]" />
      </section>
    );
  }

  if (trails.length === 0) {
    return null;
  }

  const activeTrail = trails.find((t) => t.id === activeId) ?? trails[0];

  return (
    <section
      aria-label="Connected across government"
      className="rounded-xl border border-[#dfe5dc] bg-white px-5 py-4 sm:px-6 sm:py-5"
    >
      {/* Top Kicker + Optional Trail Switcher + Single Inspect Query CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="font-semibold text-[#245c3a]">
            Connected Across Government
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Query across {activeTrail.catalogCount} public{' '}
            {activeTrail.catalogCount === 1 ? 'archive' : 'archives'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {trails.length > 1 && (
            <div
              role="group"
              aria-label="Precomputed trails for this view"
              className="inline-flex items-center rounded-md border border-[#dfe5dc] bg-[#f3f6f1] p-0.5 text-xs"
            >
              {trails.map((trail, idx) => {
                const selected = trail.id === activeTrail.id;
                return (
                  <button
                    key={trail.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setActiveId(trail.id)}
                    className={`rounded-sm px-2.5 py-1 font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-white text-[#1a211d] shadow-2xs'
                        : 'text-[#4f6055] hover:text-[#1a211d]'
                    }`}
                  >
                    Trail {idx + 1}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => onInspectTrail(activeTrail.id)}
            className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-1.5 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Code2 className="h-3.5 w-3.5 text-[#245c3a]" aria-hidden="true" />
            <span>Inspect Query</span>
          </button>
        </div>
      </div>

      {/* Plain-English Title & Question */}
      <div className="mt-2.5">
        <h3 className="font-editorial font-normal text-xl text-[#1a211d] leading-snug">
          {activeTrail.title}
        </h3>
        <p className="mt-1 text-sm text-[#4f6055] leading-relaxed">
          {activeTrail.question}
        </p>
      </div>

      {/* Unboxed 1-Line Plain-English Breadcrumb Trail */}
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#3a4a40]">
        {activeTrail.plainSteps.map((step, idx) => (
          <span key={`${activeTrail.id}-step-${idx}`} className="inline-flex items-center gap-2">
            <span
              className={
                idx === 0 || idx === activeTrail.plainSteps.length - 1
                  ? 'font-semibold text-[#1a211d]'
                  : 'text-[#4f6055]'
              }
            >
              {step}
            </span>
            {idx < activeTrail.plainSteps.length - 1 && (
              <ArrowRight
                className="h-3 w-3 text-[#245c3a] shrink-0"
                aria-hidden="true"
              />
            )}
          </span>
        ))}
      </div>

      {/* Precomputed Metrics + Top Clickable Matched Entities */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-4 border-t border-[#edf1eb] pt-3.5">
        {/* Headline Metrics (Tabular Numerals) */}
        <div className={`flex flex-wrap items-baseline gap-x-5 gap-y-2 ${activeTrail.topMatches.length ? "lg:col-span-4" : "lg:col-span-full"}`}>
          {activeTrail.headlineMetrics.slice(0, 3).map((metric) => (
            <div key={metric.label} className="min-w-0">
              <div className="font-mono text-base font-semibold text-[#1a211d] tabular-nums">
                {metric.value}
              </div>
              <div className="text-xs text-muted leading-tight">
                {metric.label}
              </div>
            </div>
          ))}
        </div>

        {activeTrail.topMatches.length > 0 && (
          <div className="lg:col-span-8 lg:border-l lg:border-[#edf1eb] lg:pl-4 space-y-1.5">
            <div className="text-xs font-semibold text-muted">
              Key connected records
            </div>
            <ul className="space-y-1.5">
              {activeTrail.topMatches.slice(0, 3).map((match, idx) => (
                <li
                  key={`${activeTrail.id}-match-${idx}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs"
                >
                  <span className="font-semibold text-[#1a211d]">
                    {match.targetRecordId && onOpenRecordId ? (
                      <button
                        type="button"
                        onClick={() => onOpenRecordId(match.targetRecordId!)}
                        className="text-left text-[#245c3a] underline decoration-input-border underline-offset-2 hover:decoration-[#245c3a] cursor-pointer"
                      >
                        {match.label}
                      </button>
                    ) : match.targetArchetype &&
                      match.targetKey &&
                      onOpenArchetype ? (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenArchetype(match.targetArchetype!, match.targetKey!)
                        }
                        className="text-left text-[#245c3a] underline decoration-input-border underline-offset-2 hover:decoration-[#245c3a] cursor-pointer"
                      >
                        {match.label}
                      </button>
                    ) : (
                      <CivicLink
                        text={match.label}
                        colKey={match.colKey}
                        accent
                      />
                    )}
                  </span>
                  <span className="text-[#4f6055] text-xs">
                    {match.detail}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
