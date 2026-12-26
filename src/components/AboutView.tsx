import type { ReactNode } from 'react';
import {
  REPORT_MISTAKE_URL,
  SITE_CODE_URL,
  SITE_INDEPENDENCE_NOTE,
  SITE_NAME,
  SITE_PURPOSE,
} from '../data/siteName';
import type { LiveDdkIndex } from '../types/catalog';
import type { NextQuestionLink } from '../types/entities';
import { GENERAL_AI_QUESTIONS } from '../utils/aiQuestions';
import { DDK_CATALOG_WEB_URL } from '../utils/ddkBridge';
import { EXPLAIN_PAGE_PROMPT } from '../utils/aiPromptBuilder';
import { formatCatalogSize } from '../utils/formatters';
import { withGeneralQuestions } from '../utils/pageNextQuestions';
import { AiAppList, ConnectAiSteps } from './ai/AiAppGuide';
import { AskAiPrompt } from './ai/AskAiPrompt';
import { CustomAnalysisNote } from './CustomAnalysisNote';
import { PageToolbar, type PageSearchProps } from './PageToolbar';
import { ShareButton } from './ShareButton';
import { SisterSitesList } from './SisterSites';
import { Breadcrumb } from './ui/Breadcrumb';
import { Card } from './ui/Card';
import { CopyButton } from './ui/CopyButton';
import { ExternalLink } from './ui/ExternalLink';
import { NextQuestions } from './ui/NextQuestions';
import { GlossaryText } from './ui/TermDef';

const ON_THIS_PAGE = [
  { id: 'why', label: 'Why it exists' },
  { id: 'data', label: 'What the data covers' },
  { id: 'who-for', label: 'Who it’s for' },
  { id: 'how-to-use', label: 'How to use it' },
  { id: 'use-ai', label: `How to use AI with ${SITE_NAME}` },
  { id: 'sister-projects', label: 'Sister projects' },
  { id: 'contact', label: 'Data questions' },
] as const;

const NEXT_QUESTIONS: NextQuestionLink[] = [
  {
    question: 'How far back do the records go?',
    href: '#/sources',
    hint: 'See the dates of each source and what is missing.',
  },
  {
    question: 'What do the records show?',
    href: '#/dashboards',
    hint: 'Open the dashboards built on them.',
  },
];

const LINK_CLASS = 'font-semibold text-link hover:underline underline-offset-2';

/** What the records cover, by the part of government or public life they come from. */
const COVERAGE: readonly { subject: string; records: string }[] = [
  { subject: 'Congress', records: 'members, votes, bills, hearings and nominations' },
  { subject: 'Federal agencies', records: 'rules and public comments, contracts and grants, and watchdog reports' },
  { subject: 'The White House', records: 'executive orders and reviews of agency rules' },
  { subject: 'Courts', records: 'Supreme Court decisions, federal judges and lawsuits against agencies' },
  { subject: 'Money and influence', records: 'lobbying, election spending, foreign agents and officials’ financial disclosures' },
  { subject: 'Companies and nonprofits', records: 'who owns them and who runs them' },
];

function AboutSection({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="max-w-3xl space-y-3 text-sm sm:text-base text-ink-secondary leading-relaxed">
      <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">{title}</h2>
      {children}
    </section>
  );
}

function Steps({ children }: { children: ReactNode }) {
  return <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-ink">{children}</ol>;
}

function UseAiSection() {
  return (
    <AboutSection id="use-ai" title={`How to use AI with ${SITE_NAME}`}>
      <p>
        ChatGPT, Claude and Gemini are AI apps. You type a question in everyday words and they write
        an answer. That answer is only as good as the data behind it, and an app can be wrong and
        still sound sure.
      </p>
      <p>
        Use one with {SITE_NAME} and it can work from public records from across government, already
        connected to each other. That gives you a clearer view of how the government is working, and
        records to check the answer against.
      </p>

      <h3 className="pt-2 text-base font-semibold text-ink">Easiest: have AI explain a page</h3>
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

      <h3 className="pt-2 text-base font-semibold text-ink">
        Go further: have AI search the records for you
      </h3>
      <p>
        Type a question and we write the prompt. It tells your AI app where the public records are
        and how to read them. Your app has to be able to open files from the internet.
      </p>
      <Card as="div" padding="compact">
        <AskAiPrompt />
      </Card>
      <h4 className="pt-2 text-sm font-semibold text-ink">Which apps can do this</h4>
      <AiAppList />

      <h3 className="pt-2 text-base font-semibold text-ink">Check the answer before you use it</h3>
      <ul className="list-disc space-y-2 pl-5">
        <li>Ask “Which records did you use, and what dates do they cover?”</li>
        <li>Look up the main names and numbers on this site. If they differ, trust the record.</li>
        <li>If it says it couldn’t open the records, don’t trust any figures it gives you.</li>
      </ul>

      <ConnectAiSteps />
    </AboutSection>
  );
}

/** What the site is, what its data covers, who it is for and how to use it with or without AI. */
export function AboutView({
  onGoHome,
  liveDdkIndex,
  ...search
}: PageSearchProps & { onGoHome: () => void; liveDdkIndex: LiveDdkIndex | null }) {
  return (
    <div className="pb-16">
      <PageToolbar search={search} relatedLink={{ label: 'All sources', href: '#/sources' }} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-8">
        <div>
          <Breadcrumb
            items={[{ label: 'Home', href: '#/', onClick: onGoHome }, { label: 'About' }]}
            className="mb-3"
          />
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
            About
          </h1>
          <p data-lead-insight="true" className="mt-2 max-w-3xl text-base sm:text-lg text-ink leading-relaxed">
            {SITE_PURPOSE}
          </p>
          <p className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed">
            {SITE_NAME} shows where the information comes from, so you can check a claim, learn more
            about an issue, or read the original records for yourself.
          </p>
          <p className="mt-2 max-w-3xl text-sm text-ink-muted leading-relaxed">{SITE_INDEPENDENCE_NOTE}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ShareButton page={{ kind: 'about' }} title="How to use SpicyGov" />
          </div>
          <nav aria-label="On this page" className="mt-3 flex flex-wrap gap-x-5 text-sm">
            {ON_THIS_PAGE.map((section) => (
              <button
                key={section.id}
                type="button"
                onClick={() => document.getElementById(section.id)?.scrollIntoView()}
                className={`inline-flex min-h-11 sm:min-h-8 items-center cursor-pointer ${LINK_CLASS}`}
              >
                {section.label}
              </button>
            ))}
          </nav>
        </div>

        <AboutSection id="why" title="Why it exists">
          <p>
            Answering one question about the government can mean searching dozens of websites. Each
            has its own terms and its own way of sorting its records. Votes are in one place and
            spending is in another. Lobbying reports, agency rules and court cases each have their own.
          </p>
          <p>
            {SITE_NAME} brings those records together, links them to each other and explains them in
            plain words, so you can easily dig in and see for yourself.
          </p>
        </AboutSection>

        <AboutSection id="data" title="What the data covers">
          <p>
            {liveDdkIndex
              ? `The data has ${formatCatalogSize(liveDdkIndex)}. It covers what Congress and federal agencies do, and more:`
              : 'The data covers what Congress and federal agencies do, and more:'}
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {COVERAGE.map(({ subject, records }) => (
              <li key={subject}>
                <strong className="font-semibold text-ink">{subject}:</strong>{' '}
                <GlossaryText text={records} />
              </li>
            ))}
          </ul>
          <p>
            Some sources add records most working days. Others publish once a year. The{' '}
            <a href="#/sources" className={LINK_CLASS}>Sources page</a> shows how far back the main ones
            go, how recent they are and what is missing.
          </p>
          <p>Anyone can also use the data directly, from a public catalog.</p>
          <ExternalLink href={DDK_CATALOG_WEB_URL}>Data catalog</ExternalLink>
        </AboutSection>

        <AboutSection id="who-for" title="Who it’s for">
          <p>
            {SITE_NAME} is for everyone. It is free, and you don’t need an account. You don’t need to
            follow politics or know anything about data.
          </p>
        </AboutSection>

        <AboutSection id="how-to-use" title="How to use it">
          <Steps>
            <li>
              <strong className="font-semibold text-ink">Know the name? Search for it.</strong> Type a
              lawmaker, an agency, a state’s senators, or a bill number such as H.R. 1. Search doesn’t
              find most bills by their title yet.
            </li>
            <li>
              <strong className="font-semibold text-ink">Not sure? Browse.</strong>{' '}
              <a href="#/topics" className={LINK_CLASS}>Topics</a> cover subjects such as health.{' '}
              <a href="#/dashboards" className={LINK_CLASS}>Dashboards</a> answer big questions, such as
              what the government spends.{' '}
              <a href="#/activity" className={LINK_CLASS}>Recent activity</a> shows
              what just happened.
            </li>
            <li>
              <strong className="font-semibold text-ink">Stuck on a word? Tap it.</strong> A dotted line
              under a word means we explain it. The{' '}
              <a href="#/glossary" className={LINK_CLASS}>glossary</a> lists them all.
            </li>
            <li>
              <strong className="font-semibold text-ink">Check where it came from.</strong> Lists and
              charts name their source, and many records link to the official one.
            </li>
          </Steps>
        </AboutSection>

        <UseAiSection />

        <AboutSection id="sister-projects" title="Sister projects">
          <p>These free sites go further into subjects that {SITE_NAME} only touches on.</p>
          <SisterSitesList />
        </AboutSection>

        <AboutSection id="contact" title="Data questions and custom analysis">
          <CustomAnalysisNote />
        </AboutSection>

        <AboutSection title="Report a mistake">
          <p>
            Tell us which page is wrong and what it should say. Reports are kept on GitHub, where
            you need an account and anyone can read what you post.
          </p>
          <ExternalLink href={REPORT_MISTAKE_URL}>Report a mistake</ExternalLink>
        </AboutSection>

        <AboutSection title="The code is public">
          <p>Anyone can read the code behind each page to check how a figure was counted.</p>
          <ExternalLink href={SITE_CODE_URL}>Code on GitHub</ExternalLink>
        </AboutSection>

        <NextQuestions askAi={GENERAL_AI_QUESTIONS} questions={withGeneralQuestions(NEXT_QUESTIONS, '#/about')} />
      </main>
    </div>
  );
}
