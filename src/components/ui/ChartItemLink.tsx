import { ArrowRight } from 'lucide-react';
import type { CivicDestination } from '../../types/navigation';
import { CivicLink } from '../CivicLink';

interface ChartItemLinkProps {
  label: string;
  colKey?: string;
  destination?: CivicDestination;
  targetRecordId?: string;
}

/** The name of a bar or row in a chart, with an arrow when it opens a record. */
export function ChartItemLink({ label, colKey, destination, targetRecordId }: ChartItemLinkProps) {
  return (
    <CivicLink
      text={label}
      colKey={colKey}
      destination={destination}
      targetRecordId={targetRecordId}
      className="inline-flex items-center gap-1 font-semibold"
    >
      <span>{label}</span>
      {targetRecordId && <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
    </CivicLink>
  );
}
