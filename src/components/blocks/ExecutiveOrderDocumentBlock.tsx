import { Scale } from 'lucide-react';
import type { EntityArchetypeId } from '../../types/navigation';
import type { ExecutiveOrderDocumentContent } from '../../types/entities';
import { EoDocumentBodySection } from './eo/EoDocumentBodySection';
import { EoReferencesSection } from './eo/EoReferencesSection';

interface ExecutiveOrderDocumentBlockProps {
  content: ExecutiveOrderDocumentContent;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
}

export function ExecutiveOrderDocumentBlock({
  content,
  onOpenArchetype,
}: ExecutiveOrderDocumentBlockProps) {
  const hasReferences =
    content.mentionedAgencies.length > 0 ||
    content.referencedOrders.length > 0 ||
    content.citedStatutes.length > 0;

  const hasDocumentText =
    content.sections.length > 0 || Boolean(content.preamble.trim());

  return (
    <div className="space-y-6">
      {(content.dispositionNotes || content.eoNotes) && (
        <section
          aria-label="Legal disposition notes"
          className="rounded-xl border border-[#e3d3b8] bg-[#fcf8f0] px-5 py-4"
        >
          <div className="flex items-start gap-3">
            <Scale className="mt-0.5 h-4 w-4 shrink-0 text-[#8a5a18]" aria-hidden="true" />
            <div className="space-y-1 text-xs sm:text-sm text-[#3f3422]">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#8a5a18]">
                Federal Register Disposition &amp; Legal Notes
              </div>
              {content.dispositionNotes && (
                <p className="leading-relaxed">{content.dispositionNotes}</p>
              )}
              {content.eoNotes && content.eoNotes !== content.dispositionNotes && (
                <p className="leading-relaxed text-[#5c4d35]">{content.eoNotes}</p>
              )}
            </div>
          </div>
        </section>
      )}

      {hasReferences && (
        <EoReferencesSection content={content} onOpenArchetype={onOpenArchetype} />
      )}

      {hasDocumentText && <EoDocumentBodySection content={content} />}
    </div>
  );
}
