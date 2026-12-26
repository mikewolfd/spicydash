import { useMemo, useState } from 'react';
import { GLOSSARY_ENTRIES } from '../data/glossaryTerms';
import type { GlossaryEntry } from '../types/glossary';
import type { NextQuestionLink } from '../types/entities';
import { GENERAL_AI_QUESTIONS } from '../utils/aiQuestions';
import { withGeneralQuestions } from '../utils/pageNextQuestions';
import { PageToolbar, type PageSearchProps } from './PageToolbar';
import { Breadcrumb } from './ui/Breadcrumb';
import { NextQuestions } from './ui/NextQuestions';
import { PageContents } from './ui/PageContents';

const NEXT_QUESTIONS: NextQuestionLink[] = [
  {
    question: 'Where do the records come from?',
    href: '#/sources',
    hint: 'See what each source holds and what is missing.',
  },
];

const ENTRIES_BY_NAME = [...GLOSSARY_ENTRIES].sort((a, b) =>
  a.term.localeCompare(b.term, 'en', { numeric: true })
);

function matchesFilter({ term, expansion, definition, forms }: GlossaryEntry, filter: string): boolean {
  return [term, expansion, definition, ...(forms ?? [])].some((text) => text?.toLowerCase().includes(filter));
}

function groupByLetter(entries: readonly GlossaryEntry[]): [letter: string, entries: GlossaryEntry[]][] {
  const groups = new Map<string, GlossaryEntry[]>();
  for (const entry of entries) {
    const first = entry.term.charAt(0).toUpperCase();
    const letter = /[A-Z]/.test(first) ? first : '0–9';
    groups.set(letter, [...(groups.get(letter) ?? []), entry]);
  }
  return [...groups];
}

/** Every term the site explains in place, on one page. */
export function GlossaryView({ onGoHome, ...search }: PageSearchProps & { onGoHome: () => void }) {
  const [filter, setFilter] = useState('');
  const shown = useMemo(() => {
    const wanted = filter.trim().toLowerCase();
    return wanted ? ENTRIES_BY_NAME.filter((entry) => matchesFilter(entry, wanted)) : ENTRIES_BY_NAME;
  }, [filter]);

  return (
    <div className="pb-16">
      <PageToolbar search={search} relatedLink={{ label: 'All sources', href: '#/sources' }} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-8">
        <div>
          <Breadcrumb
            items={[{ label: 'Home', href: '#/', onClick: onGoHome }, { label: 'Glossary' }]}
            className="mb-3"
          />
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">Glossary</h1>
          <p data-lead-insight="true" className="mt-2 max-w-3xl text-base sm:text-lg text-ink leading-relaxed">
            What the terms on this site mean. On other pages, a dotted line under a word means you
            can point at it or tap it to read the same explanation.
          </p>
        </div>

        <div className="max-w-3xl">
          <label htmlFor="glossary-filter" className="block text-sm font-semibold text-ink">
            Find a term
          </label>
          <input
            id="glossary-filter"
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="mt-1.5 h-11 w-full max-w-md rounded-md border border-line-strong bg-card px-3 text-base sm:text-sm text-ink"
          />
          <p role="status" className="mt-2 text-xs text-ink-secondary">
            {shown.length === 0
              ? 'No term matches. Try a shorter word.'
              : `${shown.length} ${shown.length === 1 ? 'term' : 'terms'}`}
          </p>
          <div className="mt-4 space-y-6">
            <PageContents />
            {groupByLetter(shown).map(([letter, entries]) => (
              <section key={letter} aria-label={`Terms under ${letter}`}>
                <h2 className="font-editorial font-normal text-xl text-ink">{letter}</h2>
                <dl className="mt-2 divide-y divide-line-subtle border-t border-line-subtle">
                  {entries.map((entry) => (
                    <div key={entry.term} className="py-3">
                      <dt className="text-sm sm:text-base font-semibold text-ink">
                        {entry.expansion ? `${entry.term}: ${entry.expansion}` : entry.term}
                      </dt>
                      <dd className="mt-1 text-sm leading-relaxed text-ink-secondary">{entry.definition}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>

        <NextQuestions askAi={GENERAL_AI_QUESTIONS} questions={withGeneralQuestions(NEXT_QUESTIONS, '#/glossary')} />
      </main>
    </div>
  );
}
