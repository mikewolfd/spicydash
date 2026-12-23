import { findSourceGuideForTable } from '../../data/sourceRegistry';
import type { DdkTableRef } from '../../types/navigation';
import type { LiveDdkIndex } from '../../types/catalog';
import { DDK_CATALOG_WEB_URL } from '../../utils/ddkBridge';
import { formatHumanSourceTableName } from '../../utils/homepageFormatting';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ExternalLink } from '../ui/ExternalLink';

/** Roles that only say the row count is a row count. */
const UNINFORMATIVE_ROLE_RE = /^total row count for this source table\.?$/i;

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
  // A dashboard built from two reports can name the same table twice
  const listed = [...new Map([...tables].reverse().map((t) => [t.tableName, t])).values()].reverse();
  if (listed.length === 0) return null;

  return (
    <Card as="section">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-editorial font-normal text-xl text-ink">
          Where these records come from
        </h2>
        <ExternalLink href={DDK_CATALOG_WEB_URL} className="text-xs font-semibold">
          Data catalog
        </ExternalLink>
      </div>
      <p className="mt-1 text-xs text-ink-secondary">
        For your own analysis, “Get query” gives you the code to read the full public file.
      </p>

      <ul className={`mt-4 grid grid-cols-1 gap-x-10 ${listed.length > 1 ? 'lg:grid-cols-2' : ''}`}>
        {listed.map((t) => {
          const live = liveDdkIndex?.byTableName[t.tableName];
          const guide = findSourceGuideForTable(t.tableName);
          const displayTitle = formatHumanSourceTableName(t.tableName);
          return (
            <li
              key={t.tableName}
              className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-t border-line-subtle py-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ink leading-snug">
                  {displayTitle}
                </div>
                {!UNINFORMATIVE_ROLE_RE.test(t.plainRole) && (
                  <div className="mt-0.5 text-xs text-ink-secondary">{t.plainRole}</div>
                )}
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-muted">
                  {live && !/^(All|Last) [\d,]+ /.test(t.plainRole) && (
                    <span>
                      <span className="font-mono tabular-nums">
                        {live.rowCount.toLocaleString('en-US')}
                      </span>{' '}
                      {live.rowCount === 1 ? 'record' : 'records'}
                    </span>
                  )}
                  {guide && (
                    <a
                      href={`#/source/${guide.id}`}
                      aria-label={`Dates and known limits of ${displayTitle}`}
                      className="inline-flex min-h-11 sm:min-h-6 items-center font-semibold text-link hover:underline underline-offset-2"
                    >
                      Dates and known limits
                    </a>
                  )}
                </div>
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
