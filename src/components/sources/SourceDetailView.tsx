import { getStableDashboardTitle } from '../../data/dashboardDirectory';
import { SOURCE_LIMITS_REVIEWED } from '../../data/sourceRegistry';
import { useLazyResource } from '../../hooks/useLazyResource';
import type { NextQuestionLink } from '../../types/entities';
import type { SourceDetailPayload, SourceGuide } from '../../types/sources';
import { aiIntroOfSource, aiQuestionsOfSource } from '../../utils/aiQuestions';
import { DDK_CATALOG_WEB_URL } from '../../utils/ddkBridge';
import { formatHumanSourceTableName, formatReadableDate } from '../../utils/homepageFormatting';
import { fetchSourceDetail } from '../../utils/multiCatalogClient';
import { withGeneralQuestions } from '../../utils/pageNextQuestions';
import { buildYearChart, describeSourceLead, describeSpan, findDateGaps } from '../../utils/sourceCoverage';
import { CopyCitation } from '../CopyCitation';
import { ControlRow } from '../ui/ControlRow';
import { ComparisonChartBlock } from '../blocks/ComparisonChartBlock';
import { PageToolbar, type PageSearchProps } from '../PageToolbar';
import { AsyncState } from '../ui/AsyncState';
import { Breadcrumb } from '../ui/Breadcrumb';
import { Card } from '../ui/Card';
import { ExternalLink } from '../ui/ExternalLink';
import { NextQuestions } from '../ui/NextQuestions';
import { PageContents } from '../ui/PageContents';
import { SectionHeader } from '../ui/SectionHeader';
import { ShowTheData } from '../ui/ShowTheData';
import { StatGrid } from '../ui/StatGrid';
import { StatTile } from '../ui/StatTile';
import { GlossaryText } from '../ui/TermDef';

interface SourceDetailViewProps extends PageSearchProps {
  guide: SourceGuide;
  backLabel: string;
  onBack: () => void;
  onGoHome: () => void;
}

function buildQuestions(guide: SourceGuide): NextQuestionLink[] {
  return withGeneralQuestions(
    [
      ...guide.dashboards.map((slug, i) => ({
        question: i === 0 ? 'What do these records show?' : 'What else are these records used for?',
        href: `#/dashboard/${slug}`,
        hint: `Open the dashboard “${getStableDashboardTitle(slug)}”.`,
      })),
      {
        question: 'How do the other sources compare?',
        href: '#/sources',
        hint: 'See which years every source covers.',
      },
    ],
    `#/source/${guide.id}`
  );
}

export function SourceDetailView(props: SourceDetailViewProps) {
  // A new key starts a new load, so one source never shows the figures of another.
  return <SourcePage key={props.guide.id} {...props} />;
}

function SourcePage({ guide, backLabel, onBack, onGoHome, ...search }: SourceDetailViewProps) {
  const detail = useLazyResource(
    true,
    (_refresh, signal) => fetchSourceDetail(guide.id, signal),
    'this source'
  );

  return (
    <div className="pb-16">
      <PageToolbar search={search} back={{ label: backLabel, onBack }} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 sm:pt-7 space-y-8">
        <div>
          <Breadcrumb
            items={[
              { label: 'Home', href: '#/', onClick: onGoHome },
              { label: 'Sources', href: '#/sources' },
              { label: guide.name },
            ]}
            className="mb-2"
          />
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl leading-tight text-ink">
            {guide.name}
          </h1>
          <p className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed">
            <GlossaryText text={`${guide.about} Publisher: ${guide.publisher}.`} />
          </p>
          {guide.officialUrl && (
            <ExternalLink href={guide.officialUrl} className="mt-1 text-sm font-semibold">
              Official site
            </ExternalLink>
          )}
        </div>

        {detail.loading && !detail.data && (
          <AsyncState
            kind={detail.slow ? 'slow' : 'loading'}
            subject="the dates of this source"
            variant="cards"
            rows={3}
          />
        )}

        {detail.error && !detail.data && (
          <AsyncState
            kind="failed"
            subject="this source"
            title="Could not load the figures for this source"
            detail={detail.error}
            retryable={detail.retryable}
            onRetry={detail.retry}
          />
        )}

        {detail.data && <SourceFigures guide={guide} detail={detail.data} />}

        <LimitsCard guide={guide} detail={detail.data} />

        {detail.data && <SourceTables detail={detail.data} />}

        <NextQuestions askAi={aiQuestionsOfSource(guide)} askAiIntro={aiIntroOfSource(guide)} questions={buildQuestions(guide)} />
      </main>
    </div>
  );
}

function SourceFigures({ guide, detail }: { guide: SourceGuide; detail: SourceDetailPayload }) {
  const { coverage, asOf, updatedDate } = detail;
  const chart = buildYearChart(guide, coverage, asOf);
  const firstYear = coverage.years[0]?.year;
  return (
    <>
      <div className="max-w-3xl space-y-2">
        <p data-lead-insight="true" className="text-base sm:text-lg text-ink leading-relaxed">
          <GlossaryText text={describeSourceLead(guide, coverage, asOf)} />
        </p>
        <p className="text-xs text-ink-secondary">
          Source: {formatHumanSourceTableName(guide.records.table)}
          {updatedDate && `. Site data refreshed ${updatedDate}`}
        </p>
        <ControlRow>
          <CopyCitation
            source={{ publisher: guide.publisher, title: guide.name }}
            coverage={
              firstYear !== undefined ? `records from ${describeSpan(coverage)}` : updatedDate ? `site data refreshed ${updatedDate}` : undefined
            }
            title={guide.name}
          />
        </ControlRow>
        {guide.shownOn && (
          <p className="text-sm text-ink">
            {guide.shownOn.text}{' '}
            {guide.shownOn.href && (
              <a href={guide.shownOn.href} className="font-semibold text-link hover:underline underline-offset-2">
                {guide.shownOn.linkText}
              </a>
            )}
          </p>
        )}
      </div>

      <StatGrid>
        {coverage.recordCount !== null && (
          <StatTile label={`${guide.records.plural.charAt(0).toUpperCase()}${guide.records.plural.slice(1)} held`} value={coverage.recordCount.toLocaleString('en-US')} />
        )}
        {firstYear !== undefined && <StatTile label="Earliest year" value={firstYear} />}
        {coverage.newest && (
          <StatTile label="Newest record" value={formatReadableDate(coverage.newest)} />
        )}
        {coverage.publishedOn && (() => {
          const newestMs = coverage.newest ? Date.parse(coverage.newest) : NaN;
          const publishedMs = Date.parse(coverage.publishedOn);
          const isStaleArchive =
            guide.id === 'bankruptcy-dockets' ||
            (Number.isFinite(newestMs) && Number.isFinite(publishedMs) && publishedMs - newestMs > 365 * 86_400_000);
          return isStaleArchive ? (
            <StatTile
              label="Catalog archive uploaded"
              value={formatReadableDate(coverage.publishedOn)}
              sublabel="Upload date of this snapshot only; source records end earlier."
            />
          ) : (
            <StatTile label="Data file published" value={formatReadableDate(coverage.publishedOn)} />
          );
        })()}
        {coverage.newerCopyPublished && (
          <StatTile
            label="This site’s copy"
            value="Newer copy waiting"
            sublabel="This site will show it after its next data refresh."
          />
        )}
      </StatGrid>

      <PageContents />

      {chart && (
        <ComparisonChartBlock
          chart={chart}
          dataDateLabel={updatedDate ? `Site data refreshed ${updatedDate}` : undefined}
        />
      )}
    </>
  );
}

function LimitsCard({ guide, detail }: { guide: SourceGuide; detail: SourceDetailPayload | null }) {
  const dateGaps = detail ? findDateGaps(guide, detail.coverage, detail.asOf) : [];
  return (
    <Card>
      <SectionHeader title="What to keep in mind" subtitle="Known gaps and limits of these records." />
      <ul className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-sm text-ink leading-relaxed">
        {[...dateGaps, ...guide.knownLimits].map((limit) => (
          <li key={limit}><GlossaryText text={limit} /></li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-ink-secondary">
        Limits last reviewed {formatReadableDate(SOURCE_LIMITS_REVIEWED)}.
      </p>
      {guide.primarySources && guide.primarySources.length > 0 && (
        <section aria-labelledby="primary-sources" className="mt-6 max-w-3xl border-t border-line-subtle pt-4">
          <h3 id="primary-sources" className="font-semibold text-ink">Primary sources</h3>
          <ul className="mt-2 space-y-4">
            {guide.primarySources.map(({ label, reference, url, note }) => (
              <li key={url}>
                <ExternalLink href={url}>{label}</ExternalLink>
                <p className="text-xs leading-relaxed text-ink-secondary">{reference}</p>
                {note && <p className="mt-1 text-sm leading-relaxed text-ink">{note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </Card>
  );
}

function SourceTables({ detail }: { detail: SourceDetailPayload }) {
  if (detail.tables.length === 0) return null;
  return (
    <ShowTheData description="The tables from this source, with their size and the catalog’s technical notes.">
      <ul className="divide-y divide-line-subtle">
        {detail.tables.map((table) => (
          <li key={table.tableName} className="py-3 first:pt-0 last:pb-0">
            <div className="text-sm font-semibold text-ink">
              {formatHumanSourceTableName(table.tableName)}
            </div>
            <div className="mt-0.5 text-xs text-ink-secondary break-words">
              <span className="font-mono">{table.tableName}</span> ·{' '}
              <span className="tabular-nums">{table.rowCount.toLocaleString('en-US')}</span> rows
            </div>
            {table.note && (
              <p className="mt-1 max-w-3xl text-xs text-ink-secondary leading-relaxed break-words">
                Catalog note: {table.note}
              </p>
            )}
          </li>
        ))}
      </ul>
      <ExternalLink href={DDK_CATALOG_WEB_URL} className="text-xs font-semibold">
        Open the data catalog
      </ExternalLink>
    </ShowTheData>
  );
}
