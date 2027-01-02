import type { ReactNode } from 'react';
import { Building2 } from 'lucide-react';
import {
  ALL_ARCHETYPES,
  ENGINE_GROUP_META,
} from '../../data/archetypeRegistry';
import { getCapitalizedRecordTypeLabel } from '../../data/recordTypeLabels';
import type { EntityArchetypeId } from '../../types/navigation';
import type { LiveArchetypeDossier, RecordOpening } from '../../types/entities';
import { spellOutDates } from '../../utils/readerText';
import {
  formatDisplayRecordTitle,
  getArchetypeVisual,
} from '../../utils/dataTypeVisuals';
import { pageOfFact } from '../../utils/officialRecordLinks';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import { SourceLink } from '../ActionDestination';
import { CivicLink } from '../CivicLink';
import { Card } from '../ui/Card';
import { ControlRow } from '../ui/ControlRow';
import { Notice } from '../ui/Notice';
import { RecordHeading } from '../ui/RecordHeading';
import { StaleDataBanner } from '../ui/StaleDataBanner';
import { GlossaryText } from '../ui/TermDef';
import { RuleLegalPostureBanner } from './RuleLegalPostureBanner';

interface DossierHeaderProps {
  archetype: EntityArchetypeId;
  /** The title and basic facts, which can be here before the rest of the page. */
  opening: RecordOpening;
  /** Null until the rest of the page is here. */
  dossier: LiveArchetypeDossier | null;
  /** The first sentence and the buttons, or their placeholder. */
  lead: ReactNode;
  omitHeading?: boolean;
}

function renderDossierIdentifierRow(ident: RecordOpening['identifiers'][number], archetype: EntityArchetypeId) {
  const page = pageOfFact(ident, archetype);
  const value = spellOutDates(ident.value);
  const official = ident.href
    ? {
        url: ident.href,
        sourceName: ident.label,
        label: `View ${ident.label}: ${ident.value}`,
      }
    : ident.system === 'plain'
      ? null
      : composeOfficialSourceLink(ident.value, ident.label);
  return (
    <div
      key={`${ident.label}-${ident.value}`}
      className="flex items-baseline justify-between gap-3 min-w-0"
    >
      <dt className="shrink-0 text-ink-secondary"><GlossaryText text={ident.label} as="label" /></dt>
      <dd className={`flex min-w-0 items-center justify-end gap-1.5 text-right text-ink ${ident.system && ident.system !== 'plain' ? 'font-mono' : 'font-medium'}`}>
        {page ? (
          <CivicLink text={value} destination={page} />
        ) : official ? (
          <SourceLink link={official} text={value} />
        ) : ident.system === 'plain' ? (
          <span className="min-w-0 civic-id-wrap">{value}</span>
        ) : (
          <CivicLink text={value} colKey="identifier" accent />
        )}
      </dd>
    </div>
  );
}

const PLACEHOLDER_BAR = 'block animate-pulse rounded-sm bg-subtle';

/**
 * Keeps the room of the first sentence and the buttons, so the facts beside or below them stay in
 * place. Hidden from screen readers, which hear the same from the loading message under the header.
 * The words also hold when that message says that loading has stopped.
 */
export function DossierLeadPlaceholder() {
  return (
    <div aria-hidden="true" className="space-y-2.5">
      <p className="text-sm sm:text-base leading-relaxed text-ink-secondary">The rest of this page hasn’t loaded yet.</p>
      <span className={`${PLACEHOLDER_BAR} h-4 w-4/5`} />
      <ControlRow className="py-1 max-sm:*:grow">
        {['w-44', 'w-40'].map((width, idx) => (
          <span key={idx} className={`${PLACEHOLDER_BAR} h-11 sm:h-9 ${width}`} />
        ))}
      </ControlRow>
    </div>
  );
}

export function DossierHeader({ archetype, opening, dossier, lead, omitHeading = false }: DossierHeaderProps) {
  const spec = ALL_ARCHETYPES.find((a) => a.id === opening.archetype);
  const engineMeta = spec ? ENGINE_GROUP_META[spec.engineGroup] : null;
  const typeVisual = getArchetypeVisual(opening.archetype);
  const TypeIcon = typeVisual.Icon;
  const defaultTypeLabel = getCapitalizedRecordTypeLabel(archetype, 1);
  const specificLabel = opening.archetypeLabel?.replace(/\s+profile$/i, '').trim();
  const useSpecificLabel =
    Boolean(specificLabel) &&
    (opening.archetype === 'corporate-family' ||
      opening.archetype === 'hospital-research' ||
      opening.archetype === 'court' ||
      opening.archetype === 'pac-committee' ||
      opening.archetype === 'nonprofit-527') &&
    !/^(?:company|company and parent group|organization|hospital or research center|university,\s*hospital,?\s*or\s*research center|hospital\s*\/\s*research center)$/i.test(
      specificLabel ?? ''
    );
  const typeLabel = useSpecificLabel && specificLabel ? specificLabel : defaultTypeLabel;
  const rawSubtitle = spellOutDates((opening.subtitle ?? '').trim());
  const isCompactMetaSubtitle =
    Boolean(rawSubtitle) &&
    rawSubtitle.length <= 96 &&
    !/[.!?]$/.test(rawSubtitle) &&
    rawSubtitle.toLowerCase() !== typeLabel.toLowerCase();

  return (
    <Card as="section">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <TypeIcon className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
        <span className="font-semibold text-ink-secondary">{typeLabel}</span>
        {engineMeta?.label &&
          engineMeta.label.toLowerCase() !== typeLabel.toLowerCase() && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-ink-muted">
                {engineMeta.label}
              </span>
            </>
          )}
      </div>

      <div className="mt-3 max-w-4xl">
        {!omitHeading && (
          <RecordHeading title={formatDisplayRecordTitle(opening.title)} />
        )}
        {isCompactMetaSubtitle && (
          <p className={`${omitHeading ? '' : 'mt-1.5'} text-sm text-ink-secondary`}>
            <GlossaryText text={rawSubtitle} />
          </p>
        )}
      </div>

      {dossier?.legalPostureBanner && (
        <RuleLegalPostureBanner banner={dossier.legalPostureBanner} />
      )}

      {dossier?.staleData?.stale && (
        <StaleDataBanner
          asOf={dossier.staleData.asOf}
          sources={dossier.staleData.sources}
          className="mt-4"
        />
      )}

      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 border-t border-line-subtle pt-4">
        {lead && (
          <div
            className={
              opening.identifiers.length > 0 ? 'lg:col-span-8 space-y-2.5' : 'lg:col-span-12 space-y-2.5'
            }
          >
            {lead}
          </div>
        )}
        <DossierIdentifiersAside
          archetype={opening.archetype}
          heading={opening.identifiersHeading}
          // Links are checked last, so they wait for the rest of the page.
          identifiers={dossier ? opening.identifiers : opening.identifiers.map(({ destination, ...fact }) => (destination?.kind === 'none' ? { ...fact, destination } : fact))}
        />
      </div>

      {dossier && dossier.conflictCount > 0 && (
        <Notice tone="info" role="note" className="mt-4">
          <span className="font-semibold">
            Two sources disagree about {dossier.conflictCount}{' '}
            {dossier.conflictCount === 1 ? 'fact here' : 'facts here'}.
          </span>{' '}
          This notes a discrepancy between public source files (for example overlapping dates or mismatched names), not an accusation or finding of wrongdoing.
        </Notice>
      )}

      {dossier && <DossierParentBanner dossier={dossier} />}
    </Card>
  );
}

function DossierIdentifiersAside({
  archetype,
  heading,
  identifiers,
}: {
  heading?: string;
  archetype: EntityArchetypeId;
  identifiers: RecordOpening['identifiers'];
}) {
  if (identifiers.length === 0) return null;
  return (
    <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-line-subtle pt-4 lg:pt-0 lg:pl-5">
      <div className="text-xs font-semibold text-ink-muted">
        <GlossaryText text={heading ?? 'Official IDs'} as="label" />
      </div>
      <dl className="mt-2 space-y-1.5 text-xs">
        {identifiers.map((ident) => renderDossierIdentifierRow(ident, archetype))}
      </dl>
    </div>
  );
}

function DossierParentBanner({ dossier }: { dossier: LiveArchetypeDossier }) {
  const parent = dossier.parentOrg;
  if (!parent || (parent.subsidiaryCount <= 0 && parent.name === dossier.title)) {
    return null;
  }
  const isSelfUltimateParent =
    Boolean(parent.isSelfParent) ||
    parent.id === dossier.graphNodeId ||
    parent.id === dossier.key;
  if (isSelfUltimateParent && parent.subsidiaryCount <= 0) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-line bg-subtle px-4 py-2.5 text-sm text-ink">
      <Building2 className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
      {isSelfUltimateParent ? (
        <span>
          <strong>Parent and subsidiaries:</strong> Ultimate parent of{' '}
          <span className="font-mono font-semibold tabular-nums">{parent.subsidiaryCount}</span>{' '}
          linked {parent.subsidiaryCount === 1 ? 'subsidiary' : 'subsidiaries'}.
        </span>
      ) : (
        <span>
          <strong>Parent and subsidiaries:</strong> Linked to ultimate parent{' '}
          <CivicLink
            text={parent.name}
            explicitArchetype="corporate-family"
            explicitKey={parent.id}
            className="font-semibold"
          />
          {parent.subsidiaryCount > 0 ? (
            <>
              {' '}with{' '}
              <span className="font-mono font-semibold tabular-nums">{parent.subsidiaryCount}</span>{' '}
              linked {parent.subsidiaryCount === 1 ? 'subsidiary' : 'subsidiaries'}.
            </>
          ) : (
            '.'
          )}
        </span>
      )}
    </div>
  );
}
