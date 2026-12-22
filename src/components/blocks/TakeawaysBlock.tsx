import { Card } from '../ui/Card';
import { SectionHeader } from '../ui/SectionHeader';
import { GlossaryText } from '../ui/TermDef';

/** The page's other computed findings and the limits of its data, one sentence each. */
export function TakeawaysBlock({ takeaways }: { takeaways: string[] }) {
  if (takeaways.length === 0) return null;
  return (
    <Card>
      <SectionHeader title="What else to know" />
      <ul className="mt-3 max-w-prose list-disc space-y-2 pl-5 font-sans text-sm leading-relaxed text-ink-secondary">
        {takeaways.map((takeaway) => (
          <li key={takeaway}>
            <GlossaryText text={takeaway} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
