import { useState, type FormEvent } from 'react';
import { createFormEngine } from '@formspec-org/engine/render';
import { FormspecProvider, useForm } from '@formspec-org/react/hooks';
import { REPORT_FORM_URL } from '../../config/reportForm';
import { SITE_CODE_URL } from '../../data/siteName';
import type { FormDefinition } from '@formspec-org/types';
import reportForm from '../../data/reportForm.json';
import { useBotCheck } from '../../hooks/useBotCheck';
import { postJson } from '../../utils/api';
import { ApiError } from '../../utils/userSafeError';
import { Button } from '../ui/Button';
import { ExternalLink } from '../ui/ExternalLink';
import { Notice } from '../ui/Notice';
import { ReportField } from './ReportField';

// JSON files lose their exact value types; reportForm.test.ts reads this one with Formspec itself.
const definition = reportForm as unknown as FormDefinition;

type SendState = 'writing' | 'sending' | 'sent' | 'failed' | 'too-many';

const CORRECTIONS_EMAIL = 'corrections@govdataatlas.com';

function buildFallbackMailto(page: string, idea: boolean): string {
  const subject = idea ? 'Feature idea for GovData Atlas' : 'Data correction report for GovData Atlas';
  const body = page ? `Page: ${page}\n\nDetails:\n` : 'Details:\n';
  return `mailto:${CORRECTIONS_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function buildFallbackGithubIssueUrl(page: string, idea: boolean): string {
  const title = idea ? '[Feature idea] ' : '[Data correction] ';
  const body = page ? `Page: ${page}\n\nWhat should be fixed or added:\n` : 'What should be fixed or added:\n';
  const labels = idea ? 'enhancement' : 'data-correction';
  return `${SITE_CODE_URL}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}&labels=${encodeURIComponent(labels)}`;
}

function SendProblem({
  state,
  checkFailed,
  page,
  idea,
}: {
  state: SendState;
  checkFailed: boolean;
  page: string;
  idea: boolean;
}) {
  if (state === 'too-many') {
    return <Notice tone="err">That’s a lot of reports at once. Wait a minute, then send it again.</Notice>;
  }
  if (state === 'failed') {
    return <Notice tone="err">Couldn’t send your report. What you wrote is still here, so please try again.</Notice>;
  }
  if (checkFailed) {
    return (
      <Notice tone="warn" title="Spam check could not start in this browser.">
        <p>
          An ad blocker, strict privacy setting, or network block may be stopping the Turnstile
          verification check. You can reload with shields paused, or send your report directly:
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <a
            href={buildFallbackMailto(page, idea)}
            className="font-semibold text-link underline underline-offset-2"
          >
            Email {CORRECTIONS_EMAIL}
          </a>
          <ExternalLink href={buildFallbackGithubIssueUrl(page, idea)} variant="plain" className="font-semibold text-link underline underline-offset-2">
            Open a pre-filled GitHub issue
          </ExternalLink>
        </div>
      </Notice>
    );
  }
  return null;
}

function readPostUrl(answer: unknown): string | null {
  const url = (answer as { url?: unknown } | null)?.url;
  return typeof url === 'string' ? url : null;
}

function ReportFormFields({
  page,
  idea,
  botCheckTimeoutMs,
}: {
  page: string;
  idea: boolean;
  botCheckTimeoutMs?: number;
}) {
  const { submit } = useForm();
  const check = useBotCheck(botCheckTimeoutMs);
  const [state, setState] = useState<SendState>('writing');
  const [postUrl, setPostUrl] = useState<string | null>(null);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (state === 'sending') return;
    const { response, validationReport } = submit();
    if (!validationReport?.valid) {
      const path = validationReport?.results[0]?.path;
      if (path) document.getElementById(`report-${path}`)?.focus();
      return;
    }
    if (!check.token) return;
    setState('sending');
    try {
      setPostUrl(readPostUrl(await postJson(REPORT_FORM_URL, { response, check: check.token })));
      setState('sent');
    } catch (error) {
      setState(error instanceof ApiError && error.status === 429 ? 'too-many' : 'failed');
      check.reset();
    }
  };

  if (state === 'sent') {
    return (
      <Notice tone="ok" title="Thank you. Your report was sent.">
        {postUrl ? <ExternalLink href={postUrl}>See your report on GitHub</ExternalLink> : 'It is now on GitHub.'}
      </Notice>
    );
  }

  const waiting = !check.token && !check.failed;
  return (
    <form noValidate onSubmit={send} className="space-y-5">
      {reportForm.items.map(({ key }) => (
        <ReportField key={key} path={key} />
      ))}
      <div
        ref={check.containerRef}
        data-testid="turnstile-container"
        className="w-full min-h-20 overflow-visible pt-1"
      />
      <SendProblem state={state} checkFailed={check.failed} page={page} idea={idea} />
      <Button type="submit" variant="primary" disabled={state === 'sending' || !check.token}>
        {state === 'sending'
          ? 'Sending…'
          : waiting
            ? 'Getting ready…'
            : check.failed
              ? 'Form check unavailable'
              : 'Send report'}
      </Button>
    </form>
  );
}

/** The Formspec form in src/data/reportForm.json, filled in with what is already known. */
export function ReportForm({
  page,
  idea,
  botCheckTimeoutMs,
}: {
  page: string;
  idea: boolean;
  botCheckTimeoutMs?: number;
}) {
  const [engine] = useState(() => {
    const created = createFormEngine(definition);
    if (page) created.setValue('page', page);
    if (idea) created.setValue('kind', 'idea');
    return created;
  });
  return (
    <FormspecProvider engine={engine}>
      <ReportFormFields page={page} idea={idea} botCheckTimeoutMs={botCheckTimeoutMs} />
    </FormspecProvider>
  );
}
