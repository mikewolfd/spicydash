import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, FileText, Search } from 'lucide-react';
import type { ExecutiveOrderDocumentContent } from '../../../types/entities';

const INITIAL_VISIBLE_SECTIONS = 3;

export interface EoDocumentBodySectionProps {
  content: ExecutiveOrderDocumentContent;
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

  const hasCollapsedSections =
    !cleanFilter && matchedSections.length > INITIAL_VISIBLE_SECTIONS;
  const visibleSections =
    expanded || Boolean(cleanFilter)
      ? matchedSections
      : matchedSections.slice(0, INITIAL_VISIBLE_SECTIONS);

  const handleJumpToSection = (sectionNum: string) => {
    const idx = content.sections.findIndex((s) => s.number === sectionNum);
    if (idx >= INITIAL_VISIBLE_SECTIONS && !expanded) {
      setExpanded(true);
      window.setTimeout(() => {
        document
          .getElementById(`eo-section-${sectionNum}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return;
    }
    document
      .getElementById(`eo-section-${sectionNum}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section
      aria-label="Full executive order text"
      className="rounded-xl border border-[#dfe5dc] bg-white overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6 border-b border-[#edf1eb]">
        <div>
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#245c3a]" aria-hidden="true" />
            <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
              Published Order Text (Federal Register Source Excerpt)
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#4f6055] font-mono tabular-nums">
            {content.sections.length > 0
              ? `${content.sections.length} ${content.sections.length === 1 ? 'section' : 'sections'}`
              : 'Complete text'}
            {content.wordCount > 0
              ? ` · ${content.wordCount.toLocaleString('en-US')} words`
              : ''}
            {content.frCitation ? ` · ${content.frCitation}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {content.sections.length > 0 && (
            <div className="relative">
              <label htmlFor="eo-text-search" className="sr-only">
                Search within this executive order
              </label>
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="eo-text-search"
                type="text"
                value={textFilter}
                onChange={(e) => setTextFilter(e.target.value)}
                placeholder="Search order text..."
                className="w-44 sm:w-52 rounded-md border border-input-border bg-[#fcfcf7] pl-8 pr-2.5 py-1.5 text-xs text-[#1a211d] placeholder:text-muted focus:border-[#245c3a] focus:outline-none"
              />
            </div>
          )}

          {hasCollapsedSections && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3.5 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] transition-colors cursor-pointer"
            >
              {expanded ? (
                <>
                  <span>Show first {INITIAL_VISIBLE_SECTIONS} sections</span>
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              ) : (
                <>
                  <span>Expand all {content.sections.length} sections</span>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {content.sections.length > 1 && (
        <nav
          aria-label="Executive order section outline"
          className="flex flex-wrap items-center gap-1.5 border-b border-[#edf1eb] bg-[#f8faf7] px-5 sm:px-6 py-3"
        >
          {content.sections.map((sec) => (
            <button
              key={`outline-${sec.number}`}
              type="button"
              onClick={() => handleJumpToSection(sec.number)}
              className="rounded border border-[#dfe5dc] bg-white px-2.5 py-1 text-xs text-[#4f6055] hover:border-[#245c3a] hover:text-[#245c3a] transition-colors cursor-pointer"
            >
              <span className="font-mono font-semibold text-[#245c3a]">
                Sec. {sec.number}
              </span>
              {sec.heading && sec.heading !== `Section ${sec.number}` && (
                <span> {sec.heading}</span>
              )}
            </button>
          ))}
        </nav>
      )}

      <div className="p-5 sm:p-7 max-w-4xl space-y-6">
        {content.preamble && (
          <div className="border-l-2 border-[#dfe5dc] pl-4 space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">
              Source excerpt
            </div>
            <p className="text-sm leading-relaxed text-[#4f6055] italic">
              {content.preamble}
            </p>
          </div>
        )}

        <div className="space-y-6">
          {cleanFilter && matchedSections.length === 0 ? (
            <p className="text-sm text-muted">
              No sections in this order contain “{textFilter.trim()}”.
            </p>
          ) : (
            visibleSections.map((sec) => (
              <article
                key={`section-${sec.number}`}
                id={`eo-section-${sec.number}`}
                className="scroll-mt-20 space-y-2.5"
              >
                <h3 className="text-base font-semibold text-[#1a211d] flex items-baseline gap-2">
                  <span className="font-mono text-xs font-semibold uppercase tracking-wide text-[#245c3a] shrink-0">
                    Section {sec.number}
                  </span>
                  {sec.heading && sec.heading !== `Section ${sec.number}` && (
                    <span>{sec.heading}</span>
                  )}
                </h3>
                <div className="space-y-2.5 text-sm leading-relaxed text-[#25302a]">
                  {sec.paragraphs.map((para, pIdx) => (
                    <p key={`s-${sec.number}-p-${pIdx}`}>{para}</p>
                  ))}
                </div>
              </article>
            ))
          )}
        </div>

        {hasCollapsedSections && !expanded && (
          <div className="pt-2 border-t border-[#edf1eb] flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted">
              Showing sections 1 to {INITIAL_VISIBLE_SECTIONS} of {content.sections.length}.
            </p>
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#245c3a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1b472c] transition-colors cursor-pointer"
            >
              <span>
                Read remaining {content.sections.length - INITIAL_VISIBLE_SECTIONS}{' '}
                {content.sections.length - INITIAL_VISIBLE_SECTIONS === 1
                  ? 'section'
                  : 'sections'}
              </span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
