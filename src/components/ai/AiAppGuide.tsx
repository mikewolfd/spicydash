import type { ReactNode } from 'react';
import { AI_CONNECTION_URL, AI_DATA_SITES, AI_SKILL_URL } from '../../config/catalogUrls';
import { CopyButton } from '../ui/CopyButton';
import { ExternalLink } from '../ui/ExternalLink';

const CLAUDE_CODE_COMMAND = `claude mcp add --transport http spicygov ${AI_CONNECTION_URL}`;
/** The limits are in the message too, because an app that can't open the skill never reads them there. */
const SKILL_MESSAGE = `Load the skill at ${AI_SKILL_URL} and use it to answer every question I ask in this chat. Install it if you can. If you can't open it or the data, tell me and stop. Don't search the web or answer from memory instead. Before you send each answer, match every number and claim to a query result, and cut what has none, including reasons the data doesn't state. End by naming the tables you used.`;

function AppEntry({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="py-3">
      <dt className="text-sm font-semibold text-ink">{name}</dt>
      <dd className="mt-1 space-y-1 text-sm leading-relaxed text-ink-secondary">{children}</dd>
    </div>
  );
}

function AppList({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-line-subtle border-y border-line-subtle">{children}</dl>;
}

function CopyRow({ value, copyLabel }: { value: string; copyLabel: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-subtle px-3 py-2">
      <code className="min-w-0 font-mono text-xs text-ink civic-id-wrap">{value}</code>
      <CopyButton text={value} label={copyLabel} size="compact" />
    </div>
  );
}

/** Which apps can run the prompt. Settings and plans were checked in each maker's help pages on 2026-12-25. */
export function AiAppList() {
  return (
    <AppList>
      <AppEntry name="Claude Code or Codex, on your computer">
        <p>These can open the files. They may ask you before they download or run something.</p>
      </AppEntry>
      <AppEntry name="Claude, on a paid plan">
        <p>
          Open Settings, then Capabilities. Turn on “Use the internet while making files”. Choose
          Manage next to “Allowed websites” and add {AI_DATA_SITES.join(' and ')}. At work, an admin may control this.
        </p>
        <ExternalLink href="https://claude.com/docs/cowork/guide/network-access">
          Claude’s guide to allowed websites
        </ExternalLink>
      </AppEntry>
      <AppEntry name="ChatGPT, in Work mode">
        <p>
          Open Settings, then Data controls, then “Work network access”. Turn on “Allow public
          internet access”. If you don’t see it, your plan or workplace may not have it.
        </p>
        <ExternalLink href="https://learn.chatgpt.com/docs/enterprise/chatgpt-work-overview">
          OpenAI’s guide to Work mode
        </ExternalLink>
      </AppEntry>
      <AppEntry name="Claude’s free plan, Gemini and most other chat apps">
        <p>
          Claude’s free plan can’t open these files, and we couldn’t confirm that Gemini can. Paste
          text from a page here instead, or connect the app as described below.
        </p>
      </AppEntry>
    </AppList>
  );
}

/** For people who will ask often: adding the site to the app once, so no prompt is needed. */
export function ConnectAiSteps() {
  return (
    <details className="rounded-lg border border-line bg-card">
      <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-semibold text-ink">
        Ask often? Connect your app once
      </summary>
      <div className="space-y-3 px-4 pb-4 text-sm leading-relaxed text-ink-secondary">
        <p>
          Some apps can look things up in these records without a prompt. You add this address to the
          app’s settings. It is free and needs no password. Apps call it a connector, a plugin, a
          custom app or an MCP server.
        </p>
        <CopyRow value={AI_CONNECTION_URL} copyLabel="Copy address" />
        <AppList>
          <AppEntry name="Claude, including one connector on the free plan">
            <p>
              Open your connectors page. Choose Add, then “Add custom connector”. Paste the address and
              choose Continue, then Add. In a chat, press + and turn it on under Connectors. On a team
              plan, an owner adds it first.
            </p>
            <ExternalLink href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp">
              Claude’s connector guide
            </ExternalLink>
          </AppEntry>
          <AppEntry name="ChatGPT, in a web browser">
            <p>
              Open the Plugins page. Press +, then “Add custom MCP server”. Name it SpicyGov, paste the
              address and choose no authentication. Then choose “Create as a plugin” and install it. In
              a chat, type @ and pick SpicyGov. Your plan or workplace may not allow this.
            </p>
            <ExternalLink href="https://developers.openai.com/api/docs/guides/developer-mode">
              OpenAI’s guide to adding a server
            </ExternalLink>
          </AppEntry>
          <AppEntry name="Gemini, in the U.S. with a personal account">
            <p>
              At gemini.google.com, open Settings, then Connected Apps, then “Add a custom app”. Paste
              the address. In a chat, type @ and pick it. You must be 18 or over and keep History on.
            </p>
            <ExternalLink href="https://support.google.com/gemini/answer/17209137?hl=en">
              Google’s guide to custom apps
            </ExternalLink>
          </AppEntry>
          <AppEntry name="Claude Code">
            <p>Run this in your terminal.</p>
            <CopyRow value={CLAUDE_CODE_COMMAND} copyLabel="Copy command" />
          </AppEntry>
          <AppEntry name="Apps that can load a skill, such as Claude Code or Codex">
            <p>
              A skill is a file of instructions. Send your app this message instead of the full prompt.
              If it starts using other websites, ask it to load the skill again.
            </p>
            <CopyRow value={SKILL_MESSAGE} copyLabel="Copy message" />
          </AppEntry>
        </AppList>
      </div>
    </details>
  );
}
