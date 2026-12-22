import { useState } from 'react';
import { BookOpen, Building2, ScrollText } from 'lucide-react';
import type {
  ExecutiveOrderDocumentContent,
  ExecutiveOrderReferenceItem,
} from '../../../types/entities';
import { splitExecutiveOrderReferences } from '../../../utils/executiveOrderParser';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer';
import { CivicLink } from '../../CivicLink';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { ExternalLink } from '../../ui/ExternalLink';
import { StatusBadge, type StatusTone } from '../../ui/StatusBadge';

function getRelationTone(relation: ExecutiveOrderReferenceItem['relation']): StatusTone {
  switch (relation) {
    case 'Revokes':
    case 'Revoked by':
      return 'err';
    case 'Revokes in part':
    case 'Revoked in part by':
    case 'Suspends':
    case 'Suspended by':
    case 'Supersedes':
    case 'Superseded by':
      return 'warn';
    case 'Amends':
    case 'Amended by':
      return 'info';
    default:
      return 'neutral';
  }
}

const INITIAL_ORDERS = 12;

const LIST_HEADING_CLASS = 'flex items-center gap-1.5 text-xs font-semibold text-ink-secondary';

/** One list of executive orders with how each relates to the order on this page. */
function OrderReferenceList({
  heading,
  orders,
}: {
  heading: string;
  orders: ExecutiveOrderReferenceItem[];
}) {
  const [showAll, setShowAll] = useState(false);
  if (orders.length === 0) return null;
  const visible = showAll ? orders : orders.slice(0, INITIAL_ORDERS);
  const hiddenCount = orders.length - INITIAL_ORDERS;
  return (
    <div>
      <h3 className={LIST_HEADING_CLASS}>
        <ScrollText className="h-4 w-4 text-link shrink-0" aria-hidden="true" />
        <span>
          {heading} ({orders.length})
        </span>
      </h3>
      <ul className="mt-2.5 space-y-2">
        {visible.map((ref) => (
          <li key={`${ref.eoNumber}-${ref.relation}`}>
            <div className="rounded-md border border-line bg-paper px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <CivicLink
                  text={`EO ${ref.eoNumber}`}
                  destination={{
                    kind: 'archetype',
                    archetype: 'executive-order',
                    key: ref.eoNumber,
                  }}
                  className="font-mono text-xs font-semibold whitespace-nowrap"
                />
                <StatusBadge tone={getRelationTone(ref.relation)}>{ref.relation}</StatusBadge>
              </div>
              {ref.context && (
                <p className="mt-1 text-xs leading-snug text-ink-secondary">{ref.context}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {hiddenCount > 0 && (
        <div className="mt-2.5">
          <Button variant="secondary" size="compact" onClick={() => setShowAll((v) => !v)}>
            {showAll
              ? `Show first ${INITIAL_ORDERS} orders`
              : `Show ${hiddenCount} more ${hiddenCount === 1 ? 'order' : 'orders'}`}
          </Button>
        </div>
      )}
    </div>
  );
}

const GRID_CLASSES: Record<number, string> = {
  1: 'mt-5 grid grid-cols-1 gap-6',
  2: 'mt-5 grid grid-cols-1 lg:grid-cols-2 gap-6',
  3: 'mt-5 grid grid-cols-1 lg:grid-cols-3 gap-6',
  4: 'mt-5 grid grid-cols-1 lg:grid-cols-2 gap-6',
};

export interface EoReferencesSectionProps {
  content: ExecutiveOrderDocumentContent;
  /** Number of the order on this page, which tells earlier orders from later ones. */
  orderNumber: string;
}

export function EoReferencesSection({ content, orderNumber }: EoReferencesSectionProps) {
  const [showAllStatutes, setShowAllStatutes] = useState(false);
  const visibleStatutes =
    showAllStatutes || content.citedStatutes.length <= 3
      ? content.citedStatutes
      : content.citedStatutes.slice(0, 3);
  const { mentioned, later } = splitExecutiveOrderReferences(content.referencedOrders, orderNumber);
  const refGroupCount = [
    content.mentionedAgencies.length > 0,
    later.length > 0,
    mentioned.length > 0,
    content.citedStatutes.length > 0,
  ].filter(Boolean).length;

  const singleGroupListClass =
    refGroupCount === 1
      ? 'mt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2'
      : 'mt-2.5 space-y-2';

  return (
    <Card as="section" ariaLabel="Orders, agencies and laws connected to this executive order">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-line-subtle">
        <div>
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            Connected orders, agencies and laws
          </h2>
          <p className="mt-0.5 text-sm text-ink-secondary">
            What the order names in its text, and what later orders did to it.
          </p>
        </div>
      </div>

      <div className={GRID_CLASSES[refGroupCount]}>
        {/* First, so a reader sees at once that the order was revoked or changed */}
        <OrderReferenceList heading="What happened to this order later" orders={later} />

        {content.mentionedAgencies.length > 0 && (
          <div>
            <h3 className={LIST_HEADING_CLASS}>
              <Building2 className="h-4 w-4 text-link shrink-0" aria-hidden="true" />
              <span>Federal agencies named ({content.mentionedAgencies.length})</span>
            </h3>
            <ul className={singleGroupListClass}>
              {content.mentionedAgencies.map((ag) => (
                <li key={`${ag.key}-${ag.name}`}>
                  {ag.key === ag.name ? (
                    // The parser found the name but no registry ID, so there is no page to open.
                    <span className="flex w-full min-h-11 sm:min-h-9 items-center rounded-md border border-line bg-paper px-3 py-2 text-xs font-medium text-ink">
                      {ag.name}
                    </span>
                  ) : (
                    <CivicLink
                      text={ag.name}
                      destination={{ kind: 'archetype', archetype: 'federal-agency', key: ag.key }}
                      className="w-full rounded-md border border-line bg-paper px-3 py-2 text-xs font-medium hover:border-accent-line"
                    />
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <OrderReferenceList heading="Orders this one mentions" orders={mentioned} />

        {content.citedStatutes.length > 0 && (
          <div>
            <h3 className={LIST_HEADING_CLASS}>
              <BookOpen className="h-4 w-4 text-link shrink-0" aria-hidden="true" />
              <span>Statutes and rules cited ({content.citedStatutes.length})</span>
            </h3>
            <ul className="mt-2.5 space-y-2">
              {visibleStatutes.map((cit) => {
                const official = composeOfficialSourceLink(cit);
                return (
                  <li key={cit}>
                    {official ? (
                      <ExternalLink
                        href={official.url}
                        variant="plain"
                        ariaLabel={official.label}
                        className="flex min-h-11 sm:min-h-9 items-center justify-between gap-2 rounded-md border border-line bg-paper px-3 py-2 text-xs font-mono text-link hover:border-accent-line transition-colors"
                      >
                        <span className="break-words">{cit}</span>
                      </ExternalLink>
                    ) : (
                      <div className="rounded-md border border-line bg-paper px-3 py-2 text-xs font-mono text-ink">
                        {cit}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {content.citedStatutes.length > 3 && (
              <div className="mt-2.5">
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => setShowAllStatutes((v) => !v)}
                >
                  {showAllStatutes
                    ? 'Show first 3 citations'
                    : `Show ${content.citedStatutes.length - 3} more citations`}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
