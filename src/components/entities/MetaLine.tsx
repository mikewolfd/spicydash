import { GlossaryText } from '../ui/TermDef.tsx';

/** Facts in one quiet line, with dots between them. */
export function MetaLine({ parts }: { parts: ReadonlyArray<string | null | undefined | false> }) {
  const shown = parts.filter((part): part is string => Boolean(part));
  if (shown.length === 0) return null;
  return (
    <p className="text-xs leading-relaxed text-ink-secondary">
      <GlossaryText text={shown.join(' · ')} />
    </p>
  );
}
