import type { ReactNode } from 'react';
import { ArrowDown, Check, Database, Download } from 'lucide-react';
import type { KeyStat } from '../../types/visualizations';
import { isPlainLeftClick, jumpToSectionById } from '../../utils/destinationModel';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ControlRow } from '../ui/ControlRow';
import { StatGrid } from '../ui/StatGrid';
import { StatTile } from '../ui/StatTile';
import { GlossaryPageProvider, GlossaryText } from '../ui/TermDef';
import { buildStatSourceCaption, currentPageHref } from './statTileProps';

export interface DashboardShellProps {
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
  /** When 'full-width', mainColumn spans full width and sideRail renders compactly below with zero dead rail whitespace */
  layoutMode?: 'two-column' | 'full-width';
  /** Explicit reporting snapshot / data-as-of label rendered cleanly in the header */
  dataAsOfLabel?: string;
  /** The page's computed finding, shown first and largest under the title (IA 0.1). */
  leadInsight?: string;
  /** Supporting paragraph below the finding. It must not repeat it (CL-UX-1 N3). */
  atAGlance?: string;
  /** Single filled primary in-site action button (CL-UX-1 D3) */
  primaryActionLabel?: string;
  primaryActionTargetId?: string;
  /** More controls after the standard ones. */
  extraActions?: ReactNode;
  /** Primary fallback source table when a KeyStat does not name a table in stafferNote */
  defaultSourceTable?: string;
}

export function DashboardShell({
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
  layoutMode = 'two-column',
  dataAsOfLabel,
  leadInsight = '',
  atAGlance,
  primaryActionLabel,
  primaryActionTargetId,
  defaultSourceTable,
  extraActions,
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

  return (
    <GlossaryPageProvider resetKey={title}>
      <div className="mt-4 space-y-6">
        {/* Identity / Insight Header & Controls */}
        <Card as="section">
          <div className="space-y-4">
            <div className="min-w-0 max-w-4xl">
              {leadInsight && (
                <p
                  data-lead-insight="true"
                  className="mb-3 font-editorial font-normal text-xl sm:text-2xl leading-snug text-ink"
                >
                  <GlossaryText text={leadInsight} />
                </p>
              )}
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

              {mergedSummary && (
                <p
                  data-lead-insight={leadInsight ? undefined : 'true'}
                  className={`mt-2 text-sm sm:text-base leading-relaxed text-ink-secondary ${
                    layoutMode === 'full-width' && stats.length === 0
                      ? 'min-h-48 sm:min-h-28'
                      : ''
                  }`.trim()}
                >
                  <GlossaryText text={mergedSummary} />
                </p>
              )}
            </div>

            {primaryActionLabel && primaryActionTargetId && (
              <ControlRow className="shrink-0">
                <Button
                  variant="primary"
                  data-primary-action="true"
                  onClick={() => jumpToSectionById(primaryActionTargetId)}
                >
                  <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{primaryActionLabel}</span>
                </Button>
              </ControlRow>
            )}
          </div>
        </Card>

        {/* Orphan-Free Key Figures Strip */}
        <DashboardKeyFiguresStrip
          stats={stats}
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

        {/* For checking and citing the page, after what it says */}
        <section aria-labelledby="dashboard-sources-heading" className="border-t border-line pt-5">
          <h2 id="dashboard-sources-heading" className="text-sm font-semibold text-ink">
            Check, download or cite this page
          </h2>
          <ControlRow className="mt-3">
            <Button
              variant="secondary"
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
            {extraActions}
          </ControlRow>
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
        </section>
      </div>
    </GlossaryPageProvider>
  );
}

function DashboardKeyFiguresStrip({
  stats,
  defaultSourceTable,
  dataAsOfLabel,
}: {
  stats: KeyStat[];
  defaultSourceTable?: string;
  dataAsOfLabel?: string;
}) {
  if (stats.length === 0) return null;
  return (
    <section aria-label="Key figures">
      <StatGrid>
        {stats.map((stat) => (
          <StatTile
            key={stat.label}
            label={stat.label}
            value={stat.value}
            unit={stat.unit}
            sublabel={stat.plainNote}
            scopeNote={stat.scopeNote}
            sourceCaption={buildStatSourceCaption(stat, {
              fallbackSourceTable: defaultSourceTable,
              pageDateLabel: dataAsOfLabel,
            })}
            href={stat.targetSectionId ? currentPageHref() : undefined}
            onClick={
              stat.targetSectionId
                ? (e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    jumpToSectionById(stat.targetSectionId!);
                  }
                : undefined
            }
          />
        ))}
      </StatGrid>
    </section>
  );
}
