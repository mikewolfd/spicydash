import { useState } from 'react';
import { SITE_NAME } from '../../data/siteName';
import type { DdkTableRef } from '../../types/navigation';
import type {
  FederationNodeSummary,
  LiveDdkTableInfo,
} from '../../types/catalog';
import {
  formatDrawerCatalogLabel,
  type UnifiedDrawerJoin,
} from '../../utils/drawerSnippetBuilder';
import { formatBytesCompact, formatRowCount } from '../../utils/formatters';
import { formatHumanSourceTableName } from '../../utils/homepageFormatting';
import { Button } from '../ui/Button';
import { CardWell } from '../ui/Card';
import { FilterChip } from '../ui/FilterChip';

const INITIAL_JOIN_COUNT = 6;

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
                {SITE_NAME} · {formatRowCount(liveInfo.rowCount)} rows ·{' '}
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
                Size and row count are not available for this table.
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
        <DrawerJoinList
          key={selectedTable}
          selectedTable={selectedTable}
          joins={unifiedJoins}
          activeJoinId={activeJoin?.id}
          onSelectJoin={onSelectJoin}
        />
      )}
    </>
  );
}

interface DrawerJoinListProps {
  selectedTable: string;
  joins: UnifiedDrawerJoin[];
  activeJoinId?: string;
  onSelectJoin: (joinId: string) => void;
}

function DrawerJoinList({
  selectedTable,
  joins,
  activeJoinId,
  onSelectJoin,
}: DrawerJoinListProps) {
  const [showAll, setShowAll] = useState(false);
  const visibleJoins = showAll ? joins : joins.slice(0, INITIAL_JOIN_COUNT);

  return (
    <div className="space-y-2">
      {visibleJoins.map((item) => {
        const isActive = item.id === activeJoinId;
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
              <span className="inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold text-ink">
                <span>
                  {formatHumanSourceTableName(selectedTable)} +{' '}
                  {formatHumanSourceTableName(item.peerLabel)}
                </span>
                {item.isCrossCatalog && item.peerCatalog && (
                  <span className="text-link">
                    · {formatDrawerCatalogLabel(item.peerCatalog)}
                  </span>
                )}
              </span>
              <span className="font-mono text-xs text-link civic-id-wrap">
                {item.joinKeysLabel}
              </span>
            </div>
            {item.meaning && (
              <div className="mt-1 text-xs text-ink-secondary">{item.meaning}</div>
            )}
          </button>
        );
      })}
      {joins.length > INITIAL_JOIN_COUNT && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
          <span role="status" className="tabular-nums">
            Showing {visibleJoins.length} of {joins.length} connections
          </span>
          <Button
            variant="ghost"
            size="compact"
            aria-expanded={showAll}
            onClick={() => setShowAll((open) => !open)}
          >
            {showAll ? 'Show fewer' : `Show all ${joins.length}`}
          </Button>
        </div>
      )}
    </div>
  );
}
