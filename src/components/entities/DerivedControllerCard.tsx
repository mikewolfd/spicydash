import { Scale } from 'lucide-react';
import { SITE_NAME } from '../../data/siteName';
import { CONTROL_STATUS_LABELS } from '../../data/spicyEntitiesMeta.ts';
import type { DerivedUltimateController, EvidenceReceipt } from '../../types/spicyEntities.ts';
import { formatEntitySharePct } from '../../utils/entities/format.ts';
import { countOf } from '../../utils/joinNames.ts';
import { Card } from '../ui/Card.tsx';
import { SectionHeader } from '../ui/SectionHeader.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { GlossaryText } from '../ui/TermDef.tsx';
import { EntityLink } from './EntityLink.tsx';
import { EvidenceReceiptList } from './EvidenceReceiptList.tsx';

/** Who controls a company through others. Our own sum, so it says so before anything else. */
export function DerivedControllerCard({
  controller,
  loadReceipts,
}: {
  controller: DerivedUltimateController;
  loadReceipts?: (relationshipKeys: readonly string[]) => Promise<EvidenceReceipt[]>;
}) {
  const status = CONTROL_STATUS_LABELS[controller.controlStatus];
  const topId = controller.ultimateControllerEntityId;
  return (
    <div data-assertion-basis="derived">
      <Card className="space-y-4">
        <SectionHeader
          title="Who is in control at the top"
          subtitle="We added up the shares in ownership filings. No single filing says this."
          action={
            <StatusBadge tone="info" icon={<Scale className="h-3.5 w-3.5" aria-hidden="true" />}>
              Worked out by {SITE_NAME}
            </StatusBadge>
          }
        />
        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold text-ink-muted">
              <GlossaryText text="Ultimate controller" as="label" />
            </dt>
            <dd className="mt-1 text-ink">
              {topId ? (
                <EntityLink
                  entityId={topId}
                  name={controller.ultimateControllerName ?? topId}
                  className="inline-flex min-h-11 items-center text-base font-semibold sm:min-h-7"
                />
              ) : (
                <GlossaryText text="No outside owner holds enough to be in control." />
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-ink-muted">
              <GlossaryText text="Integrated share" as="label" />
            </dt>
            <dd className="mt-1 text-ink">
              <span className="font-mono text-base font-semibold tabular-nums">
                {formatEntitySharePct(controller.integratedOwnershipShare)}
              </span>
              <span className="block text-xs text-ink-secondary">
                Control starts at {Math.round(controller.alphaThreshold * 100)}%
                {controller.weightsNormalized && '. Shares were adjusted to add up to 100%'}
              </span>
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold text-ink-muted">Kind of control</dt>
            <dd className="mt-1 text-ink">
              <span className="font-medium">
                <GlossaryText text={status.label} as="label" />
              </span>
              <span className="block text-xs leading-relaxed text-ink-secondary">
                <GlossaryText text={`${status.detail} ${countOf(controller.hopCount, 'step')} up.`} />
              </span>
            </dd>
          </div>
          {controller.conduitEntityIds.length > 0 && (
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold text-ink-muted">Companies in between</dt>
              <dd className="mt-1 flex flex-wrap gap-x-4">
                {controller.conduitEntityIds.map((id) => (
                  <EntityLink
                    key={id}
                    entityId={id}
                    name={controller.conduitNames[id] || id}
                    className="inline-flex min-h-11 items-center font-medium sm:min-h-7"
                  />
                ))}
              </dd>
            </div>
          )}
        </dl>
        {loadReceipts && (
          <EvidenceReceiptList
            load={() => loadReceipts(controller.supportingRelationshipKeys)}
            basis="derived"
            summaryLabel={`${countOf(controller.supportingRelationshipKeys.length, 'connection')} behind this`}
          />
        )}
      </Card>
    </div>
  );
}
