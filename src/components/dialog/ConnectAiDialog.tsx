import { type ReactNode, useId } from 'react';
import { X } from 'lucide-react';
import { AI_CONNECTION_URL } from '../../config/catalogUrls';
import { Modal } from '../Modal';
import { CopyButton } from '../ui/CopyButton';
import { ExternalLink } from '../ui/ExternalLink';

const CLAUDE_CODE_COMMAND = `claude mcp add --transport http spicygov ${AI_CONNECTION_URL}`;

function CopyRow({ value, copyLabel }: { value: string; copyLabel: string }) {
  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-subtle px-3 py-2">
      <code className="min-w-0 font-mono text-xs text-ink civic-id-wrap">{value}</code>
      <CopyButton text={value} label={copyLabel} size="compact" />
    </div>
  );
}

function AppSteps({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="font-sans text-sm font-semibold text-ink">{title}</h3>
      <div className="mt-1 text-sm leading-relaxed text-ink-secondary">{children}</div>
    </section>
  );
}

export function ConnectAiDialog({ onClose }: { onClose: () => void }) {
  const headingId = useId();
  const descId = useId();
  return (
    <Modal titleId={headingId} descriptionId={descId} onClose={onClose}>
      <div className="w-full max-w-xl max-h-full overflow-y-auto rounded-lg border border-line bg-paper shadow-sm">
        <div className="flex items-start justify-between gap-4 border-b border-line bg-card px-5 py-4 sm:px-6">
          <div>
            <h2 id={headingId} className="font-editorial font-normal text-2xl text-ink">
              Connect your AI assistant
            </h2>
            <p id={descId} className="mt-1 text-xs sm:text-sm text-ink-secondary">
              Your assistant can then look things up in these public records. It is free and needs no key.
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

        <div className="space-y-5 px-5 py-5 sm:px-6">
          <section>
            <h3 className="font-sans text-sm font-semibold text-ink">Address to add</h3>
            <CopyRow value={AI_CONNECTION_URL} copyLabel="Copy address" />
          </section>
          <AppSteps title="Claude">
            <p>
              Open your connectors page, choose “Add custom connector” and paste the address. On a
              team plan, an owner adds it for everyone first.
            </p>
            <ExternalLink href="https://support.claude.com/en/articles/11175166">
              Read Claude’s connector guide
            </ExternalLink>
          </AppSteps>
          <AppSteps title="ChatGPT">
            <p>
              You may need to turn on developer mode before ChatGPT accepts a new address. OpenAI’s
              guide says which plans have it and where to paste the address.
            </p>
            <ExternalLink href="https://help.openai.com/en/articles/12584461">
              Read OpenAI’s connection guide
            </ExternalLink>
          </AppSteps>
          <AppSteps title="Claude Code">
            <p>Run this in your terminal.</p>
            <CopyRow value={CLAUDE_CODE_COMMAND} copyLabel="Copy command" />
          </AppSteps>
          <AppSteps title="Another app">
            <p>
              Add a remote MCP server with the address above. If the app asks for a transport, choose
              Streamable HTTP.
            </p>
          </AppSteps>
        </div>
      </div>
    </Modal>
  );
}
