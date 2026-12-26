import { useEffect, useState } from 'react';
import { initFormspecEngine } from '@formspec-org/engine/init-formspec-engine';
import { REPORT_PAGE_TITLE, SITE_ADDRESS, SITE_NAME } from '../../data/siteName';
import type { NextQuestionLink } from '../../types/entities';
import { withGeneralQuestions } from '../../utils/pageNextQuestions';
import { PageToolbar, type PageSearchProps } from '../PageToolbar';
import { AsyncState } from '../ui/AsyncState';
import { Breadcrumb } from '../ui/Breadcrumb';
import { Card } from '../ui/Card';
import { NextQuestions } from '../ui/NextQuestions';
import { ReportForm } from './ReportForm';

/** Answers a reader may want before writing: a date may just not be covered yet. */
const NEXT_QUESTIONS: NextQuestionLink[] = [
  {
    question: 'How far back do the records go?',
    href: '#/sources',
    hint: 'See the dates of each source and what is missing.',
  },
  {
    question: 'What does this word mean?',
    href: '#/glossary',
    hint: 'Look up the terms used on these pages.',
  },
];

type EngineState = 'loading' | 'ready' | 'failed';

/** A form for mistakes and ideas. It needs no account, and what is sent becomes a public GitHub issue. */
export function ReportView({
  from,
  idea = false,
  onGoHome,
  ...search
}: PageSearchProps & { from?: string; idea?: boolean; onGoHome: () => void }) {
  const [engine, setEngine] = useState<EngineState>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let left = false;
    initFormspecEngine().then(
      () => !left && setEngine('ready'),
      (error: unknown) => {
        console.warn('[ReportView] could not start the form:', error);
        if (!left) setEngine('failed');
      }
    );
    return () => {
      left = true;
    };
  }, [attempt]);

  return (
    <div className="pb-16">
      <PageToolbar search={search} relatedLink={{ label: 'About', href: '#/about' }} />
      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-6">
        <div>
          <Breadcrumb
            items={[{ label: 'Home', href: '#/', onClick: onGoHome }, { label: REPORT_PAGE_TITLE }]}
            className="mb-3"
          />
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">{REPORT_PAGE_TITLE}</h1>
          <p data-lead-insight="true" className="mt-2 max-w-3xl text-base sm:text-lg text-ink leading-relaxed">
            Tell us what’s wrong, what’s missing or what you’d like to see. You don’t need an account,
            but anyone can read what you send.
          </p>
        </div>

        <Card as="div" className="max-w-2xl">
          {engine === 'ready' ? (
            <ReportForm page={from ? `${SITE_ADDRESS}${from}` : ''} idea={idea} />
          ) : engine === 'loading' ? (
            <AsyncState kind="loading" subject="the form" variant="cards" rows={3} />
          ) : (
            <AsyncState
              kind="failed"
              subject="the form"
              onRetry={() => {
                setEngine('loading');
                setAttempt((n) => n + 1);
              }}
            />
          )}
        </Card>

        <section className="max-w-2xl space-y-2 text-sm text-ink-secondary leading-relaxed">
          <h2 className="text-base font-semibold text-ink">What happens to your report</h2>
          <p>
            It becomes a public post on GitHub, where the people who work on {SITE_NAME} keep their list
            of things to fix. Anyone can read it. The post holds only what you write in the form, and
            not who you are, so please leave out names, email addresses and other private details.
          </p>
          <p>
            To keep out spam, Cloudflare checks that a person is sending the form. For that it sees
            your internet address and some details about your browser.
          </p>
        </section>

        <NextQuestions questions={withGeneralQuestions(NEXT_QUESTIONS, '#/report')} />
      </main>
    </div>
  );
}
