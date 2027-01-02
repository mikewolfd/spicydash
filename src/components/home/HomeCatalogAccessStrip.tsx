import { AI_GUIDE_HREF } from '../../config/siteLinks';
import { Database, Download } from 'lucide-react';
import { SITE_NAME } from '../../data/siteName';
import type { FederationGraphPayload, LiveDdkIndex } from '../../types/catalog';
import { useConnectionCount } from '../../hooks/useConnectionCount';
import { formatCatalogCounts } from '../../utils/catalogCounts';
import { DDK_CATALOG_WEB_URL, DDK_POINTER_URL } from '../../utils/ddkBridge';
import { formatRowCount } from '../../utils/formatters';
import { HOME_AI_QUESTIONS } from '../../utils/aiQuestions';
import { AskAiQuestionList } from '../ai/AskAiQuestions';
import { ExportConnectButton } from '../ai/ExportConnectButton';
import { Card } from '../ui/Card';
import { ControlRow } from '../ui/ControlRow';
import { ExternalLink } from '../ui/ExternalLink';

const SECONDARY_LINK_CLASS =
  'inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-0 sm:h-9 rounded-md border border-line-strong bg-card px-3.5 font-sans text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle whitespace-nowrap';

interface HomeCatalogAccessStripProps {
  liveDdkIndex: LiveDdkIndex | null;
  federationGraph?: FederationGraphPayload | null;
}

export function HomeCatalogAccessStrip({
  liveDdkIndex,
  federationGraph = null,
}: HomeCatalogAccessStripProps) {
  const connectionCount = useConnectionCount();
  return (
    <section
      id="ask-your-own"
      aria-labelledby="data-access-heading"
      className="mt-12 sm:mt-14 border-t border-line pt-8 sm:pt-10"
    >
      <h2
        id="data-access-heading"
        className="font-editorial font-normal text-2xl sm:text-3xl text-ink"
      >
        Ask your own questions
      </h2>
      <p className="mt-1 mb-5 text-sm text-ink-secondary">
        The same public records, from Medicare drug spending to foreign aid, can answer many more
        questions. {connectionCount && (
          <>
            {SITE_NAME} also has{' '}
            <a href="#/entities" className="font-medium text-link underline underline-offset-2">
              {connectionCount} connections
            </a>{' '}
            between people, companies and agencies.{' '}
          </>
        )}
        Download a citation-backed brief, query Parquet directly, or pick a starter question below.
      </p>
      <AskAiQuestionList questions={HOME_AI_QUESTIONS} className="mb-5" />
      <Card>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 divide-y lg:divide-y-0 lg:divide-x divide-line-subtle">
          <div className="min-w-0 pb-6 lg:pb-0">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-subtle text-ink-secondary">
                <Download className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="font-editorial font-normal text-xl text-ink">
                  Export &amp; connect
                </h3>
                <p className="text-xs text-ink-muted">Works behind strict office firewalls</p>
              </div>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
              Copy or download a Markdown brief with dates, caveats, and official .gov links — or
              switch to DuckDB SQL or AI agent setup when you need live queries.
            </p>
            <ControlRow className="mt-4">
              <ExportConnectButton
                label="Export & Connect"
                className={`${SECONDARY_LINK_CLASS} cursor-pointer`}
              />
              <a
                href={AI_GUIDE_HREF}
                className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center px-2 text-sm font-semibold text-link underline-offset-2 hover:underline"
              >
                Read the AI guide
              </a>
            </ControlRow>
          </div>

          <div className="lg:pl-8 min-w-0">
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
                    ? `${formatCatalogCounts({ liveDdkIndex, federationGraph })} · ${formatRowCount(liveDdkIndex.totalRows)} rows`
                    : federationGraph
                      ? formatCatalogCounts({ liveDdkIndex: null, federationGraph })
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
        </div>
      </Card>
    </section>
  );
}
