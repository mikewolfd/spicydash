import type { EntityArchetypeId } from '../../types/navigation';
import type { ExecutiveOrderDocumentContent } from '../../types/entities';
import { Notice } from '../ui/Notice';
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
    <div id="executive-order-document" className="scroll-mt-24 space-y-6">
      {(content.dispositionNotes || content.eoNotes) && (
        <section aria-label="Legal disposition notes">
          <Notice
            tone="warn"
            role="note"
            title="Federal Register disposition and legal notes"
          >
            {content.dispositionNotes && (
              <p className="leading-relaxed">{content.dispositionNotes}</p>
            )}
            {content.eoNotes && content.eoNotes !== content.dispositionNotes && (
              <p className="mt-1 leading-relaxed">{content.eoNotes}</p>
            )}
          </Notice>
        </section>
      )}

      {hasReferences && (
        <EoReferencesSection content={content} onOpenArchetype={onOpenArchetype} />
      )}

      {hasDocumentText && <EoDocumentBodySection content={content} />}
    </div>
  );
}
