import { creditLine, safeRecordTree } from '../../utils/entities/publicRecords.ts';
import { useState } from 'react';
import { Building2, Landmark, User, type LucideIcon } from 'lucide-react';
import type { DirectoryEntityItem, SpicyEntityKind } from '../../types/spicyEntities.ts';
import { formatEntityKind, formatEntityName } from '../../utils/entities/format.ts';
import { countOf } from '../../utils/joinNames.ts';
import { SuggestionBox } from '../ui/SuggestionBox.tsx';
import { useEntitySearch } from './useEntitySearch.ts';

export const ENTITY_KIND_ICONS: Readonly<Record<SpicyEntityKind, LucideIcon>> = {
  organization: Building2,
  person: User,
  government_unit: Landmark,
};

function describeSearch(status: ReturnType<typeof useEntitySearch>['status'], count: number, typed: string): string {
  if (typed.trim().length < 3) return count > 0 ? 'Names with many connections. Type to find others.' : '';
  if (status === 'failed') return 'The list of names did not load. Type again to retry.';
  if (count > 0) return `${countOf(count, 'suggestion')}. Use the arrow keys to choose one.`;
  if (status === 'searching') return 'Looking for names…';
  return 'No name with a recorded connection matches. Check the spelling, or type fewer words.';
}

/** A box to find a company, agency or person by name. */
export function EntityNameBox({
  id,
  label,
  hideLabel,
  inputSize,
  value,
  examples = [],
  isChosen = false,
  onChangeText,
  onChoose,
}: {
  id: string;
  label: string;
  hideLabel?: boolean;
  inputSize?: 'default' | 'hero';
  value: string;
  /** Suggested while the box is empty. */
  examples?: readonly DirectoryEntityItem[];
  /** The text is a name that the reader already chose, so it needs no suggestions. */
  isChosen?: boolean;
  onChangeText: (text: string) => void;
  onChoose: (item: DirectoryEntityItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const { hits, status } = useEntitySearch(open && !isChosen ? value : '');
  const items = (value.trim() ? hits : examples).filter(safeRecordTree);
  return (
    <SuggestionBox
      id={id}
      label={label}
      hideLabel={hideLabel}
      inputSize={inputSize}
      value={value}
      placeholder="Company, agency or person"
      open={open && !isChosen}
      onOpenChange={setOpen}
      message={describeSearch(status, items.length, value)}
      suggestions={items.map((item) => ({
        id: item.entityId,
        label: formatEntityName(item.canonicalName),
        Icon: ENTITY_KIND_ICONS[item.entityKind],
        detail: [
          item.isTier2Ref ? 'Less certain' : item.entityKind === 'organization' ? '' : formatEntityKind(item.entityKind),
          countOf(item.strictDegree, 'connection'),
          ...item.credits?.map(creditLine) ?? [],
        ]
          .filter(Boolean)
          .join(' · '),
      }))}
      onChangeText={onChangeText}
      onChoose={(chosen) => {
        const item = items.find(({ entityId }) => entityId === chosen);
        if (item) onChoose(item);
      }}
    />
  );
}
