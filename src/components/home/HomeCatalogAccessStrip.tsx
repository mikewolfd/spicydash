import { useState } from 'react';
import { Database, Plug } from 'lucide-react';
import type { LiveDdkIndex } from '../../types/catalog';
import { DDK_CATALOG_WEB_URL, DDK_POINTER_URL } from '../../utils/ddkBridge';
import { formatRowCount } from '../../utils/formatters';
import { Card } from '../ui/Card';
import { ControlRow } from '../ui/ControlRow';
import { CopyButton } from '../ui/CopyButton';
import { ExternalLink } from '../ui/ExternalLink';

const AI_CONNECTION_URL = 'https://spicygov.ai/mcp';

const SECONDARY_LINK_CLASS =
  'inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-0 sm:h-9 rounded-md border border-line-strong bg-card px-3.5 font-sans text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle whitespace-nowrap';

interface HomeCatalogAccessStripProps {
  liveDdkIndex: LiveDdkIndex | null;
}

export function HomeCatalogAccessStrip({
  liveDdkIndex,
}: HomeCatalogAccessStripProps) {
  const [copyAiFallback, setCopyAiFallback] = useState(false);

  return (
    <section
      aria-labelledby="data-access-heading"
      className="mt-12 sm:mt-14 border-t border-line pt-8 sm:pt-10"
    >
      <h2
        id="data-access-heading"
        className="font-editorial font-normal text-2xl sm:text-3xl text-ink"
      >
        For developers and researchers
      </h2>
      <p className="mt-1 mb-5 text-sm text-ink-secondary">
        This site is built from public data tables. You can use them too.
      </p>
      <Card>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 divide-y lg:divide-y-0 lg:divide-x divide-line-subtle">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-subtle text-ink-secondary">
                <Database className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="font-editorial font-normal text-xl text-ink">
                  Get the full data tables
                </h3>
                <p className="text-xs text-ink-muted tabular-nums">
                  {liveDdkIndex
                    ? `${liveDdkIndex.tableCount} public tables · ${formatRowCount(liveDdkIndex.totalRows)} rows`
                    : 'Public federal data tables'}
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
              Download any table, or read it straight from data tools such as
              DuckDB and Polars. The files use Parquet, an open format for large
              tables. You need no account or key.
            </p>
            <ControlRow className="mt-4">
              <ExternalLink
                href={DDK_CATALOG_WEB_URL}
                variant="plain"
                className={SECONDARY_LINK_CLASS}
              >
                <span>Browse the tables</span>
              </ExternalLink>
              <ExternalLink
                href={liveDdkIndex?.catalogDdkUrl ?? DDK_POINTER_URL}
                variant="plain"
                className={SECONDARY_LINK_CLASS}
              >
                <span>Table list for software (JSON)</span>
              </ExternalLink>
            </ControlRow>
          </div>

          <div className="pt-6 lg:pt-0 lg:pl-8 min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-subtle text-ink-secondary">
                <Plug className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="font-editorial font-normal text-xl text-ink">
                  Ask questions with your AI assistant
                </h3>
                <p className="font-mono text-xs text-ink-muted civic-id-wrap">
                  {AI_CONNECTION_URL}
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
              Add this address as a connector in Claude, ChatGPT, or another AI
              tool, and it can look things up in these records for you. Try:{' '}
              <span className="italic text-ink">
                “Which top Medicare drug makers lobbied Congress while drug rules were under review?”
              </span>
            </p>
            <ControlRow className="mt-4">
              <CopyButton
                text={AI_CONNECTION_URL}
                label="Copy address"
                copiedLabel="Address copied"
                errorLabel="Copy failed"
                onCopyResult={(ok) => setCopyAiFallback(!ok)}
              />
              <ExternalLink
                href="https://spicygov.ai/mcp/"
                variant="plain"
                className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-0 sm:h-9 rounded-md px-3 text-sm font-semibold text-link hover:bg-subtle whitespace-nowrap"
              >
                <span>Setup guide</span>
              </ExternalLink>
            </ControlRow>
            {copyAiFallback && (
              <p role="status" className="mt-2 text-xs text-ink-secondary">
                Copying is not available in this browser. Select the address above and copy it.
              </p>
            )}
          </div>
        </div>
      </Card>
    </section>
  );
}
