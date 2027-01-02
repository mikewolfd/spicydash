import { useState, type FormEvent } from 'react';
import { createFormEngine } from '@formspec-org/engine/render';
import { FormspecProvider, useForm } from '@formspec-org/react/hooks';
import { REPORT_FORM_URL } from '../../config/reportForm';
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

function SendProblem({ state, checkFailed }: { state: SendState; checkFailed: boolean }) {
  if (state === 'too-many') {
    return <Notice tone="err">That’s a lot of reports at once. Wait a minute, then send it again.</Notice>;
  }
  if (state === 'failed') {
    return <Notice tone="err">Couldn’t send your report. What you wrote is still here, so please try again.</Notice>;
  }
  if (checkFailed) {
    return (
      <Notice tone="warn">
        Couldn’t check that you’re a person, so the form can’t be sent. An ad blocker may be stopping
        the check. Turn it off for this page and reload.
      </Notice>
    );
  }
  return null;
}

function readPostUrl(answer: unknown): string | null {
  const url = (answer as { url?: unknown } | null)?.url;
  return typeof url === 'string' ? url : null;
}

function ReportFormFields() {
  const { submit } = useForm();
  const check = useBotCheck();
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
      <SendProblem state={state} checkFailed={check.failed} />
      <Button type="submit" variant="primary" disabled={state === 'sending' || !check.token}>
        {state === 'sending' ? 'Sending…' : waiting ? 'Getting ready…' : 'Send report'}
      </Button>
    </form>
  );
}

/** The Formspec form in src/data/reportForm.json, filled in with what is already known. */
export function ReportForm({ page, idea }: { page: string; idea: boolean }) {
  const [engine] = useState(() => {
    const created = createFormEngine(definition);
    if (page) created.setValue('page', page);
    if (idea) created.setValue('kind', 'idea');
    return created;
  });
  return (
    <FormspecProvider engine={engine}>
      <ReportFormFields />
    </FormspecProvider>
  );
}
