import { useId, useState } from 'react';
import { AI_EXAMPLE_QUESTIONS, buildAskAiPrompt } from '../../utils/aiPromptBuilder';
import type { AskAiStarter } from '../../types/askAi';
import { ChipRow } from '../ui/ChipRow';
import { CopyButton } from '../ui/CopyButton';
import { FilterChip } from '../ui/FilterChip';

const FIELD_CLASS =
  'mt-1.5 w-full rounded-md border border-line-strong bg-card px-3 py-2 text-ink focus:border-accent-line';

/** Writes one prompt around the reader's question. The window and the About page both use it. */
export function AskAiPrompt({ starter }: { starter?: AskAiStarter }) {
  const [question, setQuestion] = useState(starter?.question ?? '');
  const [copyResult, setCopyResult] = useState<'copied' | 'failed' | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const questionId = useId();
  const promptId = useId();
  const prompt = buildAskAiPrompt(question);

  const changeQuestion = (next: string) => {
    setQuestion(next);
    setCopyResult(null);
  };

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={questionId} className="text-sm font-semibold text-ink">
          Your question
        </label>
        <textarea
          id={questionId}
          rows={starter ? 6 : 3}
          value={question}
          onChange={(event) => changeQuestion(event.target.value)}
          className={`${FIELD_CLASS} text-base sm:text-sm`}
        />
        {starter ? (
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            {starter.note ?? 'Change the question if you like. The extra sentences help your AI app find the right records.'}
          </p>
        ) : (
          <>
            <p className="mt-2 text-xs text-ink-secondary">Or start with an example:</p>
            <ChipRow label="Example questions" className="mt-1">
              {AI_EXAMPLE_QUESTIONS.map((example) => (
                <FilterChip
                  key={example.label}
                  label={example.label}
                  selected={question === example.question}
                  onClick={() => changeQuestion(example.question)}
                />
              ))}
            </ChipRow>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <CopyButton
          text={prompt}
          label="Copy prompt"
          copiedLabel="Prompt copied"
          onCopyResult={(ok) => {
            setCopyResult(ok ? 'copied' : 'failed');
            if (!ok) setShowPrompt(true);
          }}
        />
        <button
          type="button"
          aria-expanded={showPrompt}
          onClick={() => setShowPrompt((shown) => !shown)}
          className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center rounded-md px-3 text-sm font-semibold text-link hover:bg-subtle cursor-pointer"
        >
          {showPrompt ? 'Hide the prompt' : 'Read the prompt first'}
        </button>
      </div>

      <p role="status" className="min-h-5 text-sm text-ink">
        {copyResult === 'copied' &&
          (question.trim()
            ? 'Now open your AI app, paste, and send.'
            : 'Now open your AI app and paste. Type your question at the end, then send.')}
        {copyResult === 'failed' && 'This browser blocked copying. Select the prompt below and copy it.'}
      </p>

      <p className="text-sm leading-relaxed text-ink-secondary">
        You can ask follow-up questions in the same chat. For a new subject, or if the app starts
        using other websites, start a new chat with a new prompt from here. Leave out private details,
        such as your address or health.
      </p>

      {showPrompt && (
        <div>
          <label htmlFor={promptId} className="text-sm font-semibold text-ink">
            Prompt
          </label>
          <textarea
            id={promptId}
            readOnly
            rows={10}
            value={prompt}
            onFocus={(event) => event.currentTarget.select()}
            className={`${FIELD_CLASS} font-mono text-xs leading-relaxed`}
          />
        </div>
      )}
    </div>
  );
}
