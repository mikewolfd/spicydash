import { ReactNode } from 'react';
import { ArrowDown, ArrowLeft, Check, Database, Download } from 'lucide-react';
import type { EntityArchetypeId } from '../../types/navigation';
import type { KeyStat } from '../../types/visualizations';
import type {
  CivicRecord,
  InsightDashboard,
  TopicLens,
} from '../../types/entities';
import { isPlainLeftClick, jumpToSectionById } from '../../utils/destinationModel';
import { SearchBar } from '../SearchBar';

export interface DashboardShellProps {
  backLabel: string;
  onBack: () => void;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  onSelectRecord?: (record: CivicRecord) => void;
  onSelectInsight: (insight: InsightDashboard) => void;
  onSelectTopic: (topic: TopicLens) => void;
  onSelectArchetype?: (archetype: EntityArchetypeId, key: string) => void;
  insights?: InsightDashboard[];
  kickerText: string;
  kickerClassName?: string;
  metaItems: string[];
  title: string;
  subtitle: string;
  onOpenCatalogDrawer: () => void;
  csvLabel?: string;
  onExportCsv?: () => void;
  csvSaved?: boolean;
  stats: KeyStat[];
  mainColumn: ReactNode;
  sideRail: ReactNode;
  topBanner?: ReactNode;
  /** When 'full-width', mainColumn spans full width and sideRail renders compactly below with zero dead rail whitespace */
  layoutMode?: 'two-column' | 'full-width';
  /** Explicit reporting snapshot / data-as-of label rendered cleanly in the header */
  dataAsOfLabel?: string;
}

export function DashboardShell({
  backLabel,
  onBack,
  searchQuery,
  onSearchQueryChange,
  onSubmitSearch,
  onSelectRecord,
  onSelectInsight,
  onSelectTopic,
  onSelectArchetype,
  insights = [],
  kickerText,
  kickerClassName = 'text-[#245c3a]',
  metaItems,
  title,
  subtitle,
  onOpenCatalogDrawer,
  onExportCsv,
  csvLabel = 'Export CSV',
  csvSaved = false,
  stats,
  mainColumn,
  sideRail,
  topBanner,
  layoutMode = 'two-column',
  dataAsOfLabel,
}: DashboardShellProps) {
  const effectiveMetaItems = [
    ...metaItems.filter(
      (item) =>
        item &&
        item.trim().length > 0 &&
        !/^updated\s*(live|today)?$/i.test(item.trim())
    ),
    ...(dataAsOfLabel && !metaItems.some((m) => m.includes(dataAsOfLabel))
      ? [dataAsOfLabel]
      : []),
  ];

  return (
    <div className="pb-16">
      {/* Compact Workspace Navigation & Universal Search Strip */}
      <div className="border-b border-[#dfe5dc] bg-[#f3f6f1]/60">
        <div className="mx-auto flex max-w-[1160px] flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-[#4f6055] hover:text-[#245c3a] cursor-pointer min-w-0 text-left"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{backLabel}</span>
          </button>

          <div className="w-full sm:max-w-md">
            <SearchBar
              value={searchQuery}
              onChange={onSearchQueryChange}
              onSubmit={onSubmitSearch}
              onSelectRecord={onSelectRecord}
              onSelectInsight={onSelectInsight}
              onSelectTopic={onSelectTopic}
              onSelectArchetype={onSelectArchetype}
              insights={insights}
              variant="compact"
              placeholder="Jump to an agency, law, company, committee, or ID..."
            />
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1160px] px-4 sm:px-6 pt-7 space-y-6">
        {/* Identity / Insight Header & Controls */}
        <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                <span className={`font-semibold ${kickerClassName}`}>
                  {kickerText}
                </span>
                {effectiveMetaItems.map((item, idx) => (
                  <span
                    key={`${item}-${idx}`}
                    className="inline-flex items-center gap-x-2"
                  >
                    <span aria-hidden="true">·</span>
                    <span>{item}</span>
                  </span>
                ))}
              </div>

              <h1 className="mt-2 font-editorial font-normal text-3xl sm:text-[40px] leading-[1.12] tracking-tight text-[#1a211d]">
                {title}
              </h1>
              <p className="mt-1.5 text-sm sm:text-base text-[#4f6055]">
                {subtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onOpenCatalogDrawer}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#245c3a] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1b472c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 cursor-pointer whitespace-nowrap"
              >
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Source tables</span>
              </button>

              {onExportCsv && (
                <button
                  type="button"
                  onClick={onExportCsv}
                  className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3.5 py-2 text-xs font-semibold text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 cursor-pointer whitespace-nowrap"
                >
                  {csvSaved ? (
                    <>
                      <Check
                        className="h-3.5 w-3.5 text-[#245c3a]"
                        aria-hidden="true"
                      />
                      <span role="status">Download started</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{csvLabel}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </section>

        {topBanner}

        {/* 4-Up Key Figures Strip */}
        {stats.length > 0 && (
          <section
            aria-label="Key figures"
            className="grid grid-cols-1 min-[440px]:grid-cols-2 lg:grid-cols-4 overflow-hidden rounded-xl border border-[#dfe5dc] bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#dfe5dc]"
          >
            {stats.map((stat, idx) => {
              const cellClass = `min-w-0 p-4 sm:p-5 ${idx % 2 === 1 ? 'min-[440px]:border-l border-[#dfe5dc] lg:border-l-0' : ''}`;
              const content = (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted">
                      {stat.label}
                    </span>
                    {stat.targetSectionId && (
                      <ArrowDown
                        className="h-3.5 w-3.5 shrink-0 text-[#245c3a] opacity-75 group-hover:opacity-100 transition-opacity"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-baseline gap-1.5 min-w-0">
                    <span className="font-mono text-xl sm:text-3xl font-semibold tracking-tight text-[#1a211d] tabular-nums [overflow-wrap:anywhere]">
                      {stat.value}
                    </span>
                    {stat.unit && (
                      <span className="text-xs font-medium text-muted">
                        {stat.unit}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-xs leading-snug text-[#4f6055]">
                    {stat.plainNote}
                  </div>
                  {stat.scopeNote && (
                    <div className="mt-1.5 border-t border-[#edf1eb] pt-1.5 font-mono text-[11px] leading-snug text-muted">
                      {stat.scopeNote}
                    </div>
                  )}
                  {stat.targetSectionId && (
                    <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#245c3a] group-hover:underline">
                      <span>Jump to section</span>
                    </span>
                  )}
                </>
              );
              if (stat.targetSectionId) {
                return (
                  <a
                    key={stat.label}
                    href={`#${stat.targetSectionId}`}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      if (jumpToSectionById(stat.targetSectionId!)) {
                        e.preventDefault();
                      }
                    }}
                    className={`${cellClass} group block transition-colors hover:bg-[#fcfcf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#245c3a]`}
                  >
                    {content}
                  </a>
                );
              }
              return (
                <div key={stat.label} className={cellClass}>
                  {content}
                </div>
              );
            })}
          </section>
        )}

        {/* Adaptive Editorial Dashboard Grid: Full-width when rail only has provenance, 2-col when rail has primary blocks */}
        {layoutMode === 'full-width' ? (
          <div className="space-y-6">
            <div className="space-y-6">{mainColumn}</div>
            {sideRail && <div className="space-y-6">{sideRail}</div>}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-6">{mainColumn}</div>
            <div className="lg:col-span-5 space-y-6">{sideRail}</div>
          </div>
        )}
      </main>
    </div>
  );
}
