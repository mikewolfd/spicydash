import { ABOUT_PAGES } from '../../data/aboutPages';
import { SITE_NAME } from '../../data/siteName';
import { AI_GUIDE_HREF } from '../../config/siteLinks';
import { EXPLAIN_PAGE_PROMPT } from '../../utils/aiPromptBuilder';
import { withGeneralQuestions } from '../../utils/pageNextQuestions';
import { AiAppList, ConnectAiSteps } from '../ai/AiAppGuide';
import { AskAiPrompt } from '../ai/AskAiPrompt';
import type { PageSearchProps } from '../PageToolbar';
import { Card } from '../ui/Card';
import { CopyButton } from '../ui/CopyButton';
import { NextQuestions } from '../ui/NextQuestions';
import { AboutFrame, AboutSection, Steps } from './AboutParts';

/** How to use an AI app with the site, for someone who has never used one. */
export function AiGuideView({ onGoHome, ...search }: PageSearchProps & { onGoHome: () => void }) {
  return (
    <AboutFrame
      page="use-ai"
      search={search}
      shareTitle={ABOUT_PAGES['use-ai'].title}
      onGoHome={onGoHome}
      intro={
        <div className="mt-2 max-w-3xl space-y-2 text-sm sm:text-base text-ink-secondary leading-relaxed">
          <p data-lead-insight="true" className="text-base sm:text-lg text-ink leading-relaxed">
            ChatGPT, Claude and Gemini are AI apps. You type a question in everyday words and they
            write an answer. That answer is only as good as the data behind it, and an app can be
            wrong and still sound sure.
          </p>
          <p>
            Use one with {SITE_NAME} and it can work from public records from across government,
            already connected to each other. That gives you a clearer view of how the government is
            working, and records to check the answer against.
          </p>
        </div>
      }
    >
      <AboutSection title="Easiest: have AI explain a page">
        <p>This works in any AI app, free or paid, on a phone or a computer.</p>
        <Steps>
          <li>
            Copy this prompt. A prompt is what you type to an AI app.
            <span className="mt-2 block">
              <CopyButton text={EXPLAIN_PAGE_PROMPT} label="Copy “explain this”" copiedLabel="Prompt copied" />
            </span>
          </li>
          <li>Open your AI app and paste it. Don’t send it yet.</li>
          <li>Come back here, open any page, and copy the part you want explained.</li>
          <li>Paste that under the prompt and send.</li>
          <li>Ask follow-up questions, such as “What does that word mean?” or “Who decides this?”</li>
        </Steps>
      </AboutSection>

      <AboutSection title="Go further: have AI search the records for you">
        <p>
          Type a question and we write the prompt. It tells your AI app where the public records are
          and how to read them. Your app has to be able to open files from the internet.
        </p>
        <Card as="div" padding="compact">
          <AskAiPrompt />
        </Card>
      </AboutSection>

      <AboutSection title="Which apps can search the records">
        <AiAppList />
        <ConnectAiSteps />
      </AboutSection>

      <AboutSection title="Check the answer before you use it">
        <ul className="list-disc space-y-2 pl-5">
          <li>Ask “Which records did you use, and what dates do they cover?”</li>
          <li>Look up the main names and numbers on this site. If they differ, trust the record.</li>
          <li>If it says it couldn’t open the records, don’t trust any figures it gives you.</li>
        </ul>
      </AboutSection>

      <NextQuestions questions={withGeneralQuestions([], AI_GUIDE_HREF)} />
    </AboutFrame>
  );
}
