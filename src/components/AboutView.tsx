import { useEffect } from 'react';
import { AI_GUIDE_HREF } from '../config/siteLinks';
import { ABOUT_PAGES } from '../data/aboutPages';
import { jumpToSectionById } from '../utils/destinationModel';
import {
  CONSULTING_CONTACT_URL,
  CONSULTING_NAME,
  CORRECTIONS_EMAIL,
  ENTITIES_PAGE_NAME,
  SITE_CODE_URL,
  SITE_DOMAIN_BOUNDARY,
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

const ABOUT_SECTION_IDS = new Set(['how-to-use', 'funding-and-independence', 'privacy']);

/** What the site is, how to use it, funding/COI independence, privacy/gift-rule clarity, and license/provenance. */
export function AboutView({
  onGoHome,
  liveDdkIndex,
  ...search
}: PageSearchProps & { onGoHome: () => void; liveDdkIndex: LiveDdkIndex | null }) {
  const connectionCount = useConnectionCount();

  useEffect(() => {
    const scrollIfTargeted = () => {
      const query = window.location.hash.split('?')[1] ?? '';
      const target = new URLSearchParams(query).get('section') ?? '';
      if (ABOUT_SECTION_IDS.has(target)) jumpToSectionById(target);
    };
    scrollIfTargeted();
    window.addEventListener('hashchange', scrollIfTargeted);
    return () => window.removeEventListener('hashchange', scrollIfTargeted);
  }, []);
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
          <p className="mt-2 max-w-3xl text-sm text-ink-secondary leading-relaxed">
            {SITE_DOMAIN_BOUNDARY}
          </p>
          <p className="mt-2 max-w-3xl text-sm text-ink-muted leading-relaxed">{SITE_INDEPENDENCE_NOTE}</p>
        </>
      }
    >
      <section
        id="how-to-use"
        aria-labelledby="how-to-use-heading"
        className="scroll-mt-24 max-w-3xl space-y-3 text-sm sm:text-base text-ink-secondary leading-relaxed"
      >
        <h2 id="how-to-use-heading" className="font-editorial font-normal text-xl sm:text-2xl text-ink">
          How to use {SITE_NAME} (no AI required)
        </h2>
        <Steps>
          <li>
            <strong className="font-semibold text-ink">Search by name, title, or federal ID.</strong>{' '}
            Enter a lawmaker, agency, bill number (such as H.R. 1), bill title, RIN, CFR citation, or
            Federal Register document number.
          </li>
          <li>
            <strong className="font-semibold text-ink">Browse and filter dashboards.</strong>{' '}
            <a href="#/dashboards" className={LINK_CLASS}>Dashboards</a> summarize spending, rules,
            lobbying, and courts; <a href="#/topics" className={LINK_CLASS}>Topics</a> group bills
            and open comments by subject; <a href="#/entities" className={LINK_CLASS}>{ENTITIES_PAGE_NAME}</a>{' '}
            links companies, nonprofits, officials, and agencies; <a href="#/activity" className={LINK_CLASS}>Recent activity</a>{' '}
            tracks the latest records.
          </li>
          <li>
            <strong className="font-semibold text-ink">Export CSV, Parquet, or Markdown briefs.</strong>{' '}
            Download filtered tables as CSV, open a firewall-safe Markdown brief via Export &amp;
            Connect, or query full Parquet files directly with DuckDB or Polars.
          </li>
        </Steps>
        <p className="text-sm text-ink-muted">
          Unfamiliar acronym in body text? Tap a dotted underline to read its plain-English definition,
          or browse the <a href="#/glossary" className={LINK_CLASS}>glossary</a>.
        </p>
      </section>

      <section
        id="funding-and-independence"
        aria-labelledby="funding-heading"
        className="scroll-mt-24 max-w-3xl space-y-3 text-sm sm:text-base text-ink-secondary leading-relaxed"
      >
        <h2 id="funding-heading" className="font-editorial font-normal text-xl sm:text-2xl text-ink">
          Funding, conflicts of interest &amp; editorial independence
        </h2>
        <p>
          {SITE_NAME} is an independent public-records project built and self-funded by{' '}
          {CONSULTING_NAME} LLC. It accepts no partisan, campaign, corporate, trade-association, or
          government sponsorship.
        </p>
        <p>
          <strong className="font-semibold text-ink">Zero client influence:</strong> Paid consulting
          clients of {CONSULTING_NAME} have zero role in dashboard selection, ranking, methodology,
          editorial framing, or corrections on {SITE_NAME}.
        </p>
        <p className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <ExternalLink href={CONSULTING_CONTACT_URL}>Contact {CONSULTING_NAME}</ExternalLink>
          <a href="#/about/more-help" className={LINK_CLASS}>See sister projects</a>
        </p>
      </section>

      <section
        id="privacy"
        aria-labelledby="privacy-heading"
        className="scroll-mt-24 max-w-3xl space-y-3 text-sm sm:text-base text-ink-secondary leading-relaxed"
      >
        <h2 id="privacy-heading" className="font-editorial font-normal text-xl sm:text-2xl text-ink">
          Zero-login access, privacy &amp; gift-rule clarity
        </h2>
        <p>
          {SITE_NAME} is free and identical for every member of the public — no login, paywall,
          custom congressional tier, or preferential access (consistent with House Rule XXV, Senate
          Rule XXXV, and 5 CFR 2635.203 public-availability standards).
        </p>
        <p>
          <strong className="font-semibold text-ink">Zero search-query logging:</strong> We do not
          set tracking cookies, log IP addresses, or transmit your search terms. Aggregate anonymous
          telemetry records only non-identifying operational metrics (counts, status, latency, and
          route family).
        </p>
      </section>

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
        <ExternalLink href={DDK_CATALOG_WEB_URL}>Open Data catalog</ExternalLink>
      </AboutSection>

      <AboutSection title="License, methods &amp; SHA-256 provenance">
        <p>
          Compiled tables are published under CC BY 4.0 while upstream official source terms still
          apply. Application source code is public under AGPL-3.0-only, and every catalog release
          pins immutable SHA-256 digests so researchers and journalists can verify exact snapshot
          lineage.
        </p>
        <ExternalLink href={SITE_CODE_URL}>Code on GitHub</ExternalLink>
      </AboutSection>

      <AboutSection title="Report a mistake or suggest a feature">
        <p>
          Send factual corrections publicly via the form below or privately to{' '}
          <a href={`mailto:${CORRECTIONS_EMAIL}`} className={LINK_CLASS}>
            {CORRECTIONS_EMAIL}
          </a>
          . Feature ideas and new dataset requests are tracked separately so data accuracy issues
          stay easy to audit.
        </p>
        <p className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <a href="#/report" className={`inline-flex min-h-11 sm:min-h-7 items-center ${LINK_CLASS}`}>
            Report a mistake
          </a>
          <a href="#/report?about=idea" className={`inline-flex min-h-11 sm:min-h-7 items-center ${LINK_CLASS}`}>
            Suggest a feature idea
          </a>
        </p>
      </AboutSection>

      <AboutSection title={ABOUT_PAGES['use-ai'].title}>
        <p>{ABOUT_PAGES['use-ai'].summary}</p>
        <p>
          <a href={AI_GUIDE_HREF} className={LINK_CLASS}>Read the AI guide</a>
        </p>
        <p>Pick a starter question below, or use Export &amp; Connect for a zero-IT Markdown brief.</p>
        <AskAiQuestionList questions={ABOUT_AI_QUESTIONS} />
      </AboutSection>

      <AboutSection title="Why it exists &amp; who built it">
        <p>
          I’m Mike Deeb. I kept seeing civic-data projects stall for the same reason: federal
          records live across dozens of disconnected sites with incompatible identifiers.{' '}
          {SITE_NAME} connects those records in one place, shows its sources, and explains limits
          plainly so anyone can check the original record themselves.
        </p>
      </AboutSection>

      <NextQuestions heading={`More to see on ${SITE_NAME}`} questions={withGeneralQuestions([], '#/about')} />
    </AboutFrame>
  );
}
