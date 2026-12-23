import type { ReactNode } from 'react';
import { REPORT_MISTAKE_URL, SITE_CODE_URL, SITE_INDEPENDENCE_NOTE, SITE_NAME } from '../data/siteName';
import type { NextQuestionLink } from '../types/entities';
import { DDK_CATALOG_WEB_URL } from '../utils/ddkBridge';
import { withGeneralQuestions } from '../utils/pageNextQuestions';
import { PageToolbar, type PageSearchProps } from './PageToolbar';
import { Breadcrumb } from './ui/Breadcrumb';
import { ExternalLink } from './ui/ExternalLink';
import { NextQuestions } from './ui/NextQuestions';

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

function AboutSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="max-w-3xl space-y-2 text-sm sm:text-base text-ink-secondary leading-relaxed">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

/** What the site is, where its records come from, and how to report a mistake. */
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
            About {SITE_NAME}
          </h1>
          <p data-lead-insight="true" className="mt-2 max-w-3xl text-base sm:text-lg text-ink leading-relaxed">
            {SITE_INDEPENDENCE_NOTE}
          </p>
        </div>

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
