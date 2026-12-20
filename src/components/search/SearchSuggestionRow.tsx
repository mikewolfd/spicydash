import { ArrowRight, ExternalLink } from 'lucide-react';
import type { SearchDropdownItem } from '../../hooks/useSearchBarState';
import {
  formatDisplayRecordTitle,
  getArchetypeVisual,
  getPillarVisual,
  getTopicVisual,
} from '../../utils/dataTypeVisuals';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../../utils/destinationModel';

export interface SearchSuggestionRowProps {
  item: SearchDropdownItem;
  onSelect: (item: SearchDropdownItem) => void;
  onClose: () => void;
}

export function SearchSuggestionRow({
  item,
  onSelect,
  onClose,
}: SearchSuggestionRowProps) {
  const vis =
    item.kind === 'archetype'
      ? getArchetypeVisual(item.archetype, { isIdentifier: item.isIdentifier })
      : item.kind === 'insight'
        ? getPillarVisual(item.insight.pillar)
        : getTopicVisual();
  const ItemIcon = vis.Icon;

  const isExternal = item.kind === 'archetype' && Boolean(item.externalUrl);
  const href = isExternal
    ? item.kind === 'archetype'
      ? item.externalUrl!
      : '#'
    : item.kind === 'archetype'
      ? buildDestinationHref({
          kind: 'archetype',
          archetype: item.archetype,
          key: item.entityKey,
        })
      : item.kind === 'insight'
        ? buildDestinationHref({
            kind: 'dashboard',
            insightId: item.insight.id,
          })
        : buildDestinationHref({
            kind: 'topic',
            topicId: item.topic.id,
          });

  return (
    <li>
      <a
        href={href}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noopener noreferrer' : undefined}
        onMouseDown={(e) => {
          if (!isExternal && isPlainLeftClick(e)) {
            e.preventDefault();
          }
        }}
        onClick={(e) => {
          if (isExternal) {
            onClose();
            return;
          }
          if (!isPlainLeftClick(e)) {
            onClose();
            return;
          }
          e.preventDefault();
          onSelect(item);
        }}
        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-sage-tint focus-visible:bg-sage-soft focus-visible:outline-offset-[-3px]"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <span
            style={{
              backgroundColor: vis.bgHex,
              color: vis.textHex,
              borderColor: vis.borderHex,
            }}
            className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border"
            aria-hidden="true"
          >
            <ItemIcon className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div
              className={`truncate text-sm font-semibold text-[#1a211d] ${
                isExternal
                  ? ''
                  : 'underline decoration-[#245c3a]/40 underline-offset-2'
              }`}
            >
              {formatDisplayRecordTitle(item.title)}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
              <span style={{ color: vis.textHex }} className="font-semibold">
                {item.categoryLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-xs text-[#4f6055]">
                {item.matchHint}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{item.subtitle}</span>
            </div>
          </div>
        </div>
        {isExternal ? (
          <ExternalLink
            className="h-4 w-4 shrink-0 text-[#245c3a]"
            aria-hidden="true"
          />
        ) : (
          <ArrowRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
        )}
      </a>
    </li>
  );
}
