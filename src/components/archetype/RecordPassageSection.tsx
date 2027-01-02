import { SITE_NAME } from '../../data/siteName';
import type { RecordPassage } from '../../types/entities';
import { Card } from '../ui/Card';
import { ClampedCell } from '../ui/ClampedCell';
import { ExternalLink } from '../ui/ExternalLink';
import { GlossaryText } from '../ui/TermDef';
import { StatutoryTextSection } from './StatutoryTextSection';

/** A short line without a full stop names what follows, such as "What GAO Found". */
const isHeading = (paragraph: string): boolean => paragraph.length <= 60 && !/[.?!:;,)”"…]$/.test(paragraph);

/** What the source itself says about a record, as text to read. */
export function RecordPassageSection({ passage }: { passage: RecordPassage }) {
  if (passage.statutory) {
    return <StatutoryTextSection passage={passage} />;
  }
  const { id, title, credit, paragraphs, isCut, more } = passage;
  return (
    <Card id={id} className="scroll-mt-24">
      <h2 className="font-editorial text-xl font-semibold text-ink">{title}</h2>
      <div className="mt-3 max-w-prose text-base leading-relaxed text-ink">
        <ClampedCell clampClass="line-clamp-12">
          {paragraphs.map((paragraph, i) => (
            <p key={i} className={`${i > 0 ? 'mt-3' : ''} ${isHeading(paragraph) && paragraphs.length > 1 ? 'font-semibold' : ''}`.trim()}>
              <GlossaryText text={paragraph} />
            </p>
          ))}
        </ClampedCell>
      </div>
      <p className="mt-3 text-sm text-ink-secondary">
        {credit}
        {isCut && ` ${SITE_NAME} has only the beginning.`}
        {isCut && more && (
          <>
            {' '}
            <ExternalLink href={more.url}>{more.label}</ExternalLink>
          </>
        )}
      </p>
    </Card>
  );
}
