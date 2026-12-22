import { useState } from 'react';
import { BookOpen, Building2, ScrollText } from 'lucide-react';
import type {
  ExecutiveOrderDocumentContent,
  ExecutiveOrderReferenceItem,
} from '../../../types/entities';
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

const CHANGED_THIS_ORDER = new Set<ExecutiveOrderReferenceItem['relation']>([
  'Revoked by',
  'Revoked in part by',
  'Suspended by',
  'Superseded by',
  'Amended by',
]);

/** Orders that changed this one come first, so the short list never hides that it was revoked. */
function changesToThisOrderFirst(
  orders: ExecutiveOrderReferenceItem[]
): ExecutiveOrderReferenceItem[] {
  return [
    ...orders.filter((ref) => CHANGED_THIS_ORDER.has(ref.relation)),
    ...orders.filter((ref) => !CHANGED_THIS_ORDER.has(ref.relation)),
  ];
}

export interface EoReferencesSectionProps {
  content: ExecutiveOrderDocumentContent;
}

export function EoReferencesSection({ content }: EoReferencesSectionProps) {
  const [showAllStatutes, setShowAllStatutes] = useState(false);
  const [showAllOrders, setShowAllOrders] = useState(false);
  const visibleStatutes =
    showAllStatutes || content.citedStatutes.length <= 3
      ? content.citedStatutes
      : content.citedStatutes.slice(0, 3);
  const orders = changesToThisOrderFirst(content.referencedOrders);
  const visibleOrders = showAllOrders ? orders : orders.slice(0, 12);
  const refGroupCount = [
    content.mentionedAgencies.length > 0,
    content.referencedOrders.length > 0,
    content.citedStatutes.length > 0,
  ].filter(Boolean).length;

  const outerGridClass =
    refGroupCount === 1
      ? 'mt-5 grid grid-cols-1 gap-6'
      : refGroupCount === 2
        ? 'mt-5 grid grid-cols-1 lg:grid-cols-2 gap-6'
        : 'mt-5 grid grid-cols-1 lg:grid-cols-3 gap-6';
  const singleGroupListClass =
    refGroupCount === 1
      ? 'mt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2'
      : 'mt-2.5 space-y-2';

  return (
    <Card as="section" ariaLabel="Referenced in this executive order">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-line-subtle">
        <div>
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            Referenced in this order
          </h2>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Departments, prior executive orders, and statutory authorities extracted directly from the published order text.
          </p>
        </div>
      </div>

      <div className={outerGridClass}>
        {content.mentionedAgencies.length > 0 && (
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
              <Building2 className="h-4 w-4 text-link shrink-0" aria-hidden="true" />
              <span>Federal agencies named ({content.mentionedAgencies.length})</span>
            </div>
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

        {content.referencedOrders.length > 0 && (
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
              <ScrollText className="h-4 w-4 text-link shrink-0" aria-hidden="true" />
              <span>Related executive orders ({content.referencedOrders.length})</span>
            </div>
            <ul className="mt-2.5 space-y-2">
              {visibleOrders.map((ref) => (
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
                      <StatusBadge tone={getRelationTone(ref.relation)}>
                        {ref.relation}
                      </StatusBadge>
                    </div>
                    {ref.context && (
                      <p className="mt-1 text-xs leading-snug text-ink-secondary">
                        {ref.context}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {content.referencedOrders.length > 12 && (
              <div className="mt-2.5">
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => setShowAllOrders((v) => !v)}
                >
                  {showAllOrders
                    ? 'Show first 12 orders'
                    : `Show ${content.referencedOrders.length - 12} more orders`}
                </Button>
              </div>
            )}
          </div>
        )}

        {content.citedStatutes.length > 0 && (
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
              <BookOpen className="h-4 w-4 text-link shrink-0" aria-hidden="true" />
              <span>Statutes and rules cited ({content.citedStatutes.length})</span>
            </div>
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
