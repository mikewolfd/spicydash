import { AI_GUIDE_HREF } from '../../config/siteLinks';
import { useId } from 'react';
import { X } from 'lucide-react';
import type { AskAiStarter } from '../../utils/commentQuestions';
import { Modal } from '../Modal';
import { AiAppList, ConnectAiSteps } from './AiAppGuide';
import { AskAiPrompt } from './AskAiPrompt';

/** One window for asking an AI app about these records: the prompt first, the connection last. */
export function AskAiDialog({ starter, onClose }: { starter?: AskAiStarter; onClose: () => void }) {
  const headingId = useId();
  const descId = useId();
  return (
    <Modal titleId={headingId} descriptionId={descId} onClose={onClose}>
      <div className="w-full max-w-xl max-h-full overflow-y-auto rounded-lg border border-line bg-paper shadow-sm">
        <div className="flex items-start justify-between gap-4 border-b border-line bg-card px-5 py-4 sm:px-6">
          <div>
            <h2 id={headingId} className="font-editorial font-normal text-2xl text-ink">
              {starter?.heading ?? 'Ask your AI'}
            </h2>
            <p id={descId} className="mt-1 text-sm text-ink-secondary">
              Copy this prompt into your AI app, and it can answer from public records instead of
              memory.{' '}
              <a href={AI_GUIDE_HREF} onClick={onClose} className="font-medium text-link underline underline-offset-2">
                New to AI? Start here
              </a>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 sm:h-9 sm:w-9 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="space-y-6 px-5 py-5 sm:px-6">
          <AskAiPrompt starter={starter} />
          <section>
            <h3 className="mb-2 text-sm font-semibold text-ink">Which apps can do this</h3>
            <AiAppList />
          </section>
          <p className="text-sm leading-relaxed text-ink-secondary">
            AI can be wrong and still sound sure. Look up the main figures on this site before you
            repeat them.
          </p>
          <ConnectAiSteps />
        </div>
      </div>
    </Modal>
  );
}
