import { useEffect, useMemo, useState } from 'react';
import { Columns3, Download } from 'lucide-react';
import type { DrawerToolTab } from '../../hooks/useDdkDrawerState';
import type { CatalogTablePreviewResponse } from '../../types/catalog';
import { buildCsvDocument } from '../../utils/displayNormalization';
import {
  buildCivicCsvFilename,
  formatCsvScopeComment,
  triggerFileDownload,
} from '../../utils/downloadFile';
import {
  copyLabelForTab,
  formatPreviewCellValue,
  formatPreviewColumnHeading,
  partitionPreviewColumns,
} from '../../utils/drawerSnippetBuilder';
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

/** Source column names, values as received and the hidden ID columns, so rows can be joined. */
function buildSampleCsv(preview: CatalogTablePreviewResponse): string {
  const { columns, omittedColumns = [], rows, rowCount } = preview;
  const csv = buildCsvDocument(
    columns.map((name) => ({ key: name, label: name })),
    rows
  );
  if (omittedColumns.length === 0 && rows.length >= rowCount) return csv;
  const leftOut = omittedColumns.length > 0 ? ` Columns left out: ${omittedColumns.join(', ')}.` : '';
  const scope =
    `Sample of ${rows.length.toLocaleString('en-US')} of ${rowCount.toLocaleString('en-US')} rows and ` +
    `${columns.length} of ${columns.length + omittedColumns.length} columns.${leftOut} Long values are shortened.`;
  return `${formatCsvScopeComment(scope)}\n${csv}`;
}

/** "Left out of this preview: Parties and Body text." or nothing when every column is here. */
function describeOmittedColumns(omittedColumns: string[] = []): string {
  if (omittedColumns.length === 0) return '';
  const names = omittedColumns.map(formatPreviewColumnHeading);
  const list =
    names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return `Left out of this preview: ${list}.`;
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
  const [showTechnicalCols, setShowTechnicalCols] = useState(false);
  const [csvStatus, setCsvStatus] = useState<{
    kind: 'ok' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setShowTechnicalCols(false);
    setCsvStatus(null);
  }, [selectedTable]);

  const { readableColumns, technicalColumns } = useMemo(() => {
    if (!previewData) return { readableColumns: [], technicalColumns: [] };
    return partitionPreviewColumns(previewData.columns, previewData.rows);
  }, [previewData]);

  const visibleColumns = showTechnicalCols
    ? [...readableColumns, ...technicalColumns]
    : readableColumns;

  function handleDownloadSampleCsv() {
    if (!previewData || previewData.rows.length === 0) return;
    try {
      const filename = buildCivicCsvFilename({
        baseTitle: formatHumanSourceTableName(previewData.tableName),
        suffix: 'sample',
      });
      triggerFileDownload(buildSampleCsv(previewData), filename, 'text/csv;charset=utf-8');
      const omittedNote = describeOmittedColumns(previewData.omittedColumns);
      setCsvStatus({
        kind: 'ok',
        message: `Downloaded ${previewData.rows.length.toLocaleString('en-US')} sample ${previewData.rows.length === 1 ? 'row' : 'rows'} to ${filename}, with every column of this preview${technicalColumns.length > 0 ? ' (technical ones included)' : ''}.${omittedNote ? ` ${omittedNote}` : ''} Long text is shortened; the Parquet file has the full table.`,
      });
    } catch (err) {
      console.error('Drawer sample CSV download failed:', err);
      setCsvStatus({
        kind: 'error',
        message: 'Could not download sample CSV.',
      });
    }
  }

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
              onClick={handleDownloadSampleCsv}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download sample CSV</span>
            </Button>
          )
        ) : (
          <CopyButton
            text={activeCode}
            label={copyLabelForTab(effectiveToolTab)}
            copiedLabel="Copied"
            errorLabel="Copy failed"
            size="compact"
            onCopyResult={onCopyResult}
          />
        )}
      </div>

      {csvStatus && effectiveToolTab === 'preview' && (
        <div
          role={csvStatus.kind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`mt-2 flex flex-wrap items-center gap-2 text-xs ${
            csvStatus.kind === 'error' ? 'text-err-ink' : 'text-ink-secondary'
          }`}
        >
          <span>{csvStatus.message}</span>
          {csvStatus.kind === 'error' && (
            <Button variant="secondary" size="compact" onClick={handleDownloadSampleCsv}>
              Try again
            </Button>
          )}
        </div>
      )}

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
                  rows ({visibleColumns.length} {visibleColumns.length === 1 ? 'column' : 'columns'})
                </span>
                {technicalColumns.length > 0 && (
                  <Button
                    variant="ghost"
                    size="compact"
                    aria-pressed={showTechnicalCols}
                    onClick={() => setShowTechnicalCols((v) => !v)}
                  >
                    <Columns3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {showTechnicalCols
                        ? 'Hide technical columns'
                        : `Show technical columns (${technicalColumns.length})`}
                    </span>
                  </Button>
                )}
              </div>
              <div className="overflow-x-auto max-h-80">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-paper border-b border-line">
                    <tr>
                      {visibleColumns.map((col) => (
                        <th
                          key={col}
                          scope="col"
                          title={col}
                          className="px-3 py-2 font-sans text-xs font-semibold text-ink-secondary whitespace-nowrap"
                        >
                          {formatPreviewColumnHeading(col)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {previewData.rows.map((row, idx) => (
                      <tr key={`prev-${idx}`} className="hover:bg-subtle">
                        {visibleColumns.map((col) => {
                          const formatted = formatPreviewCellValue(col, row[col]);
                          return (
                            <td
                              key={`${idx}-${col}`}
                              className="px-3 py-2 text-ink max-w-64 break-words align-top"
                              title={row[col] || undefined}
                            >
                              {formatted}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {(previewData.omittedColumns?.length ?? 0) > 0 && (
                <p className="border-t border-line-subtle px-3.5 py-2 text-xs text-ink-secondary">
                  {describeOmittedColumns(previewData.omittedColumns)} The Parquet file has{' '}
                  {previewData.omittedColumns?.length === 1 ? 'it' : 'them'}.
                </p>
              )}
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
