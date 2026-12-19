import { useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Scale,
  ScrollText,
  Search,
} from 'lucide-react';
import type {
  EntityArchetypeId,
  ExecutiveOrderDocumentContent,
  ExecutiveOrderReferenceItem,
} from '../../types/civic';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';

interface ExecutiveOrderDocumentBlockProps {
  content: ExecutiveOrderDocumentContent;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
}

function getRelationTone(relation: ExecutiveOrderReferenceItem['relation']): string {
  switch (relation) {
    case 'Revokes':
      return 'border-[#8c3b23]/30 bg-[#fdf5f3] text-[#8c3b23]';
    case 'Supersedes':
      return 'border-[#964724]/30 bg-[#fbf0ea] text-[#964724]';
    case 'Amends':
      return 'border-[#235070]/30 bg-[#eef4f8] text-[#235070]';
    default:
      return 'border-[#dfe5dc] bg-[#f3f6f1] text-[#4f6055]';
  }
}

export function ExecutiveOrderDocumentBlock({
  content,
  onOpenArchetype,
}: ExecutiveOrderDocumentBlockProps) {
  const [expanded, setExpanded] = useState(false);
  const [textFilter, setTextFilter] = useState('');

  const hasReferences =
    content.mentionedAgencies.length > 0 ||
    content.referencedOrders.length > 0 ||
    content.citedStatutes.length > 0;

  const hasDocumentText =
    content.sections.length > 0 || Boolean(content.preamble.trim());

  const cleanFilter = textFilter.trim().toLowerCase();
  const matchedSections = useMemo(() => {
    if (!cleanFilter) return content.sections;
    return content.sections.filter(
      (sec) =>
        sec.heading.toLowerCase().includes(cleanFilter) ||
        sec.paragraphs.some((p) => p.toLowerCase().includes(cleanFilter))
    );
  }, [content.sections, cleanFilter]);

  const INITIAL_VISIBLE_SECTIONS = 3;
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
    <div className="space-y-6">
      {/* Legal Disposition / Executive Order Status Notes (only when real metadata exists) */}
      {(content.dispositionNotes || content.eoNotes) && (
        <section
          aria-label="Legal disposition notes"
          className="rounded-xl border border-[#e3d3b8] bg-[#fcf8f0] px-5 py-4"
        >
          <div className="flex items-start gap-3">
            <Scale
              className="mt-0.5 h-4 w-4 shrink-0 text-[#8a5a18]"
              aria-hidden="true"
            />
            <div className="space-y-1 text-xs sm:text-sm text-[#3f3422]">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#8a5a18]">
                Federal Register Disposition &amp; Legal Notes
              </div>
              {content.dispositionNotes && (
                <p className="leading-relaxed">{content.dispositionNotes}</p>
              )}
              {content.eoNotes &&
                content.eoNotes !== content.dispositionNotes && (
                  <p className="leading-relaxed text-[#5c4d35]">
                    {content.eoNotes}
                  </p>
                )}
            </div>
          </div>
        </section>
      )}

      {/* Referenced in This Order (Agencies, Prior EOs, Statutes/CFR) */}
      {hasReferences && (
        <section
          aria-label="Referenced in this executive order"
          className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#edf1eb]">
            <div>
              <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                Referenced in This Order
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[#4f6055]">
                Departments, prior executive orders, and statutory authorities
                extracted directly from the published order text.
              </p>
            </div>
          </div>

          {(() => {
            const refGroupCount = [
              content.mentionedAgencies.length > 0,
              content.referencedOrders.length > 0,
              content.citedStatutes.length > 0,
            ].filter(Boolean).length;
            const outerGridClass =
              refGroupCount === 1
                ? 'mt-5 grid grid-cols-1 gap-6'
                : refGroupCount === 2
                  ? 'mt-5 grid grid-cols-1 lg:grid-cols-2 gap-6'
                  : 'mt-5 grid grid-cols-1 lg:grid-cols-3 gap-6';
            const singleGroupListClass =
              refGroupCount === 1
                ? 'mt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2'
                : 'mt-2.5 space-y-1.5';
            return (
              <div className={outerGridClass}>
                {/* Agencies & Departments Named */}
                {content.mentionedAgencies.length > 0 && (
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                      <Building2 className="h-3.5 w-3.5 text-[#245c3a]" aria-hidden="true" />
                      <span>Federal Agencies Named ({content.mentionedAgencies.length})</span>
                    </div>
                    <ul className={singleGroupListClass}>
                  {content.mentionedAgencies.map((ag) => (
                    <li key={`${ag.key}-${ag.name}`}>
                      <button
                        type="button"
                        onClick={() => onOpenArchetype('federal-agency', ag.key)}
                        className="group w-full flex items-center justify-between gap-2 rounded-md border border-[#dfe5dc] bg-[#fcfcf7] px-3 py-2 text-left text-xs font-medium text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] transition-colors cursor-pointer"
                      >
                        <span className="truncate">{ag.name}</span>
                        <span
                          className="shrink-0 text-xs font-semibold text-muted group-hover:text-[#245c3a]"
                          aria-hidden="true"
                        >
                          Profile →
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Prior Executive Orders Referenced */}
            {content.referencedOrders.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                  <ScrollText className="h-3.5 w-3.5 text-[#245c3a]" aria-hidden="true" />
                  <span>Executive Orders Cited ({content.referencedOrders.length})</span>
                </div>
                <ul className="mt-2.5 space-y-2">
                  {content.referencedOrders.map((ref) => (
                    <li key={`${ref.eoNumber}-${ref.relation}`}>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenArchetype('executive-order', ref.eoNumber)
                        }
                        className="w-full rounded-md border border-[#dfe5dc] bg-[#fcfcf7] px-3 py-2 text-left hover:border-[#245c3a] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[#245c3a] whitespace-nowrap">
                            EO {ref.eoNumber}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${getRelationTone(ref.relation)}`}
                          >
                            {ref.relation}
                          </span>
                        </div>
                        {ref.context && (
                          <p className="mt-1 text-xs leading-snug text-[#4f6055] line-clamp-2">
                            {ref.context}
                          </p>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Statutes & CFR Citations */}
            {content.citedStatutes.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                  <BookOpen className="h-3.5 w-3.5 text-[#245c3a]" aria-hidden="true" />
                  <span>Statutes &amp; Rules Cited ({content.citedStatutes.length})</span>
                </div>
                <ul className="mt-2.5 space-y-1.5">
                  {content.citedStatutes.map((cit) => {
                    const official = composeOfficialSourceLink(cit);
                    return (
                      <li key={cit}>
                        {official ? (
                          <a
                            href={official.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={official.label}
                            className="flex items-center justify-between gap-2 rounded-md border border-[#dfe5dc] bg-[#fcfcf7] px-3 py-2 text-xs font-mono text-[#245c3a] hover:border-[#245c3a] transition-colors"
                          >
                            <span className="truncate">{cit}</span>
                            <ExternalLink
                              className="h-3 w-3 shrink-0"
                              aria-hidden="true"
                            />
                          </a>
                        ) : (
                          <div className="rounded-md border border-[#dfe5dc] bg-[#fcfcf7] px-3 py-2 text-xs font-mono text-[#1a211d]">
                            {cit}
                          </div>
                        )}
                      </li>
                    );
                  })}
                    </ul>
                  </div>
                )}
              </div>
            );
          })()}
        </section>
      )}

      {/* Full Readable Executive Order Text */}
      {hasDocumentText && (
        <section
          aria-label="Full executive order text"
          className="rounded-xl border border-[#dfe5dc] bg-white overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6 border-b border-[#edf1eb]">
            <div>
              <div className="flex items-center gap-2">
                <FileText
                  className="h-4 w-4 text-[#245c3a]"
                  aria-hidden="true"
                />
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

          {/* Section Outline Navigation Bar */}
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
                    <span>{' '}{sec.heading}</span>
                  )}
                </button>
              ))}
            </nav>
          )}

          {/* Editorial Document Body */}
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
                  Showing sections 1 to {INITIAL_VISIBLE_SECTIONS} of{' '}
                  {content.sections.length}.
                </p>
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#245c3a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1b472c] transition-colors cursor-pointer"
                >
                  <span>
                    Read remaining{' '}
                    {content.sections.length - INITIAL_VISIBLE_SECTIONS}{' '}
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
      )}
    </div>
  );
}
