import { useId, useState } from 'react';
import { BookOpen, Building2, ScrollText } from 'lucide-react';
import type {
  ExecutiveOrderDocumentContent,
  ExecutiveOrderReferenceItem,
} from '../../../types/entities';
import { splitExecutiveOrderReferences } from '../../../utils/executiveOrderParser';
import { findRecordPage } from '../../../utils/officialRecordLinks';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer';
import { CivicLink } from '../../CivicLink';
import { Card } from '../../ui/Card';
import { ExternalLink } from '../../ui/ExternalLink';
import { ShowMore } from '../../ui/ShowMore';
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

/** The source writes "Revoked by: EO 14178, January 23, 2025", and the row already says all but the date. */
function noteOf({ context, eoNumber, relation }: ExecutiveOrderReferenceItem): string {
  const known = `${relation}: EO ${eoNumber}`.toLowerCase();
  return context.toLowerCase().startsWith(known) ? context.slice(known.length).replace(/^[\s,;.]+/, '') : context;
}

const INITIAL_ORDERS = 12;
const INITIAL_CITATIONS = 3;

const LIST_HEADING_CLASS = 'flex items-center gap-1.5 text-xs font-semibold text-ink-secondary';

/** One list of executive orders with how each relates to the order on this page. */
function OrderReferenceList({
  heading,
  orders,
}: {
  heading: string;
  orders: ExecutiveOrderReferenceItem[];
}) {
  const listId = useId();
  const [visibleCount, setVisibleCount] = useState(INITIAL_ORDERS);
  if (orders.length === 0) return null;
  const visible = orders.slice(0, visibleCount);
  return (
    <div>
      <h3 className={LIST_HEADING_CLASS}>
        <ScrollText className="h-4 w-4 text-link shrink-0" aria-hidden="true" />
        <span>
          {heading} ({orders.length})
        </span>
      </h3>
      <ul id={listId} className="mt-2.5 space-y-2">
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
              {noteOf(ref) && (
                <p className="mt-1 text-xs leading-snug text-ink-secondary">{noteOf(ref)}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <ShowMore
        listId={listId}
        shown={visible.length}
        total={orders.length}
        initial={INITIAL_ORDERS}
        noun={['order', 'orders']}
        listName={heading}
        onChange={setVisibleCount}
        size="compact"
        className="mt-2.5"
      />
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
  const citationsId = useId();
  const [citationCount, setCitationCount] = useState(INITIAL_CITATIONS);
  const visibleStatutes = content.citedStatutes.slice(0, citationCount);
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
            {later.length > 0 ? 'What the order names in its text, and what later orders did to it.' : 'What the order names in its text.'}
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
            <ul id={citationsId} className="mt-2.5 space-y-2">
              {visibleStatutes.map((cit) => {
                const page = findRecordPage(cit);
                const official = page ? null : composeOfficialSourceLink(cit);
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
                        {page ? <CivicLink text={cit} destination={page} /> : cit}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <ShowMore
              listId={citationsId}
              shown={visibleStatutes.length}
              total={content.citedStatutes.length}
              initial={INITIAL_CITATIONS}
              noun={['citation', 'citations']}
              onChange={setCitationCount}
              size="compact"
              className="mt-2.5"
            />
          </div>
        )}
      </div>
    </Card>
  );
}
