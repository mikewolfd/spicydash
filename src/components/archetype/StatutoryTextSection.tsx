import { useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight } from 'lucide-react';
import type { RecordPassage } from '../../types/entities';
import {
  countNodeWords,
  FULL_STATUTE_WORD_THRESHOLD,
  parseStatutoryText,
  type StatutoryNode,
  type StatutoryToken,
} from '../../utils/statutoryText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ExternalLink } from '../ui/ExternalLink';
import { Notice } from '../ui/Notice';

/** 6-level hanging indentation using standard CL-VIS-1 Tailwind spacing (no arbitrary brackets). */
const LEVEL_INDENT_CLASS: Readonly<Record<StatutoryNode['level'], string>> = {
  0: 'pl-0',
  1: 'pl-4 sm:pl-6',
  2: 'pl-8 sm:pl-12',
  3: 'pl-12 sm:pl-18',
  4: 'pl-16 sm:pl-24',
  5: 'pl-20 sm:pl-30',
};

const PREVIEW_TARGET_WORDS = 420;

function StatutoryTokens({
  tokens,
  onSelectFootnote,
}: {
  tokens: StatutoryToken[];
  onSelectFootnote: (marker: string) => void;
}) {
  return (
    <>
      {tokens.map((token, idx) =>
        token.kind === 'text' ? (
          <span key={idx}>{token.value}</span>
        ) : (
          <sup key={idx} className="ml-0.5 whitespace-nowrap align-super font-mono text-xs">
            <a
              href={`#usc-note-${token.marker}`}
              onClick={(e) => {
                e.preventDefault();
                onSelectFootnote(token.marker);
              }}
              aria-label={`Editorial note ${token.marker}`}
              className="font-semibold text-link underline-offset-2 hover:underline"
            >
              [{token.marker}]
            </a>
          </sup>
        )
      )}
    </>
  );
}

function StatutoryNodeRow({
  node,
  onSelectFootnote,
}: {
  node: StatutoryNode;
  onSelectFootnote: (marker: string) => void;
}) {
  const indent = LEVEL_INDENT_CLASS[node.level];
  const isTopSubsection = node.level === 0 && Boolean(node.marker);
  const topSpacing = isTopSubsection ? 'mt-5 first:mt-0' : node.heading ? 'mt-3.5 first:mt-0' : 'mt-2.5 first:mt-0';

  if (node.heading && !node.body) {
    const HeadingTag = node.level === 0 ? 'h3' : node.level === 1 ? 'h4' : 'h5';
    return (
      <HeadingTag
        id={node.id}
        className={`${topSpacing} ${indent} scroll-mt-24 font-sans text-base font-semibold leading-snug text-ink`.trim()}
      >
        {node.marker && <span className="mr-1.5 font-mono text-sm font-semibold text-ink-secondary">{node.marker}</span>}
        <span>{node.heading}</span>
      </HeadingTag>
    );
  }

  return (
    <p
      id={node.marker ? node.id : undefined}
      className={`${topSpacing} ${indent} scroll-mt-24 font-sans text-base leading-relaxed text-ink`.trim()}
    >
      {node.marker && (
        <span className="mr-1.5 font-mono text-sm font-semibold text-ink-secondary">{node.marker}</span>
      )}
      {node.heading && (
        <strong className="mr-2 font-semibold text-ink">{node.heading}</strong>
      )}
      {node.body && <StatutoryTokens tokens={node.body} onSelectFootnote={onSelectFootnote} />}
    </p>
  );
}

/** Structured U.S. Code statutory text viewer with 6-level indent, outline, notes warning, and footnotes. */
export function StatutoryTextSection({ passage }: { passage: RecordPassage }) {
  const { id, title, credit, more, statutory } = passage;
  const rawText = statutory?.rawText ?? passage.paragraphs.join('\n');
  const parsed = useMemo(() => parseStatutoryText(rawText), [rawText]);
  const isLong = parsed.wordCount >= FULL_STATUTE_WORD_THRESHOLD;
  const [expanded, setExpanded] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);

  const visibleNodes = useMemo(() => {
    if (!isLong || expanded) return parsed.nodes;
    const shown: StatutoryNode[] = [];
    let words = 0;
    for (const node of parsed.nodes) {
      const nodeWords = countNodeWords(node);
      if (shown.length > 0 && words + nodeWords > PREVIEW_TARGET_WORDS) break;
      shown.push(node);
      words += nodeWords;
    }
    return shown;
  }, [isLong, expanded, parsed.nodes]);

  const hiddenWordCount = useMemo(() => {
    if (!isLong || expanded) return 0;
    const shownWords = visibleNodes.reduce((sum, node) => sum + countNodeWords(node), 0);
    return Math.max(0, parsed.wordCount - shownWords);
  }, [isLong, expanded, visibleNodes, parsed.wordCount]);

  const handleSelectFootnote = (marker: string) => {
    setNotesOpen(true);
    const el = document.getElementById(`usc-note-${marker}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleJumpOutline = (targetId: string) => {
    if (isLong && !expanded) setExpanded(true);
    requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const officialUrl = statutory?.officialUrl ?? more?.url;
  const editionLabel = statutory?.edition ? ` (through P.L. ${statutory.edition})` : '';
  const showOutline = parsed.outline.length >= 2;

  return (
    <Card id={id} className="scroll-mt-24">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-baseline sm:justify-between">
        <h2 className="font-editorial text-xl font-semibold text-ink">{title}</h2>
        <span className="font-mono text-xs text-ink-secondary tabular-nums">
          {parsed.wordCount.toLocaleString('en-US')} words
        </span>
      </div>

      {statutory?.notesOmitted && (
        <Notice
          tone="warn"
          role="note"
          title={`Statutory text only${editionLabel} — Notes omitted`}
          className="mt-3"
        >
          <span>
            Effective dates, sunsets, transition rules, and inflation adjustments live in Statutory Notes
            {officialUrl ? (
              <>
                {' '}
                on <ExternalLink href={officialUrl}>uscode.house.gov</ExternalLink>.
              </>
            ) : (
              ' on uscode.house.gov.'
            )}
          </span>
        </Notice>
      )}

      <div className={`mt-5 grid gap-8 ${showOutline ? 'lg:grid-cols-4' : ''}`.trim()}>
        <div className={showOutline ? 'min-w-0 lg:col-span-3' : 'min-w-0 max-w-prose'}>
          <div className="max-w-prose">
            {visibleNodes.map((node) => (
              <StatutoryNodeRow
                key={node.id}
                node={node}
                onSelectFootnote={handleSelectFootnote}
              />
            ))}
          </div>

          {isLong && (
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line-subtle pt-4">
              <Button
                variant="secondary"
                aria-expanded={expanded}
                onClick={() => setExpanded((prev) => !prev)}
                className="min-h-11"
              >
                {expanded
                  ? 'Show opening subsections only'
                  : `Show full statute (${hiddenWordCount.toLocaleString('en-US')} more words)`}
              </Button>
              {!expanded && (
                <span className="text-xs text-ink-secondary tabular-nums">
                  Showing first {(parsed.wordCount - hiddenWordCount).toLocaleString('en-US')} of{' '}
                  {parsed.wordCount.toLocaleString('en-US')} words.
                </span>
              )}
            </div>
          )}

          {parsed.footnotes.length > 0 && (
            <div className="mt-6 rounded-md border border-line bg-subtle">
              <button
                type="button"
                aria-expanded={notesOpen}
                onClick={() => setNotesOpen((prev) => !prev)}
                className="flex min-h-11 w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-semibold text-ink hover:bg-tint cursor-pointer"
              >
                {notesOpen ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
                )}
                <BookOpen className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
                <span>Statutory &amp; editorial notes ({parsed.footnotes.length})</span>
              </button>
              {notesOpen && (
                <ol className="space-y-2 border-t border-line-subtle px-4 py-3 text-sm text-ink-secondary">
                  {parsed.footnotes.map((marker) => (
                    <li key={marker} id={`usc-note-${marker}`} className="scroll-mt-24">
                      <span className="mr-1.5 font-mono font-semibold text-ink">[{marker}]</span>
                      OLRC inline reference note {marker}. Note text is omitted from the bulk XML extract.
                      {officialUrl && (
                        <>
                          {' '}
                          <ExternalLink href={officialUrl}>Read the full note on uscode.house.gov</ExternalLink>.
                        </>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>

        {showOutline && (
          <aside
            aria-label="Subsection outline"
            className="hidden lg:block lg:sticky lg:top-24 lg:self-start border-l border-line-subtle pl-4"
          >
            <div className="text-xs font-semibold text-ink-secondary">Subsections</div>
            <ol className="mt-2 space-y-1.5 text-sm">
              {parsed.outline.map((entry) => (
                <li key={entry.id}>
                  <a
                    href={`#${entry.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      handleJumpOutline(entry.id);
                    }}
                    className="block rounded-sm py-1 text-link hover:bg-subtle hover:underline underline-offset-2"
                  >
                    {entry.label}
                  </a>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>

      <p className="mt-5 border-t border-line-subtle pt-3 text-sm text-ink-secondary">
        {credit}
        {officialUrl && (
          <>
            {' '}
            <ExternalLink href={officialUrl}>{more?.label ?? 'Read on uscode.house.gov'}</ExternalLink>
          </>
        )}
      </p>
    </Card>
  );
}
