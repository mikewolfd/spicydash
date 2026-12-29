import { AI_GUIDE_HREF } from '../config/siteLinks';
import { ABOUT_PAGES } from '../data/aboutPages';
import {
  ENTITIES_PAGE_NAME,
  SITE_CODE_URL,
  SITE_INDEPENDENCE_NOTE,
  SITE_NAME,
  SITE_PURPOSE,
} from '../data/siteName';
import type { LiveDdkIndex } from '../types/catalog';
import { ABOUT_AI_QUESTIONS } from '../utils/aiQuestions';
import { DDK_CATALOG_WEB_URL } from '../utils/ddkBridge';
import { useConnectionCount } from '../hooks/useConnectionCount';
import { formatCatalogSize } from '../utils/formatters';
import { withGeneralQuestions } from '../utils/pageNextQuestions';
import { AboutFrame, AboutSection, LINK_CLASS, Steps } from './about/AboutParts';
import { AskAiQuestionList } from './ai/AskAiQuestions';
import type { PageSearchProps } from './PageToolbar';
import { ExternalLink } from './ui/ExternalLink';
import { NextQuestions } from './ui/NextQuestions';
import { GlossaryText } from './ui/TermDef';

/** What the records cover, by the part of government or public life they come from. */
const COVERAGE: readonly { subject: string; records: string }[] = [
  { subject: 'Congress', records: 'members, votes, bills, laws, hearings, nominations and research reports' },
  { subject: 'Federal agencies', records: 'rules and public comments, FCC filings and watchdog reports' },
  { subject: 'The White House', records: 'executive orders, positions on bills and reviews of agency rules' },
  { subject: 'Courts', records: 'Supreme Court decisions, federal judges, lawsuits against agencies and bankruptcy cases up to 2022' },
  { subject: 'Budget and spending', records: 'budget estimates, foreign aid, what Congress spends on its own offices, and who receives the most in contracts, grants and loans' },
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
  const connectionCount = useConnectionCount();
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
          <p className="mt-2 max-w-3xl text-base sm:text-lg text-ink leading-relaxed">
            {SITE_NAME} connects records from separate government websites, so you can follow a company,
            lawmaker or rule across them. It shows where the records come from, so you can check a claim,
            learn more about an issue or read the original.
          </p>
          <p className="mt-2 max-w-3xl text-sm text-ink-muted leading-relaxed">{SITE_INDEPENDENCE_NOTE}</p>
        </>
      }
    >
      <AboutSection title="Why it exists">
        <p>
          Answering one question about the government can mean searching dozens of websites. Each
          has its own terms and its own way of sorting its records. Votes are in one place and
          spending is in another. Lobbying reports, agency rules and court cases are each somewhere else.
        </p>
        <p>
          {SITE_NAME} brings those records together, links them to each other and explains them in
          plain words, so you can easily dig in and see for yourself.
        </p>
      </AboutSection>

      <AboutSection title="Who made it, and why">
        <p>
          I’m Mike Deeb. I kept seeing good ideas stall for the same reason: the data wasn’t connected.
        </p>
        <p>
          At Civic Tech DC, people brought questions worth answering and tools worth building. Most of
          the work turned out to be collecting records and getting them to fit together. Then I hit the
          same wall myself. I was building Formspec, which uses AI to make forms and workflows, and I
          wanted to turn a regulation’s requirements into a form people could fill out. Reading the
          regulation wasn’t enough. I also had to know which laws and rules affect it, and whether
          something had blocked or replaced it. Policy analysts often know that from experience.
        </p>
        <p>
          {SITE_NAME} is where I’m connecting those records, for people and for the AI apps they use. Ask
          your own questions, find something interesting and see how government affects you.
        </p>
      </AboutSection>

      <AboutSection title="What the data covers">
        <p>
          {liveDdkIndex
            ? `The data has ${formatCatalogSize(liveDdkIndex)}, in eight areas:`
            : 'The data has hundreds of tables, in eight areas:'}
        </p>
        <ul className="list-disc space-y-1 pl-5">
          {COVERAGE.map(({ subject, records }) => (
            <li key={subject}>
              <strong className="font-semibold text-ink">{subject}:</strong>{' '}
              <GlossaryText text={records} />
            </li>
          ))}
        </ul>
        {connectionCount && (
          <p>
            It also has <a href="#/entities" className={LINK_CLASS}>{connectionCount} connections</a>{' '}
            between people, companies and agencies, such as who owns a company or lobbies for it.
          </p>
        )}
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

      <AboutSection title={`How to use ${SITE_NAME}`}>
        <Steps>
          <li>
            <strong className="font-semibold text-ink">Know the name? Search for it.</strong> Type a
            lawmaker, an agency, a state’s senators, or a bill number such as H.R. 1. Search doesn’t
            find most bills by their title yet.
          </li>
          <li>
            <strong className="font-semibold text-ink">Not sure? Browse.</strong>{' '}
            <a href="#/topics" className={LINK_CLASS}>Topics</a> cover subjects such as health.{' '}
            <a href="#/dashboards" className={LINK_CLASS}>Dashboards</a> answer big questions, such as
            what the government spends.{' '}
            <a href="#/entities" className={LINK_CLASS}>{ENTITIES_PAGE_NAME}</a> shows who
            owns, leads and lobbies for a company, and how two names are linked, including lawmakers,
            judges and agencies.{' '}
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
            charts name their source, and many records link to the official one. The code is public too, so you can
            check how a figure was counted.
            <span className="block">
              <ExternalLink href={SITE_CODE_URL}>Code on GitHub</ExternalLink>
            </span>
          </li>
        </Steps>
      </AboutSection>

      <AboutSection title={ABOUT_PAGES['use-ai'].title}>
        <p>{ABOUT_PAGES['use-ai'].summary}</p>
        <p>
          <a href={AI_GUIDE_HREF} className={LINK_CLASS}>Read the AI guide</a>
        </p>
        <p>The data can answer far more than any one page shows. Pick a question, then paste our
          prompt into your AI app.</p>
        <AskAiQuestionList questions={ABOUT_AI_QUESTIONS} />
      </AboutSection>

      <AboutSection title={ABOUT_PAGES['more-help'].title}>
        <p>{ABOUT_PAGES['more-help'].summary}</p>
        <p>
          <a href="#/about/more-help" className={LINK_CLASS}>Contact TealWolf or see the sister projects</a>
        </p>
      </AboutSection>

      <AboutSection title="Report a mistake">
        <p>
          Tell us which page is wrong and what it should say. You don’t need an account.
          Reports are public, so leave out private details.
        </p>
        <a href="#/report" className={`inline-flex min-h-11 sm:min-h-7 items-center ${LINK_CLASS}`}>Report a mistake</a>
      </AboutSection>

      <NextQuestions heading={`More to see on ${SITE_NAME}`} questions={withGeneralQuestions([], '#/about')} />
    </AboutFrame>
  );
}
