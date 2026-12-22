import type { DdkTableRef } from '../../types/navigation';
import { formatHumanSourceTableName } from '../../utils/homepageFormatting';
import { Card } from '../ui/Card';
import { SectionHeader } from '../ui/SectionHeader';
import { GlossaryText } from '../ui/TermDef';

const NAMED_SOURCE_LIMIT = 3;

interface KeyFindingsBlockProps {
  findings: string[];
  sources: DdkTableRef[];
  dataDateLabel?: string;
}

function attributionFor(sources: DdkTableRef[], dataDateLabel?: string): string {
  const names = [...new Set(sources.map((s) => formatHumanSourceTableName(s.tableName)))];
  const named = names.slice(0, NAMED_SOURCE_LIMIT).join(', ');
  const others = names.length - NAMED_SOURCE_LIMIT;
  const sourceText = names.length > 1 ? `Sources: ${named}` : `Source: ${named}`;
  return [
    named && (others > 0 ? `${sourceText} and ${others} more listed on this page` : sourceText),
    dataDateLabel,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The computed findings of a dashboard, in sentences, ahead of its charts and tables. */
export function KeyFindingsBlock({
  findings,
  sources,
  dataDateLabel,
}: KeyFindingsBlockProps) {
  if (findings.length === 0) return null;
  const attribution = attributionFor(sources, dataDateLabel);
  return (
    <Card>
      <SectionHeader title="What stands out" />
      <ul className="mt-3 list-disc space-y-2 pl-5 font-sans text-base text-ink marker:text-ink-muted">
        {findings.map((finding) => (
          <li key={finding} className="max-w-prose">
            <GlossaryText text={finding} />
          </li>
        ))}
      </ul>
      {attribution && (
        <p className="mt-3 pt-2.5 border-t border-line-subtle font-sans text-xs text-ink-muted">
          {attribution}
        </p>
      )}
    </Card>
  );
}
