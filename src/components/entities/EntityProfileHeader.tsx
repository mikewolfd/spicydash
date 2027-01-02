import { useId, useState, type ReactNode } from 'react';
import { ArrowUpRight, ChevronDown, ChevronRight, Network } from 'lucide-react';
import { CROSSWALK_SYSTEM_META, EVIDENCE_GRADE_META } from '../../data/spicyEntitiesMeta.ts';
import type {
  CrosswalkChip,
  DossierJudgement,
  DossierLabel,
  EntityDossier,
  EvidenceGrade,
} from '../../types/spicyEntities.ts';
import {
  formatEntityDateSpan,
  formatEntityKind,
  formatEntityLabelKind,
  formatEntityName,
  isSafeHttpsHref,
  isVerifiedOfacLeiEntity,
} from '../../utils/entities/format.ts';
import { countOf } from '../../utils/joinNames.ts';
import { Button } from '../ui/Button.tsx';
import { Card } from '../ui/Card.tsx';
import { RecordHeading } from '../ui/RecordHeading.tsx';
import { ShowMore } from '../ui/ShowMore.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { GlossaryText } from '../ui/TermDef.tsx';
import { ENTITY_KIND_ICONS } from './EntityNameBox.tsx';
import { useLoadOnOpen } from './useLoadOnOpen.ts';

export interface IdentifierMatches {
  judgements: readonly DossierJudgement[];
  crosswalk: readonly CrosswalkChip[];
}

const FIRST_ID_NUMBERS = 5;

/** Codes that the data makes up for a line of a filing, a name and 16 digits and letters. No office gave them. */
const RECORD_CODE_RE = /^[a-z][a-z0-9-]*:[0-9a-f]{16}$/;

/** "Its page has 1,204 current connections." The first thing to know about a name. */
function describeConnections(dossier: EntityDossier, includesEnded: boolean): string {
  const sum = (counts: EntityDossier['totals'] | undefined) =>
    Object.values(counts ?? {}).reduce((all, one) => all + one, 0);
  const shown = sum(dossier.totals);
  const hidden = sum(dossier.hidden);
  const undated = sum(dossier.undated);
  const ended = sum(dossier.ended);
  if (shown + hidden === 0) return 'These public records show no connection between this name and another.';
  const parts: string[] = [];
  if (undated > 0) parts.push(`${undated.toLocaleString('en-US')} without end dates`);
  if (ended > 0) parts.push(`${ended.toLocaleString('en-US')} ended`);
  const splitNote = parts.length > 0 ? parts.join(' and ') : `${hidden.toLocaleString('en-US')} ended or without end dates`;
  if (shown === 0) {
    return `These public records show 0 active connections and ${splitNote}.`;
  }
  const kind = includesEnded ? 'connection' : 'active connection';
  const extra = hidden > 0 ? ` Another ${splitNote}.` : '';
  return `These public records show ${countOf(shown, kind)} between this name and others.${extra}`;
}

export function EntityProfileHeader({
  dossier,
  includesEnded,
  initialMatches,
  initialNames,
  loadMatches,
  loadNames,
  onOpenSixDegrees,
}: {
  dossier: EntityDossier;
  /** The page also lists connections that ended or may have ended. */
  includesEnded: boolean;
  initialMatches: IdentifierMatches | null;
  initialNames: readonly DossierLabel[] | null;
  loadMatches?: () => Promise<IdentifierMatches>;
  loadNames?: () => Promise<readonly DossierLabel[]>;
  onOpenSixDegrees: (srcEntityId: string) => void;
}) {
  const KindIcon = ENTITY_KIND_ICONS[dossier.entityKind];
  const numbers = dossier.crosswalk.filter(({ value }) => !RECORD_CODE_RE.test(value));
  const hasVerifiedOfacLei = isVerifiedOfacLeiEntity(numbers);
  const hasNames = Boolean(loadNames || initialNames);
  const hasMatches = numbers.length > 0 && Boolean(loadMatches || initialMatches);
  return (
    <Card as="section">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <KindIcon className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
        <span className="font-semibold text-ink-secondary">{formatEntityKind(dossier.entityKind)}</span>
        {dossier.isTier2Ref && (
          hasVerifiedOfacLei
            ? <StatusBadge tone="neutral">Verified OFAC SDN + LEI</StatusBadge>
            : <StatusBadge tone="warn">Less certain identity</StatusBadge>
        )}
      </div>
      <RecordHeading title={formatEntityName(dossier.canonicalName)} className="mt-3" />

      <div className="mt-5 grid grid-cols-1 gap-6 border-t border-line-subtle pt-4 lg:grid-cols-12">
        <div className={`space-y-4 ${numbers.length > 0 ? 'lg:col-span-8' : 'lg:col-span-12'}`}>
          <p className="max-w-prose text-sm leading-relaxed text-ink sm:text-base">
            {describeConnections(dossier, includesEnded)}
          </p>
          <Button
            variant="primary"
            className="max-sm:w-full"
            onClick={() => onOpenSixDegrees(dossier.resolvedEntityId)}
          >
            <Network className="h-4 w-4" aria-hidden="true" />
            <span>Find a connection to another name</span>
          </Button>
          {(hasNames || hasMatches) && (
            <div className="space-y-1">
              {hasNames && <OtherNames initialNames={initialNames} loadNames={loadNames} />}
              {hasMatches && <HowNumbersMatch initialMatches={initialMatches} loadMatches={loadMatches} />}
            </div>
          )}
        </div>
        {numbers.length > 0 && <OfficialNumbers numbers={numbers} />}
      </div>
    </Card>
  );
}

function OfficialNumbers({ numbers }: { numbers: readonly CrosswalkChip[] }) {
  const listId = useId();
  const [shown, setShown] = useState(FIRST_ID_NUMBERS);
  return (
    <aside className="min-w-0 lg:col-span-4" aria-label="Official IDs">
      <h2 className="text-xs font-semibold text-ink-muted">Official IDs</h2>
      <dl id={listId} className="mt-2 text-sm">
        {numbers.slice(0, shown).map((number) => (
          <div
            key={`${number.system}-${number.value}`}
            className="flex min-w-0 items-center justify-between gap-3"
          >
            <dt className="text-ink-secondary">
              <GlossaryText text={number.label} as="label" />
            </dt>
            <dd className="min-w-0 text-right font-mono text-ink">
              {isSafeHttpsHref(number.href) ? (
                <a
                  href={number.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1 text-link underline-offset-2 hover:underline sm:min-h-7"
                >
                  <span className="civic-id-wrap">{number.value}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="sr-only"> (opens in new tab)</span>
                </a>
              ) : (
                <span className="inline-flex min-h-7 items-center civic-id-wrap">{number.value}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <ShowMore
        listId={listId}
        shown={Math.min(shown, numbers.length)}
        total={numbers.length}
        initial={FIRST_ID_NUMBERS}
        noun={['ID', 'IDs']}
        listName="Official IDs"
        size="compact"
        onChange={setShown}
        className="mt-2"
      />
    </aside>
  );
}

/** A line that opens to show more. What it holds can be read at that moment. */
function Disclosure({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => Promise<void>;
  children: ReactNode;
}) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div>
      <button
        type="button"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-link sm:min-h-8 cursor-pointer"
        aria-expanded={open}
        onClick={() => void onToggle()}
      >
        <Chevron className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{title}</span>
      </button>
      {open && <div className="rounded-md bg-subtle px-3 py-2 text-sm text-ink-secondary">{children}</div>}
    </div>
  );
}

function LoadNote({ status, whenEmpty }: { status: 'idle' | 'loading' | 'failed'; whenEmpty: string | null }) {
  return (
    <p role="status">
      {whenEmpty ?? (status === 'failed' ? 'This did not load. Open it again to retry.' : 'Loading…')}
    </p>
  );
}

/** Other and former names, read when the reader asks: they are in a large table. */
function OtherNames({
  loadNames,
  initialNames,
}: {
  loadNames?: () => Promise<readonly DossierLabel[]>;
  initialNames: readonly DossierLabel[] | null;
}) {
  const { open, loaded: names, status, toggle } = useLoadOnOpen(loadNames, initialNames);
  return (
    <Disclosure title="Other and former names" open={open} onToggle={toggle}>
      {names && names.length > 0 ? (
        <ul className="divide-y divide-line-subtle">
          {names.map((item, idx) => (
            <li
              key={`${item.kind ?? 'alias'}-${item.label}-${item.tenure ?? idx}-${item.validFrom ?? ''}-${item.validThrough ?? ''}`}
              className="py-2"
            >
              <span className="font-medium text-ink">{formatEntityName(item.label)}</span>
              <span className="block text-xs">
                {formatEntityLabelKind(item.kind)}
                {(item.validFrom || item.validThrough) &&
                  ` · ${formatEntityDateSpan(item.validFrom, item.validThrough, true)}`}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <LoadNote status={status} whenEmpty={names && 'These records use no other name.'} />
      )}
    </Disclosure>
  );
}

const systemLabel = (system: string): string =>
  CROSSWALK_SYSTEM_META[system]?.label ?? system.replace(/[_:]+/g, ' ');

export function EvidenceGradeBadge({
  grade,
  methodVersion,
}: {
  grade: EvidenceGrade;
  methodVersion?: string | null;
}) {
  return (
    <span data-evidence-grade={grade.toLowerCase()}>
      <StatusBadge
        tone={grade === 'E1' || grade === 'E2' ? 'ok' : grade === 'E3' ? 'neutral' : 'warn'}
        title={[`Grade ${grade}`, methodVersion && `Method: ${methodVersion}`].filter(Boolean).join(' · ')}
      >
        {EVIDENCE_GRADE_META[grade].shortLabel}
      </StatusBadge>
    </span>
  );
}

function HowNumbersMatch({
  loadMatches,
  initialMatches,
}: {
  /** Reads how the numbers were matched, when the reader asks. */
  loadMatches?: () => Promise<IdentifierMatches>;
  initialMatches: IdentifierMatches | null;
}) {
  const { open, loaded, status, toggle } = useLoadOnOpen(loadMatches, initialMatches);
  const judgements = loaded?.judgements ?? [];
  return (
    <Disclosure title="How we matched the official IDs" open={open} onToggle={toggle}>
      {judgements.length > 0 ? (
        <ul className="divide-y divide-line-subtle">
          {judgements.map((match) => (
            <li key={match.judgementId} className="space-y-1 py-2">
              <p className="flex flex-wrap items-center gap-2 text-ink">
                <span>
                  {systemLabel(match.leftSourceSystem)}{' '}
                  <span className="font-mono civic-id-wrap">{match.leftSourceIdentifier}</span> and{' '}
                  {systemLabel(match.rightSourceSystem)}{' '}
                  <span className="font-mono civic-id-wrap">{match.rightSourceIdentifier}</span>
                </span>
                <EvidenceGradeBadge grade={match.evidenceGrade} methodVersion={match.methodVersion} />
              </p>
              {match.rationale && <p className="text-xs leading-relaxed">{match.rationale}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <LoadNote
          status={status}
          whenEmpty={
            loaded && 'These numbers come straight from the records of this name. No matching was needed.'
          }
        />
      )}
    </Disclosure>
  );
}
