import { ArrowRight } from 'lucide-react';
import { SITE_NAME } from '../../data/siteName';
import type { AskAiStarter } from '../../types/askAi';
import type { NextQuestionLink } from '../../types/entities';
import { AskAiQuestions } from '../ai/AskAiQuestions';

interface NextQuestionsProps {
  /** Questions that a page of this site answers. */
  questions: NextQuestionLink[];
  /** Heading over the links to those pages. */
  heading?: string;
  /** Questions for the reader's own AI app, kept apart from the links. */
  askAi?: readonly AskAiStarter[];
  /** Why to ask an AI app about this kind of page, in place of the words that fit any page. */
  askAiIntro?: string;
  /** Heading over those questions, for a page that already has a section with the usual name. */
  askAiHeading?: string;
  className?: string;
  onSelectQuestion?: (item: NextQuestionLink) => boolean | void;
}

/** The end of a page: questions to ask an AI app, then questions that our own pages answer. */
export function NextQuestions({
  questions,
  heading = `Already answered on ${SITE_NAME}`,
  askAi = [],
  askAiIntro,
  askAiHeading = 'Ask your own questions',
  className = '',
  onSelectQuestion,
}: NextQuestionsProps) {
  const items = questions.slice(0, 3);
  if (items.length === 0 && askAi.length === 0) return null;

  return (
    <div className={`space-y-6 border-t border-line pt-6 ${className}`.trim()}>
      <AskAiQuestions id="ask-your-own-questions" heading={askAiHeading} questions={askAi}>
        {askAiIntro}
      </AskAiQuestions>
      {items.length > 0 && (
        <section
          aria-label={heading}
          data-testid="next-questions"
        >
          <h2 className="text-sm font-semibold text-ink-secondary">
            {heading}
          </h2>
          <ul className={`mt-3 grid grid-cols-1 gap-3 ${
              items.length === 3 ? 'md:grid-cols-3' : items.length === 2 ? 'sm:grid-cols-2' : ''
            }`}>
            {items.map((item) => (
              <li key={`${item.href}-${item.question}`} className="min-w-0">
                <a
                  href={item.href}
                  data-next-question-link="true"
                  onClick={(e) => {
                    if (!onSelectQuestion) return;
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    if (onSelectQuestion(item)) {
                      e.preventDefault();
                    }
                  }}
                  className="group flex h-full min-h-11 items-start justify-between gap-3 rounded-lg border border-line bg-card px-4 py-3 text-left transition-colors hover:border-accent-line hover:bg-subtle"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-link group-hover:underline underline-offset-2 leading-snug">
                      {item.question}
                    </span>
                    {item.hint && (
                      <span className="mt-1 block text-xs text-ink-secondary leading-relaxed">
                        {item.hint}
                      </span>
                    )}
                  </span>
                  <ArrowRight
                    className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-link"
                    aria-hidden="true"
                  />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
