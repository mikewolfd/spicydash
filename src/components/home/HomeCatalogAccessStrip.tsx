import { useState } from 'react';
import { Database, ExternalLink, Plug } from 'lucide-react';
import type { LiveDdkIndex } from '../../types/catalog';
import { DDK_CATALOG_WEB_URL, DDK_POINTER_URL } from '../../utils/ddkBridge';
import { formatRowCount } from '../../utils/formatters';
import { CopyButton } from '../ui/CopyButton';

const AI_CONNECTION_URL = 'https://spicygov.ai/mcp';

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
      className="mt-12 sm:mt-14 border-t border-[#dfe5dc] pt-8 sm:pt-10"
    >
      <div className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 divide-y lg:divide-y-0 lg:divide-x divide-[#edf1eb]">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#e9f1ea] text-[#245c3a]">
                <Database className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-editorial font-normal text-xl text-[#1a211d]">
                  Query the data catalog
                </h2>
                {liveDdkIndex && (
                  <p className="font-mono text-xs text-[#596a5f] tabular-nums">
                    SpicyGov: {liveDdkIndex.tableCount} public tables ·{' '}
                    {formatRowCount(liveDdkIndex.totalRows)} rows
                  </p>
                )}
              </div>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4f6055]">
              Query Parquet tables directly in DuckDB, Polars, or curl with no
              account or API key.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <a
                href={DDK_CATALOG_WEB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#245c3a] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1b472c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2"
              >
                <span>Open data catalog</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              {liveDdkIndex?.catalogDdkUrl ? (
                <a
                  href={liveDdkIndex.catalogDdkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`SpicyGov catalog.ddk.json (release ${liveDdkIndex.releaseShortId})`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 font-mono text-xs font-medium text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
                >
                  <span>Catalog JSON</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              ) : (
                <a
                  href={DDK_POINTER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 font-mono text-xs font-medium text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
                >
                  <span>Release pointer</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>

          <div className="pt-6 lg:pt-0 lg:pl-8 min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#e9f1ea] text-[#245c3a]">
                <Plug className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-editorial font-normal text-xl text-[#1a211d]">
                  Connect to AI (MCP)
                </h2>
                <p className="font-mono text-xs text-muted break-all">
                  {AI_CONNECTION_URL}
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4f6055]">
              Connect Claude, ChatGPT, or a local coding agent to inspect
              tables and ask cross-government questions directly — e.g.,{' '}
              <span className="italic text-[#1a211d]">
                “Which top Medicare drug makers lobbied Congress while FDA rules were under review?”
              </span>
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <CopyButton
                text={AI_CONNECTION_URL}
                label="Copy MCP URL"
                copiedLabel="URL copied"
                errorLabel="Copy failed"
                onCopyResult={(ok) => setCopyAiFallback(!ok)}
                className="px-3.5 py-2"
              />
              <a
                href="https://spicygov.ai/mcp/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-semibold text-[#245c3a] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
              >
                <span>Setup guide</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              {copyAiFallback && (
                <span role="status" className="text-xs text-[#4f6055]">
                  Clipboard unavailable — select and copy the URL above.
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
