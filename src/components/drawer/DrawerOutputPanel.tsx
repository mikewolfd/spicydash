import { Download } from 'lucide-react';
import type { DrawerToolTab } from '../../hooks/useDdkDrawerState';
import type { CatalogTablePreviewResponse } from '../../types/catalog';
import { buildCsvDocument } from '../../utils/displayNormalization';
import { triggerFileDownload } from '../../utils/downloadFile';
import { formatHumanSourceTableName } from '../../utils/homepageFormatting';
import { AsyncState } from '../ui/AsyncState';
import { Button } from '../ui/Button';
import { CopyButton } from '../ui/CopyButton';
import { FilterChip } from '../ui/FilterChip';

interface DrawerOutputPanelProps {
  selectedTable: string;
  availableTabs: { id: DrawerToolTab; label: string }[];
  effectiveToolTab: DrawerToolTab;
  activeCode: string;
  copyError: boolean;
  previewData: CatalogTablePreviewResponse | null;
  previewLoading: boolean;
  previewSlow?: boolean;
  previewError: string | null;
  previewRetryable?: boolean;
  onSelectTab: (tab: DrawerToolTab) => void;
  onCopyResult: (ok: boolean) => void;
  onRetryPreview: () => void;
}

export function DrawerOutputPanel({
  selectedTable,
  availableTabs,
  effectiveToolTab,
  activeCode,
  copyError,
  previewData,
  previewLoading,
  previewSlow = false,
  previewError,
  previewRetryable = true,
  onSelectTab,
  onCopyResult,
  onRetryPreview,
}: DrawerOutputPanelProps) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Query format"
          className="flex flex-wrap items-center gap-1.5"
        >
          {availableTabs.map((tab) => (
            <FilterChip
              key={tab.id}
              label={tab.label}
              selected={effectiveToolTab === tab.id}
              onClick={() => onSelectTab(tab.id)}
            />
          ))}
        </div>

        {effectiveToolTab === 'preview' ? (
          previewData &&
          previewData.rows.length > 0 && (
            <Button
              variant="secondary"
              size="compact"
              onClick={() => {
                const csv = buildCsvDocument(
                  previewData.columns.map((c) => ({ key: c, label: c })),
                  previewData.rows
                );
                triggerFileDownload(
                  csv,
                  `${previewData.tableName}-sample.csv`,
                  'text/csv;charset=utf-8'
                );
              }}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download sample CSV</span>
            </Button>
          )
        ) : (
          <CopyButton
            text={activeCode}
            label="Copy query"
            copiedLabel="Copied"
            errorLabel="Copy failed"
            size="compact"
            onCopyResult={onCopyResult}
          />
        )}
      </div>

      {effectiveToolTab === 'preview' ? (
        <div className="mt-3 rounded-lg border border-line bg-card overflow-hidden">
          {previewLoading ? (
            <div className="p-4">
              <AsyncState
                kind={previewSlow ? 'slow' : 'loading'}
                subject={formatHumanSourceTableName(selectedTable)}
                variant="rows"
                rows={4}
              />
            </div>
          ) : previewData && previewData.rows.length > 0 ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-subtle px-3.5 py-2 text-xs text-ink-secondary">
                <span>
                  Showing first{' '}
                  <strong className="font-mono text-ink">
                    {previewData.rows.length}
                  </strong>{' '}
                  of{' '}
                  <strong className="font-mono text-ink">
                    {previewData.rowCount.toLocaleString('en-US')}
                  </strong>{' '}
                  rows ({previewData.columns.length} key columns)
                </span>
              </div>
              <div className="overflow-x-auto max-h-80">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-paper border-b border-line">
                    <tr>
                      {previewData.columns.map((col) => (
                        <th
                          key={col}
                          className="px-3 py-2 font-mono text-xs font-semibold text-ink-muted whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {previewData.rows.map((row, idx) => (
                      <tr key={`prev-${idx}`} className="hover:bg-subtle">
                        {previewData.columns.map((col) => (
                          <td
                            key={`${idx}-${col}`}
                            className="px-3 py-2 text-ink max-w-64 break-words align-top"
                            title={row[col]}
                          >
                            {row[col] || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : previewError ? (
            <div className="p-3">
              <AsyncState
                kind="failed"
                subject="this table preview"
                title="Could not load live row preview"
                detail={previewError}
                retryable={previewRetryable}
                onRetry={onRetryPreview}
                retryLabel="Retry"
                compact
              />
            </div>
          ) : (
            <div className="p-4 text-xs text-ink-secondary leading-relaxed">
              No preview rows returned for this catalog table. Switch to DuckDB
              SQL or download the direct Parquet file below.
            </div>
          )}
        </div>
      ) : (
        <>
          {copyError && (
            <p role="alert" className="mt-2 text-xs text-err-ink">
              Clipboard access is unavailable in this browser context. Select the
              code below to copy it manually.
            </p>
          )}
          <pre className="mt-3 overflow-x-auto rounded-lg bg-code p-4 font-mono text-xs leading-relaxed text-code-ink whitespace-pre-wrap civic-id-wrap">
            <code>{activeCode}</code>
          </pre>
        </>
      )}
    </div>
  );
}
