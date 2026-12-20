import { ExternalLink } from 'lucide-react';
import type { DdkTableRef } from '../../types/navigation';
import type { LiveDdkIndex } from '../../types/catalog';
import { DDK_CATALOG_WEB_URL } from '../../utils/ddkBridge';
import { formatHumanSourceTableName } from '../../utils/homepageFormatting';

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
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-editorial font-normal text-xl text-[#1a211d]">
          Source datasets
        </h2>
        <a
          href={DDK_CATALOG_WEB_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#245c3a] hover:underline"
        >
          <span>Data Catalog</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
      <p className="mt-1 text-xs text-[#4f6055]">
        Open a query to inspect the underlying public files or calculate full totals.
      </p>

      <ul className="mt-4 divide-y divide-[#edf1eb]">
        {tables.map((t) => {
          const live = liveDdkIndex?.byTableName[t.tableName];
          const displayTitle = formatHumanSourceTableName(t.tableName);
          return (
            <li
              key={t.tableName}
              className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-0"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#1a211d] leading-snug">
                  {displayTitle}
                </div>
                <div className="mt-0.5 text-xs text-[#4f6055]">
                  {t.plainRole}
                </div>
                {live && (
                  <div className="mt-0.5 font-mono text-xs text-muted tabular-nums">
                    {!/^(All|Last) [\d,]+ /.test(t.plainRole) && `${live.rowCount.toLocaleString('en-US')} rows · `}
                    {live.fileCount}{' '}
                    {live.fileCount === 1 ? 'file' : 'files'}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => onOpenCatalogDrawer(t.tableName)}
                aria-label={`Get SQL query for ${displayTitle}`}
                className="shrink-0 rounded-md border border-input-border bg-[#fcfcf7] px-2.5 py-1 text-xs font-semibold text-[#1a211d] transition-colors hover:border-[#245c3a] hover:bg-[#e9f1ea] hover:text-[#245c3a] cursor-pointer whitespace-nowrap"
              >
                Get Query
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
