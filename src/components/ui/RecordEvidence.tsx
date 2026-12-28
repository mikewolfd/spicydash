import type { Attribution, Provenance } from '../../types/recordEvidence';
import { creditLine, PROVENANCE_LABEL } from '../../utils/entities/publicRecords';
import { StatusBadge } from './StatusBadge';

const tiers = {
  ASSERTED: ['▪', 'border-ok-line!'],
  DERIVED: ['◇', 'border-info-line!'],
  HYPOTHESIS_SIGNAL: ['△', 'border-dashed border-warn-line!'],
};

export function ProvenanceBadge({ tier }: { tier: Provenance }) {
  const [symbol, border] = tiers[tier];
  return (
    <StatusBadge className={border} icon={<span aria-hidden="true">{symbol}</span>}>
      {PROVENANCE_LABEL[tier]}
    </StatusBadge>
  );
}

export function RecordCredits({ credits }: { credits?: readonly Attribution[] }) {
  return [...new Map(credits?.map((credit) => [credit.group ?? credit.license, credit])).values()].map((credit) => (
    <span className="block text-xs leading-relaxed text-ink-secondary break-words" key={credit.group ?? credit.license}>
      {creditLine(credit)}
    </span>
  ));
}
