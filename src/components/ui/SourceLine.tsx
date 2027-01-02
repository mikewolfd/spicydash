import { findSourceGuideForTable } from '../../data/sourceRegistry';
import { buildAppRouteHash } from '../../utils/destinationModel';
import { formatSourceAttributionLine } from '../../utils/homepageFormatting';

import { GlossarySuppressedProvider } from './TermDef';

export interface SourceLineProps {
  sourceTable?: string;
  fallbackSourceTable?: string;
  dataDateLabel?: string;
  sampledNote?: string;
  className?: string;
}

/** Who published a list or a chart, with a link to the page that explains that source. */
export function SourceLine({ className = 'mt-1', ...source }: SourceLineProps) {
  const attribution = formatSourceAttributionLine(source);
  if (!attribution) return null;
  const guide = findSourceGuideForTable(source.sourceTable || source.fallbackSourceTable || '');
  return (
    <GlossarySuppressedProvider>
      <p className={`font-sans text-xs text-ink-muted ${className}`}>
        {attribution}
        {guide && (
          <>
            {' '}
            <a href={buildAppRouteHash({ kind: 'source', sourceId: guide.id })} className="whitespace-nowrap font-semibold text-link underline-offset-2 hover:underline">
              About this source
            </a>
          </>
        )}
      </p>
    </GlossarySuppressedProvider>
  );
}
