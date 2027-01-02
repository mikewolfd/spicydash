import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { AI_CATALOG_URL, AI_CONNECTION_URL } from '../../config/catalogUrls';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { AI_EXAMPLE_QUESTIONS } from '../../utils/aiPromptBuilder';
import { commentStarterOfTopic } from '../../utils/commentQuestions';
import { AskAiButton } from './AskAiButton';
import { NextQuestions } from '../ui/NextQuestions';
import { aiQuestionsOfDashboard } from '../../utils/aiQuestions';

describe('AskAiButton', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('defaults to Verified brief, opens agent prompt tab, and keeps connection address last', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    const { container } = render(<AskAiButton label="Ask your AI" className="" />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask your AI' }));
    assert.ok(await screen.findByRole('tab', { name: 'Verified brief' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Connect AI agent' }));
    const question = await screen.findByLabelText('Your question');
    fireEvent.click(screen.getByRole('button', { name: 'Read the prompt first' }));
    const readPrompt = () => screen.getByLabelText<HTMLTextAreaElement>('Prompt').value;

    assert.ok(readPrompt().includes(AI_CATALOG_URL));
    fireEvent.change(question, { target: { value: 'Who runs the FCC?' } });
    assert.ok(readPrompt().endsWith('My first question: Who runs the FCC?'));
    const [example] = AI_EXAMPLE_QUESTIONS;
    fireEvent.click(screen.getByRole('button', { name: example.label }));
    assert.ok(readPrompt().endsWith(example.question));

    const text = container.textContent ?? '';
    assert.ok(text.indexOf(AI_CONNECTION_URL) > text.indexOf('Copy prompt'));
  });

  it('closes the Export & Connect drawer automatically on hashchange navigation', async () => {
    const { render, screen, fireEvent, waitFor } = await import('@testing-library/react');
    render(<AskAiButton label="Export & Connect" className="" />);
    fireEvent.click(screen.getByRole('button', { name: 'Export & Connect' }));
    assert.ok(await screen.findByRole('heading', { name: 'Export & Connect' }));
    window.location.hash = '#/sources';
    fireEvent(window, new window.Event('hashchange'));
    await waitFor(() => assert.ok(screen.queryByRole('heading', { name: 'Export & Connect' }) === null));
  });

  it('opens with a question already written, which the reader can change', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    const starter = commentStarterOfTopic('Medicare');
    render(<AskAiButton label="Ask AI who commented" className="" starter={starter} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask AI who commented' }));
    const question = await screen.findByLabelText<HTMLTextAreaElement>('Your question');
    assert.equal(question.value, starter.question);
    assert.ok(screen.getByText(starter.note ?? ''));
    assert.ok(!screen.queryByRole('button', { name: AI_EXAMPLE_QUESTIONS[0].label }));
  });

  it('opens a page’s question as a prompt, and keeps the links to our own pages apart', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    const [starter] = aiQuestionsOfDashboard('medicare-medicaid-drugs');
    const page = { question: 'What do doctors get paid?', href: '#/dashboard/clinician-industry-payments' };
    render(<NextQuestions questions={[page]} askAi={[starter]} />);
    assert.equal(screen.getByRole('link', { name: page.question }).getAttribute('href'), page.href);
    fireEvent.click(screen.getByRole('button', { name: starter.label }));
    const question = await screen.findByLabelText<HTMLTextAreaElement>('Your question');
    assert.equal(question.value, starter.question);
  });
});
