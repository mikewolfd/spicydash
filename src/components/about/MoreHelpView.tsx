import { ABOUT_PAGES } from '../../data/aboutPages';
import { SITE_NAME } from '../../data/siteName';
import { GENERAL_AI_QUESTIONS } from '../../utils/aiQuestions';
import { withGeneralQuestions } from '../../utils/pageNextQuestions';
import { CustomAnalysisNote } from '../CustomAnalysisNote';
import type { PageSearchProps } from '../PageToolbar';
import { SisterSitesList } from '../SisterSites';
import { NextQuestions } from '../ui/NextQuestions';
import { AboutFrame, AboutSection } from './AboutParts';

/** Where to go with what the site does not answer. */
export function MoreHelpView({ onGoHome, ...search }: PageSearchProps & { onGoHome: () => void }) {
  const { title, summary } = ABOUT_PAGES['more-help'];
  return (
    <AboutFrame
      page="more-help"
      search={search}
      shareTitle={title}
      onGoHome={onGoHome}
      intro={
        <p data-lead-insight="true" className="mt-2 max-w-3xl text-base sm:text-lg text-ink leading-relaxed">
          {summary}
        </p>
      }
    >
      <AboutSection title="Data questions and custom analysis">
        <CustomAnalysisNote />
      </AboutSection>

      <AboutSection title="Sister projects">
        <p>These free sites go further into subjects that {SITE_NAME} only touches on.</p>
        <SisterSitesList />
      </AboutSection>

      <NextQuestions askAi={GENERAL_AI_QUESTIONS} questions={withGeneralQuestions([], '#/about/more-help')} />
    </AboutFrame>
  );
}
