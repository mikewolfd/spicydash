import type { RefObject } from 'react';
import { Check, Copy, ExternalLink, RotateCcw } from 'lucide-react';
import {
  DEFAULT_AI_QUESTION,
  FEDERATION_POINTER_URL,
} from '../../utils/aiPromptBuilder';

const AI_QUESTION_PRESETS = [
  {
    label: 'Lobbying vs. OIRA rules',
    text: 'Compare quarterly healthcare lobbying spending against pending HHS and FDA rules under OIRA review.',
  },
  {
    label: 'Revolving-door officials',
    text: 'Find former federal agency officials who later registered as lobbyists or testified before Congress on related agencies.',
  },
  {
    label: 'Medicare drugs & contracts',
    text: 'List the top 15 Medicare Part D drugs by spending alongside their manufacturers’ lobbying and federal contract totals.',
  },
];

export interface BuildWithAiPromptControlsProps {
  questionId: string;
  question: string;
  onChangeQuestion: (val: string) => void;
  questionInputRef: RefObject<HTMLTextAreaElement | null>;
  manualPromptRef: RefObject<HTMLTextAreaElement | null>;
  catalogUrl: string;
  hasResolvedCatalogJson: boolean;
  releaseShortId?: string;
  promptText: string;
  copiedPrompt: boolean;
  copiedCatalog: boolean;
  showManualCopy: boolean;
  statusMessage: string;
  onCopyPrompt: () => void;
  onCopyCatalogLink: () => void;
  onToggleManualCopy: () => void;
}

export function BuildWithAiPromptControls({
  questionId,
  question,
  onChangeQuestion,
  questionInputRef,
  manualPromptRef,
  catalogUrl,
  hasResolvedCatalogJson,
  releaseShortId,
  promptText,
  copiedPrompt,
  copiedCatalog,
  showManualCopy,
  statusMessage,
  onCopyPrompt,
  onCopyCatalogLink,
  onToggleManualCopy,
}: BuildWithAiPromptControlsProps) {
  const isEdited = question.trim() !== DEFAULT_AI_QUESTION;

  return (
    <div className="space-y-4 px-5 py-4 sm:px-6 sm:py-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={questionId}
            className="text-xs font-semibold text-[#1a211d]"
          >
            Question to explore
          </label>
          {isEdited && (
            <button
              type="button"
              onClick={() => onChangeQuestion(DEFAULT_AI_QUESTION)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#245c3a] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-xs cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset example</span>
            </button>
          )}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {AI_QUESTION_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onChangeQuestion(preset.text)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                question.trim() === preset.text
                  ? 'border-[#245c3a] bg-[#e9f1ea] text-[#1d4c30]'
                  : 'border-[#dfe5dc] bg-white text-[#4f6055] hover:border-[#9eb3a1] hover:text-[#1a211d]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <textarea
          ref={questionInputRef}
          id={questionId}
          rows={2}
          value={question}
          onChange={(e) => onChangeQuestion(e.target.value)}
          className="mt-2 w-full rounded-lg border border-input-border bg-white px-3 py-2 text-sm text-[#1a211d] placeholder:text-muted focus:border-[#245c3a] focus:outline-none focus:ring-2 focus:ring-[#245c3a]/25"
        />
      </div>

      <div className="rounded-lg border border-[#dfe5dc] bg-white px-3.5 py-2.5 text-xs text-[#4f6055] space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[#1a211d]">
            {hasResolvedCatalogJson
              ? `Resolved catalog JSON${releaseShortId ? ` (${releaseShortId})` : ''}`
              : 'SpicyGov release pointer'}
          </span>
          <a
            href={catalogUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#245c3a] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-xs"
          >
            <span>Catalog JSON</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
        <p className="font-mono text-xs text-[#4f6055] break-all">{catalogUrl}</p>
        <p className="text-xs text-muted">
          Also includes the public federation pointer (
          <span className="font-mono break-all">{FEDERATION_POINTER_URL}</span>
          ) for related catalogs.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onCopyPrompt}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#245c3a] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#1b472c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2 cursor-pointer"
        >
          {copiedPrompt ? (
            <>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Prompt copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy prompt</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onCopyCatalogLink}
          className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
        >
          {copiedCatalog ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#245c3a]" aria-hidden="true" />
              <span>Link copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy catalog link</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleManualCopy}
          className="ml-auto text-xs font-medium text-[#4f6055] hover:text-[#245c3a] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-xs px-1 py-1 cursor-pointer"
        >
          {showManualCopy ? 'Hide prompt text' : 'Preview prompt'}
        </button>
      </div>

      <div
        role="status"
        aria-live="polite"
        className="min-h-[18px] text-xs font-medium text-[#245c3a]"
      >
        {statusMessage}
      </div>

      {showManualCopy && (
        <div>
          <label
            htmlFor="manual-ai-prompt-text"
            className="block text-xs font-semibold text-[#4f6055]"
          >
            Ready-to-paste prompt
          </label>
          <textarea
            ref={manualPromptRef}
            id="manual-ai-prompt-text"
            readOnly
            rows={8}
            value={promptText}
            onFocus={(e) => e.currentTarget.select()}
            className="mt-1 w-full rounded-lg border border-[#dfe5dc] bg-white p-3 font-mono text-xs leading-relaxed text-[#1a211d] focus:border-[#245c3a] focus:outline-none focus:ring-2 focus:ring-[#245c3a]/25"
          />
        </div>
      )}
    </div>
  );
}
