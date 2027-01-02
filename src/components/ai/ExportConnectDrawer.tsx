import { useEffect, useId, useState } from 'react';
import { Download, X } from 'lucide-react';
import { AI_GUIDE_HREF } from '../../config/siteLinks';
import { AI_CATALOG_URL, DDK_DATA_ORIGIN } from '../../config/catalogUrls';
import { SITE_NAME } from '../../data/siteName';
import type { AskAiStarter } from '../../types/askAi';
import {
  buildBriefFilename,
  buildVerifiedBriefMarkdown,
  type VerifiedBriefInput,
} from '../../utils/briefMarkdown';
import { triggerFileDownload } from '../../utils/downloadFile';
import { Modal } from '../Modal';
import { CopyButton } from '../ui/CopyButton';
import { AiAppList, ConnectAiSteps } from './AiAppGuide';
import { AskAiPrompt } from './AskAiPrompt';

type DrawerTab = 'brief' | 'sql' | 'agent';

export interface ExportConnectDrawerProps {
  onClose: () => void;
  starter?: AskAiStarter;
  briefContext?: VerifiedBriefInput;
  onExportCsv?: () => void;
  initialTab?: DrawerTab;
}

const DEFAULT_DUCKDB_SQL = `-- Query any GovData Atlas Parquet table directly in DuckDB (zero login)
DESCRIBE SELECT * FROM '${DDK_DATA_ORIGIN}congress_bills.parquet';

SELECT congress, bill_type, bill_number, title
FROM '${DDK_DATA_ORIGIN}congress_bills.parquet'
LIMIT 20;`;

/**
 * Firewall-safe 3-tab Export & Connect drawer:
 * 1. Verified Brief (.md + .csv) — default, zero IT/domain-allowlist setup
 * 2. SQL / DuckDB / Parquet — direct Parquet URLs + copy-paste SQL
 * 3. Connect Your AI Agent — prompt/MCP setup with allowlist requirements stated up front
 */
export function ExportConnectDrawer({
  onClose,
  starter,
  briefContext,
  onExportCsv,
  initialTab = 'brief',
}: ExportConnectDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>(initialTab);
  const headingId = useId();
  const descId = useId();
  const briefId = useId();
  const sqlId = useId();

  useEffect(() => {
    const closeOnRoute = () => onClose();
    window.addEventListener('hashchange', closeOnRoute);
    window.addEventListener('popstate', closeOnRoute);
    return () => {
      window.removeEventListener('hashchange', closeOnRoute);
      window.removeEventListener('popstate', closeOnRoute);
    };
  }, [onClose]);

  const title = briefContext?.title ?? starter?.heading ?? `${SITE_NAME} Brief`;
  const pageUrl = briefContext?.pageUrl ?? (typeof window !== 'undefined' ? window.location.href : undefined);
  const briefMarkdown = buildVerifiedBriefMarkdown({
    title,
    pageUrl,
    updatedDate: briefContext?.updatedDate,
    summary: briefContext?.summary,
    question: starter?.question ?? briefContext?.question,
    caveats: briefContext?.caveats,
    citations: briefContext?.citations,
    tables: briefContext?.tables,
    reproduceSql: briefContext?.reproduceSql,
  });

  const sqlText = briefContext?.reproduceSql?.trim()
    ? briefContext.reproduceSql.trim()
    : briefContext?.tables?.length
      ? briefContext.tables
          .slice(0, 3)
          .map((t) => {
            const loc = t.parquetUrl?.trim() || `${DDK_DATA_ORIGIN}${t.name}.parquet`;
            return `-- ${t.role || t.name}\nSELECT * FROM '${loc}' LIMIT 20;`;
          })
          .join('\n\n')
      : DEFAULT_DUCKDB_SQL;

  const tabs: { id: DrawerTab; label: string }[] = [
    { id: 'brief', label: 'Verified brief' },
    { id: 'sql', label: 'SQL & Parquet' },
    { id: 'agent', label: 'Connect AI agent' },
  ];

  return (
    <Modal titleId={headingId} descriptionId={descId} onClose={onClose}>
      <div className="w-full max-w-2xl max-h-full overflow-y-auto rounded-lg border border-line bg-paper shadow-sm">
        <div className="flex items-start justify-between gap-4 border-b border-line bg-card px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id={headingId} className="font-editorial font-normal text-2xl text-ink">
              Export &amp; Connect
            </h2>
            <p id={descId} className="mt-1 text-sm text-ink-secondary">
              Download a citation-backed brief with zero IT setup, query Parquet directly in DuckDB,
              or connect an AI agent.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Export and connect options"
          className="flex border-b border-line bg-subtle px-5 sm:px-6 gap-1 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-11 shrink-0 border-b-2 px-3 text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  selected
                    ? 'border-accent-line text-link bg-paper'
                    : 'border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="space-y-5 px-5 py-5 sm:px-6">
          {activeTab === 'brief' && (
            <div role="tabpanel" aria-label="Verified brief" className="space-y-4">
              <p className="text-sm leading-relaxed text-ink-secondary">
                No external domain allowlisting or installs needed. Copy or download this self-contained
                brief (dates, caveats, and official .gov citations) to drop into enterprise Copilot,
                Claude, ChatGPT, or email.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <CopyButton text={briefMarkdown} label="Copy brief (.md)" copiedLabel="Brief copied" />
                <button
                  type="button"
                  onClick={() =>
                    triggerFileDownload(
                      briefMarkdown,
                      buildBriefFilename(title),
                      'text/markdown;charset=utf-8'
                    )
                  }
                  className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center gap-1.5 rounded-md border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink hover:border-accent-line hover:bg-subtle cursor-pointer"
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Download .md</span>
                </button>
                {onExportCsv && (
                  <button
                    type="button"
                    onClick={onExportCsv}
                    className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center gap-1.5 rounded-md border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink hover:border-accent-line hover:bg-subtle cursor-pointer"
                  >
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Download .csv</span>
                  </button>
                )}
              </div>
              <div>
                <label htmlFor={briefId} className="text-xs font-semibold text-ink-secondary">
                  Preview (Markdown)
                </label>
                <textarea
                  id={briefId}
                  readOnly
                  rows={10}
                  value={briefMarkdown}
                  onFocus={(e) => e.currentTarget.select()}
                  className="mt-1.5 w-full rounded-md border border-line-strong bg-card px-3 py-2 font-mono text-xs leading-relaxed text-ink focus:border-accent-line"
                />
              </div>
            </div>
          )}

          {activeTab === 'sql' && (
            <div role="tabpanel" aria-label="SQL and Parquet" className="space-y-4">
              <p className="text-sm leading-relaxed text-ink-secondary">
                Query open Parquet files directly with DuckDB, Polars, or Python — no account or API
                key required. Full table catalog JSON:{' '}
                <code className="font-mono text-xs civic-id-wrap text-ink">{AI_CATALOG_URL}</code>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <CopyButton text={sqlText} label="Copy DuckDB SQL" copiedLabel="SQL copied" />
              </div>
              <div>
                <label htmlFor={sqlId} className="text-xs font-semibold text-ink-secondary">
                  DuckDB SQL
                </label>
                <textarea
                  id={sqlId}
                  readOnly
                  rows={9}
                  value={sqlText}
                  onFocus={(e) => e.currentTarget.select()}
                  className="mt-1.5 w-full rounded-md border border-line-strong bg-card px-3 py-2 font-mono text-xs leading-relaxed text-ink focus:border-accent-line"
                />
              </div>
            </div>
          )}

          {activeTab === 'agent' && (
            <div role="tabpanel" aria-label="Connect AI agent" className="space-y-5">
              <section className="rounded-md border border-warn-line bg-warn-bg px-4 py-3 text-sm text-warn-ink">
                <strong className="font-semibold">IT / plan requirements:</strong> Running this
                prompt live requires an AI app with outbound network access to{' '}
                {SITE_NAME} data hosts (e.g., Claude Code, Codex, paid Claude with allowed websites,
                or ChatGPT Work mode). On locked-down government or enterprise laptops, use the{' '}
                <button
                  type="button"
                  onClick={() => setActiveTab('brief')}
                  className="font-semibold underline underline-offset-2 cursor-pointer"
                >
                  Verified brief
                </button>{' '}
                tab instead.
              </section>
              <AskAiPrompt starter={starter} />
              <section>
                <h3 className="mb-2 text-sm font-semibold text-ink">Which apps can do this</h3>
                <AiAppList />
              </section>
              <p className="text-sm leading-relaxed text-ink-secondary">
                AI can be wrong and still sound sure. Look up the main figures on this site before
                you repeat them.{' '}
                <a href={AI_GUIDE_HREF} onClick={onClose} className="font-medium text-link underline underline-offset-2">
                  Read the AI guide
                </a>
              </p>
              <ConnectAiSteps />
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
