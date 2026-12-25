import type { ReactNode } from 'react';
import type { EvidenceReceipt } from '../../types/spicyEntities.ts';
import { formatEntityName } from '../../utils/entities/format.ts';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { GlossaryText } from '../ui/TermDef.tsx';
import { EntityLink } from './EntityLink.tsx';
import { EvidenceReceiptList } from './EvidenceReceiptList.tsx';
import { MetaLine } from './MetaLine.tsx';

export const LIST_ROW_CLASS = 'px-4 py-3 sm:px-5';

/** Only what is unusual about a connection. The rest need no badge. */
export function ConnectionBadges({
  assumedOpen = false,
  conflict = false,
  lessCertain = false,
}: {
  assumedOpen?: boolean;
  conflict?: boolean;
  lessCertain?: boolean;
}) {
  return (
    <>
      {assumedOpen && <StatusBadge tone="warn">May have ended</StatusBadge>}
      {conflict && <StatusBadge tone="err">Sources disagree</StatusBadge>}
      {lessCertain && <StatusBadge tone="warn">Less certain</StatusBadge>}
    </>
  );
}

/** What a name is to the page's own name, with the filings behind it. */
export function ConnectionRow({
  entityId,
  name,
  relation,
  meta,
  badges,
  loadReceipts,
}: {
  entityId: string;
  name: string;
  /** Read before the name: "Received grant from", "Board director". */
  relation: string;
  meta?: ReadonlyArray<string | null | undefined | false>;
  badges?: ReactNode;
  loadReceipts?: () => Promise<readonly EvidenceReceipt[]>;
}) {
  const heading = (
    <div className="min-w-0">
      <p className="text-xs text-ink-secondary">
        <GlossaryText text={relation} />
      </p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <EntityLink
          entityId={entityId}
          name={name}
          className="inline-flex min-h-11 min-w-0 items-center text-sm font-semibold sm:min-h-6"
        />
        {badges}
      </div>
    </div>
  );
  const details = meta && <MetaLine parts={meta} />;
  if (!loadReceipts) {
    return (
      <>
        {heading}
        {details}
      </>
    );
  }
  return (
    <EvidenceReceiptList
      heading={heading}
      summaryLabel="Filings"
      about={formatEntityName(name)}
      load={loadReceipts}
    >
      {details}
    </EvidenceReceiptList>
  );
}
