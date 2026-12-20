import { Download } from 'lucide-react';
import type { DrawerToolTab } from '../../hooks/useDdkDrawerState';
import type { CatalogTablePreviewResponse } from '../../types/catalog';
import { buildCsvDocument } from '../../utils/displayNormalization';
import { triggerFileDownload } from '../../utils/downloadFile';
import { formatHumanSourceTableName } from '../../utils/homepageFormatting';
import { CopyButton } from '../ui/CopyButton';

interface DrawerOutputPanelProps {
  selectedTable: string;
  availableTabs: { id: DrawerToolTab; label: string }[];
  effectiveToolTab: DrawerToolTab;
  activeCode: string;
  copyError: boolean;
  previewData: CatalogTablePreviewResponse | null;
  previewLoading: boolean;
  previewError: string | null;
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
  previewError,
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
          className="inline-flex flex-wrap rounded-md bg-[#f3f6f1] p-1 border border-[#dfe5dc]"
        >
          {availableTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={effectiveToolTab === tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`rounded-sm px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                effectiveToolTab === tab.id
                  ? 'bg-white text-[#1a211d] shadow-2xs'
                  : 'text-[#4f6055] hover:text-[#1a211d]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {effectiveToolTab === 'preview' ? (
          previewData &&
          previewData.rows.length > 0 && (
            <button
              type="button"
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
              className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-1.5 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download sample CSV</span>
            </button>
          )
        ) : (
          <CopyButton
            text={activeCode}
            label="Copy Query"
            copiedLabel="Copied"
            errorLabel="Copy failed"
            onCopyResult={onCopyResult}
            className="bg-white"
          />
        )}
      </div>

      {effectiveToolTab === 'preview' ? (
        <div className="mt-3 rounded-lg border border-[#dfe5dc] bg-white overflow-hidden">
          {previewLoading ? (
            <div className="p-5 text-xs text-muted">
              Loading first 20 live rows from{' '}
              {formatHumanSourceTableName(selectedTable)}...
            </div>
          ) : previewData && previewData.rows.length > 0 ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#edf1eb] bg-[#f8faf7] px-3.5 py-2 text-xs text-[#4f6055]">
                <span>
                  Showing first{' '}
                  <strong className="font-mono text-[#1a211d]">
                    {previewData.rows.length}
                  </strong>{' '}
                  of{' '}
                  <strong className="font-mono text-[#1a211d]">
                    {previewData.rowCount.toLocaleString('en-US')}
                  </strong>{' '}
                  rows ({previewData.columns.length} key columns)
                </span>
              </div>
              <div className="overflow-x-auto max-h-80">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-[#fcfcf7] border-b border-[#dfe5dc]">
                    <tr>
                      {previewData.columns.map((col) => (
                        <th
                          key={col}
                          className="px-3 py-2 font-mono text-[11px] font-semibold text-muted whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf1eb]">
                    {previewData.rows.map((row, idx) => (
                      <tr key={`prev-${idx}`} className="hover:bg-[#fcfcf7]">
                        {previewData.columns.map((col) => (
                          <td
                            key={`${idx}-${col}`}
                            className="px-3 py-2 text-[#1a211d] max-w-[220px] truncate"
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
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-[#6e2c18] bg-[#fdf5f3]"
            >
              <div className="min-w-0 flex-1 leading-relaxed">
                <p className="font-semibold">Live row preview failed to load.</p>
                <p className="mt-1 text-[#6e2c18]/90">{previewError}</p>
              </div>
              <button
                type="button"
                onClick={onRetryPreview}
                className="rounded-md border border-[#8c3b23]/40 bg-white px-3 py-1.5 font-semibold text-[#6e2c18] hover:border-[#8c3b23] cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="p-4 text-xs text-[#4f6055] leading-relaxed">
              No preview rows returned for this catalog table. Switch to DuckDB
              SQL or download the direct Parquet file below.
            </div>
          )}
        </div>
      ) : (
        <>
          {copyError && (
            <p role="alert" className="mt-2 text-xs text-[#8c3b23]">
              Clipboard access is unavailable in this browser context. Select the
              code below to copy it manually.
            </p>
          )}
          <pre className="mt-3 overflow-x-auto rounded-lg bg-[#152019] p-4 font-mono text-xs leading-relaxed text-[#f2f6f2] whitespace-pre-wrap break-all">
            <code>{activeCode}</code>
          </pre>
        </>
      )}
    </div>
  );
}
