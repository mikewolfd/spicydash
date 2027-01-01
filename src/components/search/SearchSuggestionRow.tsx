import { safeRecordTree } from '../../utils/entities/publicRecords';
import { RecordCredits } from '../ui/RecordEvidence';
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
import { classifySearchResultKind, trackResultClick } from '../../utils/telemetry';

export interface SearchSuggestionRowProps {
  item: SearchDropdownItem;
  rank?: number;
  optionId: string;
  isActive: boolean;
  onHover: () => void;
  onSelect: (item: SearchDropdownItem) => void;
  onClose: () => void;
}

export function SearchSuggestionRow({
  item,
  rank = 1,
  optionId,
  isActive,
  onHover,
  onSelect,
  onClose,
}: SearchSuggestionRowProps) {
  if (!safeRecordTree(item)) return null;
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
    <li
      id={optionId}
      role="option"
      aria-selected={isActive}
      onMouseEnter={onHover}
    >
      <a
        href={href}
        tabIndex={-1}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noopener noreferrer' : undefined}
        onMouseDown={(e) => {
          if (!isExternal && isPlainLeftClick(e)) {
            e.preventDefault();
          }
        }}
        onClick={(e) => {
          trackResultClick({
            surface: 'search_suggest',
            result_kind:
              item.kind === 'insight'
                ? 'dashboard'
                : item.kind === 'topic'
                  ? 'topic'
                  : classifySearchResultKind(item.archetype),
            item_id:
              item.kind === 'insight'
                ? item.insight.id
                : item.kind === 'topic'
                  ? item.topic.id
                  : `${item.archetype}/${item.entityKey}`,
            rank,
          });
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
        className={`flex w-full min-h-11 items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
          isActive ? 'bg-tint' : 'hover:bg-subtle'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <span
            className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-subtle text-ink-secondary"
            aria-hidden="true"
          >
            <ItemIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div
              className={`truncate text-sm font-semibold text-ink ${
                isExternal
                  ? ''
                  : 'underline decoration-accent-line underline-offset-2'
              }`}
            >
              {formatDisplayRecordTitle(item.title)}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-ink-muted">
              <span className="font-semibold text-ink-secondary">
                {item.categoryLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-sans text-xs text-ink-secondary">
                {item.matchHint}
              </span>
              <span aria-hidden="true">·</span>
              {item.kind === 'archetype' && <RecordCredits credits={item.credits} />}
              <span className="truncate">{item.subtitle}</span>
            </div>
          </div>
        </div>
        {isExternal ? (
          <>
            <ExternalLink
              className="h-4 w-4 shrink-0 text-link"
              aria-hidden="true"
            />
            <span className="sr-only"> (opens in new tab)</span>
          </>
        ) : (
          <ArrowRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
        )}
      </a>
    </li>
  );
}
