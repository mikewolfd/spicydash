import { useState } from 'react';
import { Database, ExternalLink, Plug } from 'lucide-react';
import type { LiveDdkIndex } from '../../types/catalog';
import { DDK_CATALOG_WEB_URL, DDK_POINTER_URL } from '../../utils/ddkBridge';
import { formatRowCount } from '../../utils/formatters';
import { Card } from '../ui/Card';
import { ControlRow } from '../ui/ControlRow';
import { CopyButton } from '../ui/CopyButton';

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
      aria-label="Direct data catalog and AI access"
      className="mt-12 sm:mt-14 border-t border-line pt-8 sm:pt-10"
    >
      <Card>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 divide-y lg:divide-y-0 lg:divide-x divide-line-subtle">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-subtle text-ink-secondary">
                <Database className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-editorial font-normal text-xl text-ink">
                  Query the data catalog
                </h2>
                {liveDdkIndex && (
                  <p className="text-xs text-ink-muted tabular-nums">
                    SpicyGov: {liveDdkIndex.tableCount} public tables ·{' '}
                    {formatRowCount(liveDdkIndex.totalRows)} rows
                  </p>
                )}
              </div>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
              Query Parquet tables directly in DuckDB, Polars, or curl with no
              account or API key.
            </p>
            <ControlRow className="mt-4">
              <a
                href={DDK_CATALOG_WEB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={SECONDARY_LINK_CLASS}
              >
                <span>Open data catalog</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </a>
              {liveDdkIndex?.catalogDdkUrl ? (
                <a
                  href={liveDdkIndex.catalogDdkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`SpicyGov catalog.ddk.json (release ${liveDdkIndex.releaseShortId})`}
                  className={SECONDARY_LINK_CLASS}
                >
                  <span>Catalog JSON</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <a
                  href={DDK_POINTER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={SECONDARY_LINK_CLASS}
                >
                  <span>Release pointer</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
              )}
            </ControlRow>
          </div>

          <div className="pt-6 lg:pt-0 lg:pl-8 min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-subtle text-ink-secondary">
                <Plug className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-editorial font-normal text-xl text-ink">
                  Connect to AI (MCP)
                </h2>
                <p className="font-mono text-xs text-ink-muted civic-id-wrap">
                  {AI_CONNECTION_URL}
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
              Connect Claude, ChatGPT, or a local coding agent to inspect
              tables and ask cross-government questions directly — e.g.,{' '}
              <span className="italic text-ink">
                “Which top Medicare drug makers lobbied Congress while FDA rules were under review?”
              </span>
            </p>
            <ControlRow className="mt-4">
              <CopyButton
                text={AI_CONNECTION_URL}
                label="Copy MCP URL"
                copiedLabel="URL copied"
                errorLabel="Copy failed"
                onCopyResult={(ok) => setCopyAiFallback(!ok)}
              />
              <a
                href="https://spicygov.ai/mcp/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-0 sm:h-9 rounded-md px-3 text-sm font-semibold text-link hover:bg-subtle whitespace-nowrap"
              >
                <span>Setup guide</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </a>
            </ControlRow>
            {copyAiFallback && (
              <p role="status" className="mt-2 text-xs text-ink-secondary">
                Clipboard unavailable — select and copy the URL above.
              </p>
            )}
          </div>
        </div>
      </Card>
    </section>
  );
}
