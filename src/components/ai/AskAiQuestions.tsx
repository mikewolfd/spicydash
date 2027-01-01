import type { ReactNode } from 'react';
import { AI_GUIDE_HREF } from '../../config/siteLinks';
import { SITE_NAME } from '../../data/siteName';
import type { AskAiStarter } from '../../types/askAi';
import { AskAiButton } from './AskAiButton';

const QUESTION_CLASS =
  'flex h-full w-full min-h-11 items-start rounded-lg border border-line-strong bg-card px-4 py-3 text-left text-sm font-semibold leading-snug text-ink transition-colors hover:border-accent-line hover:bg-subtle cursor-pointer';

interface AskAiQuestionsProps {
  id: string;
  heading: string;
  /** What the reader gains by asking, in place of the words that fit any page. */
  children?: ReactNode;
  questions: readonly AskAiStarter[];
}

/** The questions as buttons, for a section that has its own heading and introduction. */
export function AskAiQuestionList({ questions, className = '' }: { questions: readonly AskAiStarter[]; className?: string }) {
  return (
    <ul className={`grid grid-cols-1 gap-3 ${questions.length === 2 ? 'sm:grid-cols-2' : 'md:grid-cols-3'} ${className}`.trim()}>
      {questions.map((starter) => (
        <li key={starter.label} className="min-w-0">
          <AskAiButton label={starter.label} starter={starter} className={QUESTION_CLASS} />
        </li>
      ))}
    </ul>
  );
}

/** Questions for the reader's own AI app. Each opens the prompt window with the question written out. */
export function AskAiQuestions({ id, heading, children, questions }: AskAiQuestionsProps) {
  if (questions.length === 0) return null;
  return (
    <section aria-labelledby={id} data-testid="ask-ai-questions">
      <h2 id={id} className="font-editorial text-2xl font-semibold text-ink">
        {heading}
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary">
        {children ?? 'The data can answer far more than any one page shows. Use your AI app to explore it.'}{' '}
        Pick a question to get started, and we write the prompt for you.{' '}
        <a href={AI_GUIDE_HREF} className="font-medium text-link underline underline-offset-2">
          How to use AI with {SITE_NAME}
        </a>
      </p>
      <AskAiQuestionList questions={questions} className="mt-3" />
    </section>
  );
}
