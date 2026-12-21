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
import {
  extractSourceTableFromNote,
  formatSourceAttributionLine,
} from '../../utils/homepageFormatting';
import { SearchBar } from '../SearchBar';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ControlRow } from '../ui/ControlRow';
import { StatGrid } from '../ui/StatGrid';
import { StatTile } from '../ui/StatTile';
import { GlossaryPageProvider, GlossaryText } from '../ui/TermDef';

export interface DashboardShellProps {
  backLabel: string;
  onBack: () => void;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  onSelectRecord?: (record: CivicRecord) => void;
  onSelectInsight: (insight: InsightDashboard) => void;
  onSelectTopic: (topic: TopicLens) => void;
  onSelectArchetype?: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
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
  csvStatus?: { kind: 'ok' | 'error'; message: string } | null;
  stats: KeyStat[];
  mainColumn: ReactNode;
  sideRail: ReactNode;
  topBanner?: ReactNode;
  /** When 'full-width', mainColumn spans full width and sideRail renders compactly below with zero dead rail whitespace */
  layoutMode?: 'two-column' | 'full-width';
  /** Explicit reporting snapshot / data-as-of label rendered cleanly in the header */
  dataAsOfLabel?: string;
  /** Single merged summary paragraph (CL-UX-1 N3) */
  atAGlance?: string;
  /** Single filled primary in-site action button (CL-UX-1 D3) */
  primaryActionLabel?: string;
  primaryActionTargetId?: string;
  /** Primary fallback source table when a KeyStat does not name a table in stafferNote */
  defaultSourceTable?: string;
  /** When true, reserves StatGrid height while async stats load to avoid CLS (G1). */
  statsLoading?: boolean;
  /** When true, AppMainRouter renders the persistent top bar, <main>, and <h1> outside Suspense (N9). */
  omitShellHeading?: boolean;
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
  kickerClassName = 'text-link',
  metaItems,
  title,
  subtitle,
  onOpenCatalogDrawer,
  onExportCsv,
  csvLabel = 'Download key figures',
  csvSaved = false,
  csvStatus = null,
  stats,
  mainColumn,
  sideRail,
  topBanner,
  layoutMode = 'two-column',
  dataAsOfLabel,
  atAGlance,
  primaryActionLabel,
  primaryActionTargetId,
  defaultSourceTable,
  statsLoading = false,
  omitShellHeading = false,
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
  const mergedSummary = (atAGlance || subtitle || '').trim();

  const innerContent = (
    <div className={omitShellHeading ? 'mt-4 space-y-6' : 'space-y-6'}>
      {/* Identity / Insight Header & Controls */}
      <Card as="section">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="min-w-0 max-w-4xl">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted min-h-10 sm:min-h-5">
              <span className={`font-semibold ${kickerClassName}`}>
                <GlossaryText text={kickerText} />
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

            {!omitShellHeading && (
              <h1 className="mt-2 font-editorial font-normal text-2xl sm:text-3xl leading-tight tracking-tight text-ink">
                {title}
              </h1>
            )}
            {mergedSummary && (
              <p
                className={`mt-2 text-sm sm:text-base leading-relaxed text-ink-secondary ${
                  layoutMode === 'full-width' ? 'min-h-48 sm:min-h-28' : ''
                }`.trim()}
              >
                <GlossaryText text={mergedSummary} />
              </p>
            )}
          </div>

          <ControlRow className="shrink-0">
            {primaryActionLabel && primaryActionTargetId && (
              <Button
                variant="primary"
                data-primary-action="true"
                onClick={() => jumpToSectionById(primaryActionTargetId)}
              >
                <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{primaryActionLabel}</span>
              </Button>
            )}

            <Button
              variant={primaryActionLabel && primaryActionTargetId ? 'secondary' : 'primary'}
              data-primary-action={
                primaryActionLabel && primaryActionTargetId ? undefined : 'true'
              }
              onClick={onOpenCatalogDrawer}
            >
              <Database className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>View source tables</span>
            </Button>

            {onExportCsv && (
              <Button variant="secondary" onClick={onExportCsv}>
                {csvSaved ? (
                  <>
                    <Check
                      className="h-4 w-4 shrink-0 text-ok-ink"
                      aria-hidden="true"
                    />
                    <span>Downloaded</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{csvLabel}</span>
                  </>
                )}
              </Button>
            )}
          </ControlRow>
        </div>

        {csvStatus && (
          <div
            role={csvStatus.kind === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`mt-3 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-2.5 text-xs ${
              csvStatus.kind === 'error' ? 'text-err-ink' : 'text-ink-secondary'
            }`}
          >
            <span>{csvStatus.message}</span>
            {csvStatus.kind === 'error' && onExportCsv && (
              <Button variant="secondary" size="compact" onClick={onExportCsv}>
                Try again
              </Button>
            )}
          </div>
        )}
      </Card>

      {topBanner}

      {/* Orphan-Free Key Figures Strip */}
      <DashboardKeyFiguresStrip
        stats={stats}
        statsLoading={statsLoading}
        defaultSourceTable={defaultSourceTable}
        dataAsOfLabel={dataAsOfLabel}
      />

      {/* Adaptive Editorial Dashboard Grid */}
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
    </div>
  );

  if (omitShellHeading) {
    return <GlossaryPageProvider resetKey={title}>{innerContent}</GlossaryPageProvider>;
  }

  return (
    <GlossaryPageProvider resetKey={title}>
      <div className="pb-16">
        {/* Compact Workspace Navigation & Universal Search Strip */}
        <div className="border-b border-line bg-subtle">
          <div className="mx-auto flex max-w-6xl flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 self-start text-sm font-medium text-ink-secondary hover:text-link cursor-pointer min-w-0 text-left"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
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
                placeholder="Jump to an agency, law, company, committee, or ID…"
              />
            </div>
          </div>
        </div>

        <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 sm:pt-7">
          {innerContent}
        </main>
      </div>
    </GlossaryPageProvider>
  );
}

function DashboardKeyFiguresStrip({
  stats,
  statsLoading,
  defaultSourceTable,
  dataAsOfLabel,
}: {
  stats: KeyStat[];
  statsLoading: boolean;
  defaultSourceTable?: string;
  dataAsOfLabel?: string;
}) {
  if (stats.length > 0) {
    return (
      <section aria-label="Key figures">
        <StatGrid>
          {stats.map((stat) => {
            const existingText = `${stat.label} ${stat.plainNote ?? ''} ${stat.scopeNote ?? ''}`;
            const hasPeriodOrDate =
              /\b(?:FY\s?\d{2,4}|19\d{2}|20\d{2}|as of|catalog updated|all-time|current)\b/i.test(
                existingText
              );
            const sourceCaption =
              formatSourceAttributionLine({
                sourceTable: extractSourceTableFromNote(stat.stafferNote),
                fallbackSourceTable: defaultSourceTable,
                dataDateLabel: hasPeriodOrDate ? undefined : dataAsOfLabel,
                includePrefix: false,
              }) ?? undefined;
            return (
              <StatTile
                key={stat.label}
                label={stat.label}
                value={stat.value}
                unit={stat.unit}
                sublabel={stat.plainNote}
                scopeNote={stat.scopeNote}
                sourceCaption={sourceCaption}
                href={stat.targetSectionId ? `#${stat.targetSectionId}` : undefined}
                onClick={
                  stat.targetSectionId
                    ? (e) => {
                        if (!isPlainLeftClick(e)) return;
                        if (jumpToSectionById(stat.targetSectionId!)) {
                          e.preventDefault();
                        }
                      }
                    : undefined
                }
              />
            );
          })}
        </StatGrid>
      </section>
    );
  }
  if (!statsLoading) return null;
  return (
    <section aria-label="Loading key figures" aria-busy="true">
      <StatGrid>
        {Array.from({ length: 4 }, (_, idx) => (
          <div
            key={idx}
            className="h-full min-h-40 rounded-lg border border-line bg-card p-4 space-y-2.5"
          >
            <div className="h-3.5 w-28 rounded-sm bg-subtle animate-pulse" />
            <div className="h-7 w-20 rounded-sm bg-subtle animate-pulse" />
            <div className="h-3.5 w-40 rounded-sm bg-subtle animate-pulse" />
            <div className="h-3 w-32 rounded-sm bg-subtle animate-pulse" />
          </div>
        ))}
      </StatGrid>
    </section>
  );
}
