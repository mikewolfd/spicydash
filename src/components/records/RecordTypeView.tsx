import { Search } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { getCapitalizedRecordTypeLabel, getRecordTypeLabel } from '../../data/recordTypeLabels';
import { useLazyResource } from '../../hooks/useLazyResource';
import type { EntityArchetypeId } from '../../types/navigation';
import type { ListedRecord, RecordList } from '../../types/recordLists';
import { aiQuestionsOfRecordType } from '../../utils/aiQuestions';
import { buildDestinationHref } from '../../utils/destinationModel';
import { fetchRecordList } from '../../utils/multiCatalogClient';
import { findRecordPage } from '../../utils/officialRecordLinks';
import { withGeneralQuestions } from '../../utils/pageNextQuestions';
import { GENERAL_QUESTIONS } from '../../utils/recordQuestionCatalog';
import { normalizeSearchText } from '../../utils/searchMatching';
import { PageToolbar, type PageSearchProps } from '../PageToolbar';
import { AsyncState } from '../ui/AsyncState';
import { Breadcrumb } from '../ui/Breadcrumb';
import { TextInput } from '../ui/ControlRow';
import { NextQuestions } from '../ui/NextQuestions';
import { ShowMore } from '../ui/ShowMore';
import { TitleText } from '../ui/TitleText';

const SHOWN_AT_FIRST = 25;
const LINK = 'text-link underline-offset-2 hover:underline';

function describeList({ order, records, total, hasMore }: RecordList, plural: string): string {
  const listed = records.length.toLocaleString('en-US');
  if (hasMore) return `This list holds ${listed} ${plural}, and there are more. ${order}.`;
  return total ? `${listed} of ${total.toLocaleString('en-US')} ${plural}. ${order}.` : `${listed} ${plural}. ${order}.`;
}

function matchesWords(record: ListedRecord, words: readonly string[]): boolean {
  const text = normalizeSearchText(`${record.title} ${record.detail} ${record.key}`);
  const whole = ` ${text} `;
  // "H.R. 1" is one bill, not every bill with a 1 in its number.
  return words.every((word) => (/^\d+$/.test(word) ? whole.includes(` ${word} `) : text.includes(word)));
}

/** The page of a whole record type: its newest or best-known records, and a way to open any other. */
export function RecordTypeView({
  archetype,
  onGoHome,
  ...search
}: PageSearchProps & { archetype: EntityArchetypeId; onGoHome: () => void }) {
  const heading = getCapitalizedRecordTypeLabel(archetype, 2);
  const plural = getRecordTypeLabel(archetype, 2);
  const list = useLazyResource(true, (_refresh, signal) => fetchRecordList(archetype, signal), `the list of ${plural}`);

  return (
    <div className="pb-16">
      <PageToolbar search={search} relatedLink={{ label: 'All dashboards', href: '#/dashboards' }} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-8">
        <div>
          <Breadcrumb items={[{ label: 'Home', href: '#/', onClick: onGoHome }, { label: heading }]} className="mb-3" />
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">{heading}</h1>
          {list.data && <p className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed">{describeList(list.data, plural)}</p>}
        </div>

        {list.loading && !list.data && <AsyncState kind={list.slow ? 'slow' : 'loading'} subject={plural} variant="list" rows={8} />}

        {list.error && !list.data && (
          <AsyncState
            kind="failed"
            subject={plural}
            title={`Could not load the list of ${plural}`}
            detail={list.error}
            retryable={list.retryable}
            onRetry={list.retry}
          />
        )}

        {!list.loading && !list.error && !list.data && (
          <p className="max-w-3xl text-base text-ink-secondary leading-relaxed">
            We have no list of {plural} to browse yet. You can still find one by its name or number.
          </p>
        )}

        {!list.loading && !list.error && (
          <RecordFinder archetype={archetype} records={list.data?.records ?? []} isWhole={Boolean(list.data) && !list.data?.total && !list.data?.hasMore} />
        )}

        <NextQuestions askAi={aiQuestionsOfRecordType(archetype)} questions={withGeneralQuestions([GENERAL_QUESTIONS[archetype]], `#/records/${archetype}`)} />
      </main>
    </div>
  );
}

function RecordFinder({ archetype, records, isWhole }: { archetype: EntityArchetypeId; records: ListedRecord[]; isWhole: boolean }) {
  const inputId = useId();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(SHOWN_AT_FIRST);
  const plural = getRecordTypeLabel(archetype, 2);
  const typed = query.trim();
  const found = useMemo(() => {
    const words = normalizeSearchText(typed).split(' ').filter(Boolean);
    return words.length > 0 ? records.filter((record) => matchesWords(record, words)) : records;
  }, [records, typed]);
  // The search of the whole site names only the best-known people and organizations.
  const isInEntityNames = /^(?:person|org):/.test(records[0]?.key ?? '');
  const byNumber = typed ? findRecordPage(typed) : undefined;

  return (
    <section aria-label={`Find ${plural}`} className="max-w-3xl">
      <label htmlFor={inputId} className="block text-sm font-semibold text-ink">
        Find one by name or official number
      </label>
      <div className="relative mt-2">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary" />
        <TextInput
          id={inputId}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShown(SHOWN_AT_FIRST);
          }}
          autoComplete="off"
          className="w-full pl-9"
        />
      </div>

      {typed && (
        <p role="status" className="mt-3 text-sm text-ink-secondary">
          {byNumber ? (
            <a href={buildDestinationHref(byNumber)} className={LINK}>
              Open {typed}
            </a>
          ) : (
            <>
              {found.length === 0 ? 'None' : found.length.toLocaleString('en-US')} on this list.{' '}
              {!isWhole && (
                <a href={`#/search?q=${encodeURIComponent(typed)}`} className={LINK}>
                  Search the whole site for “{typed}”
                </a>
              )}
              {!isWhole && isInEntityNames && (
                <>
                  {' '}or{' '}
                  <a href="#/entities" className={LINK}>
                    search the names of all people and organizations
                  </a>
                </>
              )}
            </>
          )}
        </p>
      )}

      {found.length > 0 && (
        <ul id={listId} className="mt-4 divide-y divide-line border-y border-line">
          {found.slice(0, shown).map((record) => (
            <li key={record.key}>
              <a href={buildDestinationHref({ kind: 'archetype', archetype, key: record.key })} className="group block py-3 hover:bg-subtle">
                <span className="block text-base font-medium text-link underline-offset-2 group-hover:underline"><TitleText text={record.title} /></span>
                {record.detail && <span className="mt-0.5 line-clamp-2 text-sm text-ink-secondary">{record.detail}</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
      <ShowMore
        listId={listId}
        shown={Math.min(shown, found.length)}
        total={found.length}
        initial={SHOWN_AT_FIRST}
        step={SHOWN_AT_FIRST}
        noun={['record', 'records']}
        onChange={setShown}
        className="mt-3"
      />
    </section>
  );
}
