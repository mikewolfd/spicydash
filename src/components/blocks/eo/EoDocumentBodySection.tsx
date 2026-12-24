import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, FileText, Search } from 'lucide-react';
import type { ExecutiveOrderDocumentContent, ExecutiveOrderSection } from '../../../types/entities';
import { jumpToSectionById } from '../../../utils/destinationModel';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { ControlRow, TextInput } from '../../ui/ControlRow';

const INITIAL_VISIBLE_SECTIONS = 3;
/** About six minutes of reading. A shorter order shows its first sections right away. */
const LONG_ORDER_WORD_THRESHOLD = 1500;

export interface EoDocumentBodySectionProps {
  content: ExecutiveOrderDocumentContent;
}

/** "6 sections and an annex". An annex is part of the order but not one of its sections. */
function countParts(sections: ExecutiveOrderSection[]): string {
  const numbered = sections.filter((sec) => !sec.label).length;
  const count = `${numbered} ${numbered === 1 ? 'section' : 'sections'}`;
  return sections.some((sec) => sec.label && sec.missingText !== 'all') ? `${count} and an annex` : count;
}

/** What the page holds of the order. It is complete only when no annex page is missing. */
function describeText(sections: ExecutiveOrderSection[]): string {
  const missing = sections.find((sec) => sec.missingText)?.missingText;
  if (sections.length === 0) return 'Complete text';
  if (!missing) return `Complete text in ${countParts(sections)}`;
  return missing === 'all'
    ? `Text of ${countParts(sections)}; the annex was printed as pictures and is not shown`
    : `Text of ${countParts(sections)}; some annex pages were printed as pictures and are not shown`;
}

export function EoDocumentBodySection({ content }: EoDocumentBodySectionProps) {
  const [expanded, setExpanded] = useState(false);
  const [textFilter, setTextFilter] = useState('');

  const cleanFilter = textFilter.trim().toLowerCase();
  const matchedSections = useMemo(() => {
    if (!cleanFilter) return content.sections;
    return content.sections.filter(
      (sec) =>
        sec.heading.toLowerCase().includes(cleanFilter) ||
        sec.paragraphs.some((p) => p.toLowerCase().includes(cleanFilter))
    );
  }, [content.sections, cleanFilter]);

  const isLongOrder =
    content.wordCount > LONG_ORDER_WORD_THRESHOLD && content.sections.length > 0;
  const collapseAllByDefault = isLongOrder && !cleanFilter && !expanded;
  const hasCollapsedSections =
    !cleanFilter &&
    (isLongOrder || matchedSections.length > INITIAL_VISIBLE_SECTIONS);
  const visibleSections =
    expanded || Boolean(cleanFilter)
      ? matchedSections
      : isLongOrder
        ? []
        : matchedSections.slice(0, INITIAL_VISIBLE_SECTIONS);

  const handleJumpToSection = (sectionNum: string) => {
    const idx = content.sections.findIndex((s) => s.number === sectionNum);
    const isCollapsed = !expanded && (isLongOrder || idx >= INITIAL_VISIBLE_SECTIONS);
    if (isCollapsed || cleanFilter) {
      // A text search hides sections that do not match, so clear it before jumping.
      setTextFilter('');
      if (isCollapsed) setExpanded(true);
      window.setTimeout(() => {
        jumpToSectionById(`eo-section-${sectionNum}`);
      }, 60);
      return;
    }
    jumpToSectionById(`eo-section-${sectionNum}`);
  };

  return (
    <Card
      as="section"
      padding="none"
      ariaLabel="Executive order text"
      className="overflow-hidden"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 p-4 sm:p-6 border-b border-line-subtle">
        <div className="min-w-0">
          <div className="flex items-start gap-2">
            <FileText className="h-4 w-4 text-link shrink-0 mt-1" aria-hidden="true" />
            <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
              Order text from the Federal Register
            </h2>
          </div>
          <p className="mt-1 text-xs text-ink-secondary">
            {describeText(content.sections)}
            {content.wordCount > 0
              ? ` · ${content.wordCount.toLocaleString('en-US')} words`
              : ''}
            {content.frCitation && (
              <>
                {' · '}
                <span className="font-mono text-ink-muted">{content.frCitation}</span>
              </>
            )}
            . Title lines, signature images and filing notes are left out.
          </p>
        </div>

        <ControlRow className="shrink-0">
          {content.sections.length > 0 && (
            <div className="relative w-full sm:w-auto">
              <label htmlFor="eo-text-search" className="sr-only">
                Search within this executive order
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <TextInput
                id="eo-text-search"
                type="text"
                value={textFilter}
                onChange={(e) => setTextFilter(e.target.value)}
                placeholder="Search order text..."
                className="w-full sm:w-56 pl-9 pr-3"
              />
            </div>
          )}

          {hasCollapsedSections && (
            <Button
              variant="secondary"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
            >
              {expanded ? (
                <>
                  <span>
                    {isLongOrder
                      ? 'Collapse order text'
                      : `Show first ${INITIAL_VISIBLE_SECTIONS} sections`}
                  </span>
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </>
              ) : (
                <>
                  <span>
                    {isLongOrder
                      ? `Read the order (${countParts(content.sections)})`
                      : `Expand all ${content.sections.length} parts`}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </>
              )}
            </Button>
          )}
        </ControlRow>
      </div>

      {content.sections.length > 1 && (
        <nav
          aria-label="Executive order section outline"
          className="flex flex-wrap items-center gap-2 border-b border-line-subtle bg-subtle px-4 sm:px-6 py-3"
        >
          {content.sections.map((sec) => (
            <button
              key={`outline-${sec.number}`}
              type="button"
              onClick={() => handleJumpToSection(sec.number)}
              className="min-h-11 sm:min-h-8 rounded-sm border border-line bg-card px-2.5 py-1 text-xs text-ink-secondary hover:border-accent-line hover:text-link transition-colors cursor-pointer"
            >
              <span className="font-mono font-semibold text-link">
                {sec.label ?? `Sec. ${sec.number}`}
              </span>
              {sec.heading && sec.heading !== `Section ${sec.number}` && (
                <span> {sec.heading}</span>
              )}
            </button>
          ))}
        </nav>
      )}

      <div className="p-4 sm:p-6 max-w-4xl space-y-6">
        {content.preamble && (
          <div className="border-l-2 border-line pl-4 space-y-1">
            <div className="text-xs font-semibold text-ink-muted">
              {content.sections.length > 0 ? 'Opening text' : 'Order text'}
            </div>
            <p className="text-sm leading-relaxed text-ink-secondary italic">
              {content.preamble}
            </p>
          </div>
        )}

        {visibleSections.length > 0 || (cleanFilter && matchedSections.length === 0) ? (
          <div className="space-y-6">
            {cleanFilter && matchedSections.length === 0 ? (
              <p className="text-sm text-ink-muted">
                No sections in this order contain “{textFilter.trim()}”.
              </p>
            ) : (
              visibleSections.map((sec) => (
                <article
                  key={`section-${sec.number}`}
                  id={`eo-section-${sec.number}`}
                  className="scroll-mt-20 space-y-2.5"
                >
                  <h3 className="text-base font-semibold text-ink flex items-baseline gap-2">
                    <span className="font-mono text-xs font-semibold text-link shrink-0">
                      {sec.label ?? `Section ${sec.number}`}
                    </span>
                    {sec.heading && sec.heading !== `Section ${sec.number}` && (
                      <span>{sec.heading}</span>
                    )}
                  </h3>
                  <div className="space-y-2.5 text-sm leading-relaxed text-ink">
                    {sec.paragraphs.map((para, pIdx) => (
                      <p key={`s-${sec.number}-p-${pIdx}`}>{para}</p>
                    ))}
                  </div>
                </article>
              ))
            )}
          </div>
        ) : null}

        {hasCollapsedSections && !expanded && (
          <div className="pt-3 border-t border-line-subtle flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">
              {collapseAllByDefault
                ? `The text (${countParts(content.sections)}, ${content.wordCount.toLocaleString('en-US')} words) is closed at first. Search above, or choose a section to open it.`
                : `Showing sections 1 to ${INITIAL_VISIBLE_SECTIONS} of ${content.sections.length}.`}
            </p>
            <Button variant="secondary" onClick={() => setExpanded(true)}>
              <span>
                {collapseAllByDefault
                  ? `Read the order (${countParts(content.sections)})`
                  : `Read remaining ${content.sections.length - INITIAL_VISIBLE_SECTIONS} ${
                      content.sections.length - INITIAL_VISIBLE_SECTIONS === 1
                        ? 'section'
                        : 'sections'
                    }`}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
