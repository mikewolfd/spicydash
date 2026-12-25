import type { ReactNode } from 'react';
import { REPORT_MISTAKE_URL, SITE_CODE_URL, SITE_INDEPENDENCE_NOTE, SITE_PURPOSE } from '../data/siteName';
import type { NextQuestionLink } from '../types/entities';
import { DDK_CATALOG_WEB_URL } from '../utils/ddkBridge';
import { EXPLAIN_PAGE_PROMPT } from '../utils/aiPromptBuilder';
import { withGeneralQuestions } from '../utils/pageNextQuestions';
import { AiAppList, ConnectAiSteps } from './ai/AiAppGuide';
import { AskAiPrompt } from './ai/AskAiPrompt';
import { PageToolbar, type PageSearchProps } from './PageToolbar';
import { ShareButton } from './ShareButton';
import { Breadcrumb } from './ui/Breadcrumb';
import { Card } from './ui/Card';
import { CopyButton } from './ui/CopyButton';
import { ExternalLink } from './ui/ExternalLink';
import { NextQuestions } from './ui/NextQuestions';

const ON_THIS_PAGE = [
  { id: 'who-for', label: 'Who it’s for' },
  { id: 'how-to-use', label: 'How to use it' },
  { id: 'use-ai', label: 'How to use AI with it' },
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

/** Reasons people come here, each with one place to begin. */
const VISITORS: readonly { who: string; need: string; href: string; start: string }[] = [
  {
    who: 'You vote',
    need: 'See how your senators and representative voted, and which bills they put forward.',
    href: '#/search?q=Ohio%20senators',
    start: 'Try “Ohio senators”',
  },
  {
    who: 'You heard a claim',
    need: 'Check it against the record before you believe it or share it.',
    href: '#/dashboard/federal-budget',
    start: 'See what the government spends',
  },
  {
    who: 'A rule or program affects you',
    need: 'Follow the agencies and policy areas that touch your job, health or business.',
    href: '#/topics',
    start: 'Pick a topic',
  },
  {
    who: 'You report, teach or research',
    need: 'Find the record behind a story, with its source and its gaps.',
    href: '#/sources',
    start: 'See the sources',
  },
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

function VisitorCards() {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {VISITORS.map((visitor) => (
        <li key={visitor.who}>
          <Card as="div" padding="compact" className="h-full">
            <h3 className="text-base font-semibold text-ink">{visitor.who}</h3>
            <p className="mt-1 text-sm">{visitor.need}</p>
            <a
              href={visitor.href}
              className={`mt-1 inline-flex min-h-11 sm:min-h-8 items-center text-sm ${LINK_CLASS}`}
            >
              {visitor.start}
            </a>
          </Card>
        </li>
      ))}
    </ul>
  );
}

function UseAiSection() {
  return (
    <AboutSection id="use-ai" title="How to use AI with it">
      <p>
        ChatGPT, Claude and Gemini are AI apps. You type a question in everyday words and they write
        an answer. They are good at explaining things. They can also be wrong and still sound sure,
        so give them the records to work from.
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
        <li>Don’t paste private details, such as your address or health, into an AI app.</li>
      </ul>

      <ConnectAiSteps />
    </AboutSection>
  );
}

/** Who the site is for, how to use it with or without AI, and where its records come from. */
export function AboutView({ onGoHome, ...search }: PageSearchProps & { onGoHome: () => void }) {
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
            {SITE_PURPOSE} {SITE_INDEPENDENCE_NOTE}
          </p>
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

        <AboutSection id="who-for" title="Who it’s for">
          <p>
            Anyone who wants to know what the government is doing. You don’t need to follow politics or
            know anything about data. It is free, and there is no account.
          </p>
          <VisitorCards />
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
              <a href="#/activity" className={LINK_CLASS}>Activity</a> shows what just happened.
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

        <AboutSection title="Where the data comes from">
          <p>
            Most records come from Congress, federal agencies and the courts. A few come from others,
            such as the advocacy groups that rate members of Congress.
          </p>
          <p>
            The{' '}
            <a href="#/sources" className="font-semibold text-link hover:underline underline-offset-2">
              Sources page
            </a>{' '}
            lists the main ones. It shows how far back the records go, how recent they are and what
            is missing.
          </p>
          <p>The site reads them from a public data catalog, which you can use too.</p>
          <ExternalLink href={DDK_CATALOG_WEB_URL}>Data catalog</ExternalLink>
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

        <NextQuestions questions={withGeneralQuestions(NEXT_QUESTIONS, '#/about')} />
      </main>
    </div>
  );
}
