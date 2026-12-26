import { useMemo } from 'react';
import { DASHBOARD_GROUPS } from '../../data/dashboardCatalog';
import { getSourceGuide, SOURCE_GUIDES } from '../../data/sourceRegistry';
import { useLazyResource } from '../../hooks/useLazyResource';
import type { NextQuestionLink } from '../../types/entities';
import type { SourcesPayload } from '../../types/sources';
import { GENERAL_AI_QUESTIONS } from '../../utils/aiQuestions';
import { formatReadableDate } from '../../utils/homepageFormatting';
import { fetchSourcesIndex } from '../../utils/multiCatalogClient';
import { withGeneralQuestions } from '../../utils/pageNextQuestions';
import { describeSourcesLead } from '../../utils/sourceCoverage';
import { PageToolbar, type PageSearchProps } from '../PageToolbar';
import { AsyncState } from '../ui/AsyncState';
import { Breadcrumb } from '../ui/Breadcrumb';
import { NextQuestions } from '../ui/NextQuestions';
import { PageContents } from '../ui/PageContents';
import { SourceCoverageMap } from './SourceCoverageMap';

const NEXT_QUESTIONS: NextQuestionLink[] = [
  {
    question: 'How complete are the records of bills in Congress?',
    href: '#/source/congress-bills',
    hint: 'See bills by year and what older ones leave out.',
  },
  {
    question: 'What do these sources show?',
    href: '#/dashboards',
    hint: 'Open the dashboards built on them.',
  },
];

function groupSources(payload: SourcesPayload) {
  const coverageById = new Map(payload.sources.map((source) => [source.id, source]));
  return DASHBOARD_GROUPS.map((group) => ({
    id: group.id,
    title: group.title,
    rows: SOURCE_GUIDES.flatMap((guide) => {
      const coverage = coverageById.get(guide.id);
      return coverage && guide.groupId === group.id ? [{ guide, coverage }] : [];
    }),
  })).filter((group) => group.rows.length > 0);
}

export function SourcesIndexView({
  onGoHome,
  ...search
}: PageSearchProps & { onGoHome: () => void }) {
  const index = useLazyResource(
    true,
    (_refresh, signal) => fetchSourcesIndex(signal),
    'the list of sources'
  );
  const groups = useMemo(() => (index.data ? groupSources(index.data) : []), [index.data]);

  return (
    <div className="pb-16">
      <PageToolbar search={search} relatedLink={{ label: 'All dashboards', href: '#/dashboards' }} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-8">
        <div>
          <Breadcrumb
            items={[{ label: 'Home', href: '#/', onClick: onGoHome }, { label: 'Sources' }]}
            className="mb-3"
          />
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">Sources</h1>
          <p className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed">
            Where the records come from, how far back they go, how recent they are, and what is
            missing.
          </p>
        </div>

        {index.loading && !index.data && (
          <AsyncState
            kind={index.slow ? 'slow' : 'loading'}
            subject="the dates of every source"
            variant="list"
            rows={8}
          />
        )}

        {index.error && !index.data && (
          <AsyncState
            kind="failed"
            subject="the list of sources"
            title="Could not load the sources"
            detail={index.error}
            retryable={index.retryable}
            onRetry={index.retry}
          />
        )}

        {index.data && (
          <>
            <SourcesLead payload={index.data} />
            <PageContents />
            <SourceCoverageMap groups={groups} currentYear={Number(index.data.asOf.slice(0, 4))} />
          </>
        )}

        <NextQuestions askAi={GENERAL_AI_QUESTIONS} questions={withGeneralQuestions(NEXT_QUESTIONS, '#/sources')} />
      </main>
    </div>
  );
}

/** The main finding in words, worked out from the dates drawn below it. */
function SourcesLead({ payload }: { payload: SourcesPayload }) {
  const lead = describeSourcesLead(
    payload.sources,
    (id) => getSourceGuide(id)?.name ?? id,
    payload.asOf
  );
  return (
    <div className="max-w-3xl space-y-2">
      {lead && (
        <p data-lead-insight="true" className="text-base sm:text-lg text-ink leading-relaxed">
          {lead}
        </p>
      )}
      <p className="text-xs text-ink-secondary leading-relaxed">
        Worked out from the dates on the records themselves
        {payload.updatedDate && `, in the data catalog of ${payload.updatedDate}`}. Checked{' '}
        {formatReadableDate(payload.asOf)}. These are the main sources, not every table in the
        catalog.
      </p>
    </div>
  );
}
