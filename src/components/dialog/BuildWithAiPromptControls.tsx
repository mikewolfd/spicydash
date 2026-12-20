import type { RefObject } from 'react';
import { Check, Copy, ExternalLink, RotateCcw } from 'lucide-react';
import {
  DEFAULT_AI_QUESTION,
  FEDERATION_POINTER_URL,
} from '../../utils/aiPromptBuilder';
import { Button } from '../ui/Button';
import { CardWell } from '../ui/Card';
import { ControlRow } from '../ui/ControlRow';
import { FilterChip } from '../ui/FilterChip';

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
    label: 'Medicare drugs and contracts',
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
            className="text-xs font-semibold text-ink"
          >
            Question to explore
          </label>
          {isEdited && (
            <Button
              variant="ghost"
              size="compact"
              onClick={() => onChangeQuestion(DEFAULT_AI_QUESTION)}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset example</span>
            </Button>
          )}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {AI_QUESTION_PRESETS.map((preset) => (
            <FilterChip
              key={preset.label}
              label={preset.label}
              selected={question.trim() === preset.text}
              onClick={() => onChangeQuestion(preset.text)}
            />
          ))}
        </div>
        <textarea
          ref={questionInputRef}
          id={questionId}
          rows={2}
          value={question}
          onChange={(e) => onChangeQuestion(e.target.value)}
          className="mt-2 w-full rounded-lg border border-line-strong bg-card px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent-line"
        />
      </div>

      <CardWell className="text-xs text-ink-secondary space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-ink">
            {hasResolvedCatalogJson
              ? `Resolved catalog JSON${releaseShortId ? ` (${releaseShortId})` : ''}`
              : 'SpicyGov release pointer'}
          </span>
          <a
            href={catalogUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-link hover:underline rounded-sm"
          >
            <span>Catalog JSON</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
        <p className="font-mono text-xs text-ink-secondary civic-id-wrap">
          {catalogUrl}
        </p>
        <p className="text-xs text-ink-muted">
          Also includes the public federation pointer (
          <span className="font-mono civic-id-wrap">{FEDERATION_POINTER_URL}</span>
          ) for related catalogs.
        </p>
      </CardWell>

      <ControlRow>
        <Button variant="primary" onClick={onCopyPrompt}>
          {copiedPrompt ? (
            <>
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Prompt copied</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span>Copy prompt</span>
            </>
          )}
        </Button>

        <Button variant="secondary" onClick={onCopyCatalogLink}>
          {copiedCatalog ? (
            <>
              <Check className="h-4 w-4 text-link" aria-hidden="true" />
              <span>Link copied</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span>Copy catalog link</span>
            </>
          )}
        </Button>

        <Button
          variant="ghost"
          onClick={onToggleManualCopy}
          className="sm:ml-auto"
        >
          {showManualCopy ? 'Hide prompt text' : 'Preview prompt'}
        </Button>
      </ControlRow>

      <div
        role="status"
        aria-live="polite"
        className="min-h-5 text-xs font-medium text-link"
      >
        {statusMessage}
      </div>

      {showManualCopy && (
        <div>
          <label
            htmlFor="manual-ai-prompt-text"
            className="block text-xs font-semibold text-ink-secondary"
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
            className="mt-1 w-full rounded-lg border border-line bg-card p-3 font-mono text-xs leading-relaxed text-ink focus:border-accent-line"
          />
        </div>
      )}
    </div>
  );
}
