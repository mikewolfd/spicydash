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
        <div className="text-xs font-semibold text-[#4f6055]">
          Source tables powering this view
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {effectiveTables.map((t) => {
            const active = t.tableName === selectedTable;
            return (
              <button
                key={t.tableName}
                type="button"
                onClick={() => onSelectTable(t.tableName)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium min-w-0 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#245c3a] bg-[#e9f1ea] text-[#1d4c30]'
                    : 'border-[#dfe5dc] bg-white text-[#3a4a40] hover:border-[#9eb3a1]'
                }`}
              >
                {formatHumanSourceTableName(t.tableName)}
              </button>
            );
          })}
        </div>

        {tableRef && (
          <div className="mt-3 rounded-lg border border-[#dfe5dc] bg-white px-4 py-3 text-xs text-[#3a4a40]">
            <div className="font-medium text-[#1a211d]">
              {tableRef.plainRole}
            </div>
            {liveInfo ? (
              <div className="mt-1 font-mono text-xs text-[#4f6055] tabular-nums">
                SpicyGov · {formatRowCount(liveInfo.rowCount)} rows ·{' '}
                {formatBytesCompact(liveInfo.sizeBytes)} · {liveInfo.fileCount}{' '}
                {liveInfo.fileCount === 1
                  ? 'Parquet file'
                  : 'Parquet files (Iceberg)'}
              </div>
            ) : activeFedNode ? (
              <div className="mt-1 text-xs text-[#4f6055]">
                {formatDrawerCatalogLabel(activeFedNode.catalogId)} ·{' '}
                {formatHumanSourceTableName(activeFedNode.key)}
              </div>
            ) : (
              <div className="mt-1 font-mono text-xs text-muted">
                Federation Index: {DDK_FEDERATION_POINTER_URL}
              </div>
            )}

            {concepts.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[#edf1eb] pt-2 text-xs text-[#4f6055]">
                <span className="font-semibold text-muted">Shared fields:</span>
                {concepts.map((c) => (
                  <span key={c.concept} className="font-mono text-[#245c3a]">
                    {c.shortName}
                  </span>
                ))}
              </div>
            )}
          </div>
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
                onClick={() => onSelectJoin(item.id)}
                className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[#245c3a] bg-[#e9f1ea]/70'
                    : 'border-[#dfe5dc] bg-white hover:border-[#9eb3a1]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1a211d]">
                    <span>
                      {selectedTable} + {item.peerLabel}
                    </span>
                    {item.isCrossCatalog && item.peerCatalog && (
                      <span className="font-sans text-xs font-semibold text-[#1d4c30]">
                        · {formatDrawerCatalogLabel(item.peerCatalog)}
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-xs text-[#245c3a]">
                    {item.joinKeysLabel}
                  </span>
                </div>
                {item.meaning && (
                  <div className="mt-1 text-xs text-[#4f6055]">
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
