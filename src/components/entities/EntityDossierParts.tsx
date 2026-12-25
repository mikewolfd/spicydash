import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  ChevronDown,
  ChevronRight,
  Clock,
  Landmark,
  Scale,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react';
import { CONTROL_STATUS_LABELS, EVIDENCE_GRADE_META } from '../../data/spicyEntitiesMeta.ts';
import type {
  CrosswalkChip,
  DerivedUltimateController,
  DossierJudgement,
  DossierLabel,
  DossierLifecycleEvent,
  DossierOwnershipEdge,
  DossierRelationship,
  EntityDossier,
  EvidenceGrade,
  EvidenceReceipt,
} from '../../types/spicyEntities.ts';
import { isPlainLeftClick } from '../../utils/destinationModel.ts';
import {
  entitiesRouteHref,
  formatEntityDateSpan,
  formatEntityEpisodeMeta,
  formatEntityLabelKind,
  formatEntityRelLabel,
  formatEntitySharePct,
  formatEntitySource,
  isSafeHttpsHref,
} from '../../utils/entities/format.ts';
import { formatLifecycleEventKind } from '../../utils/formatters.ts';
import { countOf } from '../../utils/joinNames.ts';
import { formatRecordDate } from '../../utils/recordDates.ts';
import { Card } from '../ui/Card.tsx';
import { StatusBadge, type StatusTone } from '../ui/StatusBadge.tsx';
import { GlossaryText, TermDef } from '../ui/TermDef.tsx';
import { EvidenceReceiptList } from './EvidenceReceiptList.tsx';
import { useLoadOnOpen } from './useLoadOnOpen.ts';

function gradeTone(grade: EvidenceGrade): StatusTone {
  if (grade === 'E1') return 'ok';
  if (grade === 'E2') return 'info';
  if (grade === 'E3') return 'neutral';
  return 'warn';
}

export function EvidenceGradeBadge({
  grade,
  methodVersion,
  rationale,
  inControl = false,
}: {
  grade: EvidenceGrade;
  methodVersion?: string | null;
  rationale?: string | null;
  inControl?: boolean;
}) {
  const meta = EVIDENCE_GRADE_META[grade];
  const titleParts = [`${grade} (${meta.shortLabel})`];
  if (methodVersion) titleParts.push(`Method: ${methodVersion}`);
  if (rationale) titleParts.push(rationale);
  return (
    <span data-evidence-grade={grade.toLowerCase()}>
      <StatusBadge tone={gradeTone(grade)} title={titleParts.join(' · ')}>
        {inControl ? grade : <TermDef term={grade}>{grade}</TermDef>}
      </StatusBadge>
    </span>
  );
}

export function EntityKindBadge({
  kind,
  isTier2Ref,
}: {
  kind: EntityDossier['entityKind'];
  isTier2Ref: boolean;
}) {
  const icon =
    kind === 'person' ? (
      <User className="h-3.5 w-3.5" aria-hidden="true" />
    ) : kind === 'government_unit' ? (
      <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
    ) : (
      <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
    );
  const label =
    kind === 'person'
      ? 'Public person'
      : kind === 'government_unit'
        ? 'Government unit'
        : 'Organization';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge tone="neutral" icon={icon}>
        {label}
      </StatusBadge>
      {isTier2Ref && (
        <StatusBadge tone="warn">
          Less certain identity
        </StatusBadge>
      )}
    </div>
  );
}

export interface IdentifierMatches {
  judgements: readonly DossierJudgement[];
  crosswalk: readonly CrosswalkChip[];
}

/** Other and former names, read when the reader asks: they are in a large table. */
export function OtherNamesBlock({
  loadNames,
  initialNames = null,
}: {
  loadNames?: () => Promise<readonly DossierLabel[]>;
  initialNames?: readonly DossierLabel[] | null;
}) {
  const { open, loaded: names, status, toggle } = useLoadOnOpen(loadNames, initialNames);
  if (!loadNames && !names) return null;
  return (
    <div className="space-y-1.5 pt-1">
      <button
        type="button"
        className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-link cursor-pointer"
        aria-expanded={open}
        onClick={() => void toggle()}
      >
        {open ? <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
        <span>Other and former names{names && names.length > 0 ? ` (${names.length})` : ''}</span>
      </button>
      {open && !names?.length && (
        <p className="text-xs text-ink-secondary" role="status">
          {names
            ? 'These records use no other name.'
            : status === 'failed'
              ? 'This did not load. Open it again to retry.'
              : 'Loading…'}
        </p>
      )}
      {open && names && names.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {names.map((item, idx) => (
            <li
              key={`${item.kind ?? 'alias'}-${item.label}-${item.tenure ?? idx}-${item.validFrom ?? ''}-${item.validThrough ?? ''}`}
              className="inline-flex flex-wrap items-center gap-1.5 rounded-sm border border-line-subtle bg-subtle px-2 py-1 text-xs"
            >
              <span className="font-semibold text-ink-muted">{formatEntityLabelKind(item.kind)}</span>
              <span className="text-ink">{item.label}</span>
              {(item.validFrom || item.validThrough) && (
                <span className="font-mono text-ink-muted">
                  {formatEntityDateSpan(item.validFrom, item.validThrough, true)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CrosswalkChipsBlock({
  crosswalk: numbers,
  loadMatches,
  initialMatches = null,
}: {
  crosswalk: readonly CrosswalkChip[];
  /** Reads how the numbers were matched, when the reader asks. */
  loadMatches?: () => Promise<IdentifierMatches>;
  initialMatches?: IdentifierMatches | null;
}) {
  const { open: judgementsOpen, loaded, status, toggle } = useLoadOnOpen(loadMatches, initialMatches);
  if (numbers.length === 0) return null;
  const crosswalk = loaded?.crosswalk ?? numbers;
  const judgements = loaded?.judgements ?? [];

  return (
    <div className="mt-5 border-t border-line-subtle pt-4 space-y-3">
      <p className="text-xs font-semibold text-ink-muted">
        ID numbers in official records ({crosswalk.length})
      </p>
      <ul className="flex flex-wrap gap-2">
        {crosswalk.map((chip) => {
          const safeHref = isSafeHttpsHref(chip.href) ? chip.href : undefined;
          const inner = (
            <>
              <span className="text-xs font-medium text-ink-secondary">
                <GlossaryText text={chip.label} as="label" inControl={Boolean(safeHref)} />
              </span>
              <code className="font-mono text-xs font-semibold text-ink civic-id-wrap">
                {chip.value}
              </code>
              {chip.evidenceGrade && (
                <EvidenceGradeBadge
                  grade={chip.evidenceGrade}
                  methodVersion={chip.methodVersion}
                  rationale={chip.rationale}
                  inControl={Boolean(safeHref)}
                />
              )}
              {safeHref && <ArrowUpRight className="h-3 w-3 shrink-0 text-link" aria-hidden="true" />}
            </>
          );
          return (
            <li key={`${chip.system}-${chip.value}`}>
              {safeHref ? (
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-subtle px-2.5 py-1 hover:border-accent-line hover:bg-tint transition-colors"
                >
                  {inner}
                  <span className="sr-only"> (opens in new tab)</span>
                </a>
              ) : (
                <span className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line-subtle bg-subtle px-2.5 py-1">
                  {inner}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {(loadMatches || loaded) && (
        <div className="space-y-2 pt-1">
          <button
            type="button"
            className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-link cursor-pointer"
            aria-expanded={judgementsOpen}
            onClick={() => void toggle()}
          >
            {judgementsOpen ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <ShieldCheck className="h-3.5 w-3.5 text-ok-ink" aria-hidden="true" />
            <span>How we matched these ID numbers</span>
          </button>
          {judgementsOpen && judgements.length === 0 && (
            <p className="text-xs text-ink-secondary" role="status">
              {loaded
                ? 'These numbers come straight from the records of this name. No matching was needed.'
                : status === 'failed'
                  ? 'This did not load. Open it again to retry.'
                  : 'Loading…'}
            </p>
          )}
          <ul className="space-y-2">
            {(judgementsOpen ? judgements : []).map((j) => (
              <li
                key={j.judgementId}
                className="rounded-md border border-line-subtle bg-subtle p-2.5 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <EvidenceGradeBadge
                    grade={j.evidenceGrade}
                    methodVersion={j.methodVersion}
                    rationale={j.rationale}
                  />
                  <span className="font-semibold text-ink">
                    {EVIDENCE_GRADE_META[j.evidenceGrade].shortLabel}
                  </span>
                  <code className="font-mono text-ink-muted">{j.methodVersion}</code>
                  <span className="text-ink-secondary civic-id-wrap">
                    <code className="font-mono">
                      {j.leftSourceSystem}:{j.leftSourceIdentifier}
                    </code>
                    {' ↔ '}
                    <code className="font-mono">
                      {j.rightSourceSystem}:{j.rightSourceIdentifier}
                    </code>
                  </span>
                </div>
                {j.rationale && <p className="text-ink-secondary leading-relaxed">{j.rationale}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function DerivedControllerCard({
  controller,
  loadReceipts,
  onNavigateEntity,
}: {
  controller: DerivedUltimateController;
  loadReceipts?: (relationshipKeys: readonly string[]) => Promise<EvidenceReceipt[]>;
  onNavigateEntity: (entityId: string) => void;
}) {
  const statusInfo = CONTROL_STATUS_LABELS[controller.controlStatus];
  return (
    <section
      className="rounded-lg border border-info-line bg-info-bg p-4 sm:p-5 lg:p-6 space-y-4"
      aria-labelledby="se-derived-heading"
      data-assertion-basis="derived"
    >
      <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="info" icon={<Scale className="h-3.5 w-3.5" aria-hidden="true" />}>
              Worked out by SpicyGov
            </StatusBadge>
            <code className="rounded-sm bg-card px-2 py-0.5 font-mono text-xs text-ink-secondary border border-line-subtle">
              {controller.methodVersion}
            </code>
            {controller.crossedCycleScc && (
              <StatusBadge tone="warn">Includes companies that own each other</StatusBadge>
            )}
            {controller.weightsNormalized && (
              <StatusBadge tone="neutral">Shares adjusted to add up to 100%</StatusBadge>
            )}
          </div>
          <h2 id="se-derived-heading" className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            Who is in control at the top
          </h2>
        </div>
        <div className="rounded-md border border-info-line bg-card px-4 py-2.5 text-left sm:text-right shrink-0">
          <div className="font-editorial text-2xl text-ink tabular-nums">
            {formatEntitySharePct(controller.integratedOwnershipShare)}
          </div>
          <div className="text-xs text-ink-secondary tabular-nums">
            <GlossaryText text={`Integrated share (control starts at ${Math.round(controller.alphaThreshold * 100)}%)`} as="label" />
          </div>
        </div>
      </header>

      <p className="text-sm text-info-ink">
        SpicyGov worked this out by adding up shares from ownership filings. No single filing says it.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-md border border-line-subtle bg-card p-3.5 space-y-1">
          <span className="text-xs font-semibold text-ink-muted"><GlossaryText text="Ultimate controller" as="label" /></span>
          {controller.ultimateControllerEntityId ? (
            <a
              href={entitiesRouteHref({ entityId: controller.ultimateControllerEntityId })}
              className="flex flex-wrap items-baseline gap-2 text-base font-semibold text-link hover:underline underline-offset-2"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onNavigateEntity(controller.ultimateControllerEntityId!);
              }}
            >
              <span>{controller.ultimateControllerName}</span>
              <code className="font-mono text-xs font-normal text-ink-muted">
                {controller.ultimateControllerEntityId}
              </code>
            </a>
          ) : (
            <p className="text-sm text-ink-secondary">
              <GlossaryText text="No outside owner holds enough to be in control." />
            </p>
          )}
        </div>

        <div className="rounded-md border border-line-subtle bg-card p-3.5 space-y-1">
          <span className="text-xs font-semibold text-ink-muted">Kind of control</span>
          <p className="text-sm text-ink">
            <strong><GlossaryText text={statusInfo.label} as="label" /></strong>{' '}
            <span className="text-ink-secondary tabular-nums">
              <GlossaryText text={`(${countOf(controller.hopCount, 'step')} up)`} as="label" />
            </span>
          </p>
          <p className="text-xs text-ink-secondary leading-relaxed"><GlossaryText text={statusInfo.detail} /></p>
        </div>
      </div>

      {controller.conduitEntityIds.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-info-ink">Companies in between</span>
          <ol className="flex flex-wrap gap-2">
            {controller.conduitEntityIds.map((cid) => (
              <li key={cid}>
                <a
                  href={entitiesRouteHref({ entityId: cid })}
                  className="inline-flex items-center gap-1.5 rounded-md border border-line bg-card px-2.5 py-1 text-xs font-semibold text-link hover:border-accent-line hover:underline underline-offset-2"
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onNavigateEntity(cid);
                  }}
                >
                  <span>{controller.conduitNames[cid] || cid}</span>
                  <code className="font-mono font-normal text-ink-muted">{cid}</code>
                </a>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="rounded-md bg-card px-3.5 pb-3 pt-1 border border-line-subtle">
        <EvidenceReceiptList
          load={loadReceipts && (() => loadReceipts(controller.supportingRelationshipKeys))}
          basis="derived"
          summaryLabel={`${countOf(controller.supportingRelationshipKeys.length, 'connection')} behind this`}
          emptyLabel={`Connection IDs: ${controller.supportingRelationshipKeys.join(', ') || 'none'}`}
        />
      </div>
    </section>
  );
}

export const connectionKey = (
  item: Pick<DossierRelationship, 'relationshipType' | 'direction' | 'validFrom' | 'validThrough'> & { roleDetail?: string | null },
  otherId: string
): string => [item.relationshipType, item.direction, otherId, item.validFrom, item.validThrough, item.roleDetail].join('|');

/** Finds the filings behind a connection to another name. */
export type LoadEdgeReceipts = (otherId: string, relationshipType: string) => Promise<EvidenceReceipt[]>;

export function OwnershipEdgeCard({
  edge,
  loadReceipts,
  onNavigateEntity,
}: {
  edge: DossierOwnershipEdge;
  loadReceipts?: LoadEdgeReceipts;
  onNavigateEntity: (id: string) => void;
}) {
  const epParts = formatEntityEpisodeMeta(edge);
  const perspective = edge.direction === 'outgoing' ? 'subject' : 'object';
  return (
    <li
      className={`rounded-md border p-3.5 bg-card ${
        edge.conflict ? 'border-err-line bg-err-bg' : 'border-line'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <a
          href={entitiesRouteHref({ entityId: edge.entityId })}
          className="text-sm font-semibold text-link hover:underline underline-offset-2"
          onClick={(e) => {
            if (!isPlainLeftClick(e)) return;
            e.preventDefault();
            onNavigateEntity(edge.entityId);
          }}
        >
          {edge.canonicalName}
        </a>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge tone="ok">Official filing</StatusBadge>
          {edge.assumedOpen && <StatusBadge tone="warn">May have ended</StatusBadge>}
          {edge.conflict && <StatusBadge tone="err">Sources disagree</StatusBadge>}
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
        <span className="font-medium text-ink">
          <GlossaryText text={formatEntityRelLabel(edge.relationshipType, perspective)} />
        </span>
        <span aria-hidden="true">·</span>
        <code className="font-mono text-ink-muted">{edge.entityId}</code>
        <span aria-hidden="true">·</span>
        <span>{formatEntityDateSpan(edge.validFrom, edge.validThrough, edge.isCurrent, edge.datePrecision)}</span>
        {epParts.map((part) => (
          <StatusBadge key={part} tone="neutral">
            {part}
          </StatusBadge>
        ))}
      </div>
      <EvidenceReceiptList load={loadReceipts && (() => loadReceipts(edge.entityId, edge.relationshipType))} />
    </li>
  );
}

export function ShownOfTotal({ shown, total }: { shown: number; total: number }) {
  if (shown >= total) return null;
  return (
    <p className="text-xs text-ink-muted">
      Showing {shown.toLocaleString('en-US')} of {total.toLocaleString('en-US')}, the first of each kind by name.
    </p>
  );
}

/** Says that a list leaves out connections that ended, and shows them. */
export function HiddenConnections({ count, onShow }: { count: number; onShow: () => void }) {
  if (count === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-secondary">
      <span>{countOf(count, 'more connection')} ended or may have ended.</span>
      <button type="button" className="min-h-9 font-semibold text-link hover:underline underline-offset-2 cursor-pointer" onClick={onShow}>
        Include them
      </button>
    </p>
  );
}

export function RelationshipSection({
  title,
  eyebrow,
  items,
  total,
  hidden,
  onShowHidden,
  tone = 'default',
  emptyText,
  loadReceipts,
  onNavigateEntity,
}: {
  title: string;
  eyebrow: string;
  items: readonly DossierRelationship[];
  /** All connections of this kind, of which `items` can be the first ones. */
  total: number;
  hidden: number;
  onShowHidden: () => void;
  loadReceipts?: LoadEdgeReceipts;
  tone?: 'default' | 'destructive';
  emptyText: string;
  onNavigateEntity: (id: string) => void;
}) {
  return (
    <section className="space-y-3 border-t border-line pt-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-ink-muted"><GlossaryText text={eyebrow} /></p>
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink"><GlossaryText text={title} /></h2>
        </div>
        <StatusBadge tone={tone === 'destructive' && items.length > 0 ? 'err' : 'neutral'}>
          {total.toLocaleString('en-US')}
        </StatusBadge>
      </header>
      <ShownOfTotal shown={items.length} total={total} />
      {items.length === 0 ? (
        <p className="text-sm text-ink-secondary"><GlossaryText text={emptyText} /></p>
      ) : (
        <ul className="space-y-2.5">
          {items.map((rel) => {
            const isAlert = tone === 'destructive' || rel.conflict;
            return (
              <li
                key={connectionKey(rel, rel.counterpartyId)}
                className={`rounded-md border p-3.5 ${
                  isAlert ? 'border-err-line bg-err-bg' : 'border-line bg-card'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm">
                    <span className="font-medium text-ink-secondary">
                      <GlossaryText text={formatEntityRelLabel(rel.relationshipType, rel.direction === 'outgoing' ? 'subject' : 'object')} />
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                    <a
                      href={entitiesRouteHref({ entityId: rel.counterpartyId })}
                      className="font-semibold text-link hover:underline underline-offset-2"
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        onNavigateEntity(rel.counterpartyId);
                      }}
                    >
                      {rel.counterpartyName}
                    </a>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge tone="ok">Official filing</StatusBadge>
                    {tone === 'destructive' && (
                      <StatusBadge
                        tone="err"
                        icon={<ShieldAlert className="h-3 w-3" aria-hidden="true" />}
                      >
                        Sanction or ban
                      </StatusBadge>
                    )}
                    {rel.assumedOpen && (
                      <StatusBadge tone="warn">
                        May have ended
                      </StatusBadge>
                    )}
                    {rel.conflict && <StatusBadge tone="err">Sources disagree</StatusBadge>}
                  </div>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
                  <code className="font-mono text-ink-muted">{rel.counterpartyId}</code>
                  {rel.roleDetail && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span><GlossaryText text={rel.roleDetail} /></span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{formatEntityDateSpan(rel.validFrom, rel.validThrough, rel.isCurrent, rel.datePrecision)}</span>
                  {rel.assertedBy && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Source: {formatEntitySource(rel.assertedBy)}</span>
                    </>
                  )}
                  {formatEntityEpisodeMeta(rel).map((part) => (
                    <StatusBadge key={part} tone="neutral">
                      {part}
                    </StatusBadge>
                  ))}
                </div>
                <EvidenceReceiptList load={loadReceipts && (() => loadReceipts(rel.counterpartyId, rel.relationshipType))} />
              </li>
            );
          })}
        </ul>
      )}
      <HiddenConnections count={hidden} onShow={onShowHidden} />
    </section>
  );
}

export function LifecycleTimelineSection({
  events,
  onNavigateEntity,
}: {
  events: readonly DossierLifecycleEvent[];
  onNavigateEntity: (id: string) => void;
}) {
  if (events.length === 0) return null;
  return (
    <section className="space-y-3 border-t border-line pt-6" aria-labelledby="se-lifecycle-heading">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-ink-muted">New names, mergers and changes of status</p>
          <h2 id="se-lifecycle-heading" className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            History
          </h2>
        </div>
        <StatusBadge tone="neutral">{events.length}</StatusBadge>
      </header>
      <ol className="space-y-2.5">
        {events.map((ev) => (
          <li key={ev.eventId}>
            <Card as="div" padding="compact" className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="info">{formatLifecycleEventKind(ev.eventKind)}</StatusBadge>
                  {ev.relatedEntityId && (
                    <span className="inline-flex flex-wrap items-center gap-1.5 text-sm">
                      <ArrowRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                      <a
                        href={entitiesRouteHref({ entityId: ev.relatedEntityId })}
                        className="font-semibold text-link hover:underline underline-offset-2"
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          onNavigateEntity(ev.relatedEntityId!);
                        }}
                      >
                        {ev.relatedEntityName ?? ev.relatedEntityId}
                      </a>
                      <code className="font-mono text-xs text-ink-muted">{ev.relatedEntityId}</code>
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-xs text-ink-muted">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  <span>{ev.effectiveOn ? formatRecordDate(ev.effectiveOn) : 'Date not reported'}</span>
                </span>
              </div>
              {ev.evidence && !ev.receipt && (
                <p className="text-xs text-ink-secondary"><GlossaryText text={ev.evidence} /></p>
              )}
              {ev.receipt && <EvidenceReceiptList receipts={[ev.receipt]} basis="primary" />}
            </Card>
          </li>
        ))}
      </ol>
    </section>
  );
}
