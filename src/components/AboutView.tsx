import { AI_GUIDE_HREF } from '../config/siteLinks';
import { ABOUT_PAGES } from '../data/aboutPages';
import {
  SITE_CODE_URL,
  SITE_INDEPENDENCE_NOTE,
  SITE_NAME,
  SITE_PURPOSE,
} from '../data/siteName';
import type { LiveDdkIndex } from '../types/catalog';
import type { NextQuestionLink } from '../types/entities';
import { GENERAL_AI_QUESTIONS } from '../utils/aiQuestions';
import { DDK_CATALOG_WEB_URL } from '../utils/ddkBridge';
import { formatCatalogSize } from '../utils/formatters';
import { withGeneralQuestions } from '../utils/pageNextQuestions';
import { AboutFrame, AboutSection, LINK_CLASS, Steps } from './about/AboutParts';
import type { PageSearchProps } from './PageToolbar';
import { ExternalLink } from './ui/ExternalLink';
import { NextQuestions } from './ui/NextQuestions';
import { GlossaryText } from './ui/TermDef';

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

/** What the records cover, by the part of government or public life they come from. */
const COVERAGE: readonly { subject: string; records: string }[] = [
  { subject: 'Congress', records: 'members, votes, bills, laws, hearings, nominations and research reports' },
  { subject: 'Federal agencies', records: 'rules and public comments, FCC filings and watchdog reports' },
  { subject: 'The White House', records: 'executive orders, positions on bills and reviews of agency rules' },
  { subject: 'Courts', records: 'Supreme Court decisions, federal judges, lawsuits against agencies and bankruptcy cases up to 2022' },
  { subject: 'Budget and spending', records: 'budget estimates, contracts, grants, foreign aid and what Congress spends on its own offices' },
  { subject: 'Health care', records: 'what Medicare and Medicaid pay for drugs and care, and what drug makers pay clinicians' },
  { subject: 'Money and influence', records: 'lobbying, election spending, foreign agents and officials’ financial disclosures' },
  { subject: 'Companies and nonprofits', records: 'ownership, management, nonprofit tax returns and sanctions' },
];

/** What the site is, what its data covers, who it is for and how to use it. */
export function AboutView({
  onGoHome,
  liveDdkIndex,
  ...search
}: PageSearchProps & { onGoHome: () => void; liveDdkIndex: LiveDdkIndex | null }) {
  return (
    <AboutFrame
      search={search}
      shareTitle={`How to use ${SITE_NAME}`}
      onGoHome={onGoHome}
      intro={
        <>
          <p data-lead-insight="true" className="mt-2 max-w-3xl text-base sm:text-lg text-ink leading-relaxed">
            {SITE_PURPOSE}
          </p>
          <p className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed">
            {SITE_NAME} connects records that sit on separate government websites and shows where each
            one comes from, so you can check a claim, learn more about an issue, or read the original
            records for yourself.
          </p>
          <p className="mt-2 max-w-3xl text-sm text-ink-muted leading-relaxed">{SITE_INDEPENDENCE_NOTE}</p>
        </>
      }
    >
      <AboutSection title="Why it exists">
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

      <AboutSection title="What the data covers">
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

      <AboutSection title="Who it’s for">
        <p>
          {SITE_NAME} is for everyone. It is free, and you don’t need an account. You don’t need to
          follow politics or know anything about data.
        </p>
      </AboutSection>

      <AboutSection title="How to use it">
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

      <AboutSection title={ABOUT_PAGES['use-ai'].title}>
        <p>{ABOUT_PAGES['use-ai'].summary}</p>
        <p>
          <a href={AI_GUIDE_HREF} className={LINK_CLASS}>Read the AI guide</a>
        </p>
      </AboutSection>

      <AboutSection title={ABOUT_PAGES['more-help'].title}>
        <p>{ABOUT_PAGES['more-help'].summary}</p>
        <p>
          <a href="#/about/more-help" className={LINK_CLASS}>See where else to look</a>
        </p>
      </AboutSection>

      <AboutSection title="Report a mistake">
        <p>
          Tell us which page is wrong and what it should say. You don’t need an account.
          Reports are public, so leave out private details.
        </p>
        <a href="#/report" className={`inline-flex min-h-11 sm:min-h-7 items-center ${LINK_CLASS}`}>Report a mistake</a>
      </AboutSection>

      <AboutSection title="The code is public">
        <p>Anyone can read the code behind each page to check how a figure was counted.</p>
        <ExternalLink href={SITE_CODE_URL}>Code on GitHub</ExternalLink>
      </AboutSection>

      <NextQuestions askAi={GENERAL_AI_QUESTIONS} questions={withGeneralQuestions(NEXT_QUESTIONS, '#/about')} />
    </AboutFrame>
  );
}
