import { findSourceGuideForTable } from '../../data/sourceRegistry';
import type { DdkTableRef } from '../../types/navigation';
import type { LiveDdkIndex } from '../../types/catalog';
import { DDK_CATALOG_WEB_URL } from '../../utils/ddkBridge';
import { formatHumanSourceTableName } from '../../utils/homepageFormatting';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ExternalLink } from '../ui/ExternalLink';

interface CatalogTablesBlockProps {
  tables: DdkTableRef[];
  liveDdkIndex: LiveDdkIndex | null;
  onOpenCatalogDrawer: (tableName: string) => void;
}

export function CatalogTablesBlock({
  tables,
  liveDdkIndex,
  onOpenCatalogDrawer,
}: CatalogTablesBlockProps) {
  if (tables.length === 0) return null;

  return (
    <Card as="section">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-editorial font-normal text-xl text-ink">
          Source datasets
        </h2>
        <ExternalLink href={DDK_CATALOG_WEB_URL} className="text-xs font-semibold">
          Data catalog
        </ExternalLink>
      </div>
      <p className="mt-1 text-xs text-ink-secondary">
        Open a query to inspect the underlying public files or calculate full totals.
      </p>

      <ul className="mt-4 divide-y divide-line-subtle">
        {tables.map((t) => {
          const live = liveDdkIndex?.byTableName[t.tableName];
          const guide = findSourceGuideForTable(t.tableName);
          const displayTitle = formatHumanSourceTableName(t.tableName);
          return (
            <li
              key={t.tableName}
              className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 py-3 first:pt-1 last:pb-0"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ink leading-snug">
                  {displayTitle}
                </div>
                <div className="mt-0.5 text-xs text-ink-secondary">
                  {t.plainRole}
                </div>
                {live && (
                  <div className="mt-0.5 text-xs text-ink-muted">
                    {!/^(All|Last) [\d,]+ /.test(t.plainRole) && (
                      <>
                        <span className="font-mono tabular-nums">
                          {live.rowCount.toLocaleString('en-US')}
                        </span>{' '}
                        rows ·{' '}
                      </>
                    )}
                    <span className="font-mono tabular-nums">{live.fileCount}</span>{' '}
                    {live.fileCount === 1 ? 'file' : 'files'}
                  </div>
                )}
                {guide && (
                  <a
                    href={`#/source/${guide.id}`}
                    aria-label={`Dates and known limits of ${displayTitle}`}
                    className="mt-1 inline-flex min-h-11 sm:min-h-6 items-center text-xs font-semibold text-link hover:underline underline-offset-2"
                  >
                    Dates and known limits
                  </a>
                )}
              </div>
              <Button
                variant="secondary"
                size="compact"
                onClick={() => onOpenCatalogDrawer(t.tableName)}
                aria-label={`Get query for ${displayTitle}`}
                className="shrink-0 self-start"
              >
                Get query
              </Button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
