import { BookOpen, Building2, ExternalLink, ScrollText } from 'lucide-react';
import type { EntityArchetypeId } from '../../../types/navigation';
import type {
  ExecutiveOrderDocumentContent,
  ExecutiveOrderReferenceItem,
} from '../../../types/entities';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer';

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

export interface EoReferencesSectionProps {
  content: ExecutiveOrderDocumentContent;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
}

export function EoReferencesSection({
  content,
  onOpenArchetype,
}: EoReferencesSectionProps) {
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
            Departments, prior executive orders, and statutory authorities extracted directly from the published order text.
          </p>
        </div>
      </div>

      <div className={outerGridClass}>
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
                    onClick={() => onOpenArchetype('executive-order', ref.eoNumber)}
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
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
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
    </section>
  );
}
