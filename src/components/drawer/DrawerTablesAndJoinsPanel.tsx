import type { DdkTableRef } from '../../types/navigation';
import type {
  FederationNodeSummary,
  LiveDdkTableInfo,
} from '../../types/catalog';
import {
  formatDrawerCatalogLabel,
  type UnifiedDrawerJoin,
} from '../../utils/drawerSnippetBuilder';
import { DDK_FEDERATION_POINTER_URL } from '../../utils/federationGraph';
import { formatBytesCompact, formatRowCount } from '../../utils/formatters';
import { formatHumanSourceTableName } from '../../utils/homepageFormatting';
import { CardWell } from '../ui/Card';
import { FilterChip } from '../ui/FilterChip';

interface DrawerTablesAndJoinsPanelProps {
  queryMode: 'single' | 'join';
  effectiveTables: DdkTableRef[];
  selectedTable: string;
  tableRef?: DdkTableRef;
  liveInfo?: LiveDdkTableInfo;
  activeFedNode: FederationNodeSummary | null;
  concepts: { concept: string; shortName: string }[];
  unifiedJoins: UnifiedDrawerJoin[];
  activeJoin: UnifiedDrawerJoin | null;
  onSelectTable: (tableName: string) => void;
  onSelectJoin: (joinId: string) => void;
}

export function DrawerTablesAndJoinsPanel({
  queryMode,
  effectiveTables,
  selectedTable,
  tableRef,
  liveInfo,
  activeFedNode,
  concepts,
  unifiedJoins,
  activeJoin,
  onSelectTable,
  onSelectJoin,
}: DrawerTablesAndJoinsPanelProps) {
  return (
    <>
      <div>
        <div className="text-xs font-semibold text-ink-secondary">
          Source tables powering this view
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {effectiveTables.map((t) => (
            <FilterChip
              key={t.tableName}
              label={formatHumanSourceTableName(t.tableName)}
              selected={t.tableName === selectedTable}
              onClick={() => onSelectTable(t.tableName)}
            />
          ))}
        </div>

        {tableRef && (
          <CardWell className="mt-3 text-xs text-ink-secondary">
            <div className="font-medium text-ink">{tableRef.plainRole}</div>
            {liveInfo ? (
              <div className="mt-1 text-xs text-ink-secondary tabular-nums">
                SpicyGov · {formatRowCount(liveInfo.rowCount)} rows ·{' '}
                {formatBytesCompact(liveInfo.sizeBytes)} · {liveInfo.fileCount}{' '}
                {liveInfo.fileCount === 1
                  ? 'Parquet file'
                  : 'Parquet files (Iceberg)'}
              </div>
            ) : activeFedNode ? (
              <div className="mt-1 text-xs text-ink-secondary">
                {formatDrawerCatalogLabel(activeFedNode.catalogId)} ·{' '}
                {formatHumanSourceTableName(activeFedNode.key)}
              </div>
            ) : (
              <div className="mt-1 text-xs text-ink-muted">
                Federation index:{' '}
                <span className="font-mono civic-id-wrap">
                  {DDK_FEDERATION_POINTER_URL}
                </span>
              </div>
            )}

            {concepts.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line-subtle pt-2 text-xs text-ink-secondary">
                <span className="font-semibold text-ink-muted">
                  Shared fields:
                </span>
                {concepts.map((c) => (
                  <span key={c.concept} className="font-mono text-link">
                    {c.shortName}
                  </span>
                ))}
              </div>
            )}
          </CardWell>
        )}
      </div>

      {queryMode === 'join' && unifiedJoins.length > 0 && (
        <div className="space-y-2">
          {unifiedJoins.slice(0, 6).map((item) => {
            const isActive = item.id === activeJoin?.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectJoin(item.id)}
                className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'border-accent-line bg-tint'
                    : 'border-line bg-card hover:border-accent-line'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-ink">
                    <span>
                      {selectedTable} + {item.peerLabel}
                    </span>
                    {item.isCrossCatalog && item.peerCatalog && (
                      <span className="font-sans text-xs font-semibold text-link">
                        · {formatDrawerCatalogLabel(item.peerCatalog)}
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-xs text-link">
                    {item.joinKeysLabel}
                  </span>
                </div>
                {item.meaning && (
                  <div className="mt-1 text-xs text-ink-secondary">
                    {item.meaning}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
