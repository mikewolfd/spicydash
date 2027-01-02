import { useEffect, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import type {
  DirectoryEntityItem,
  DossierLabel,
  EgoNetworkResult,
  EntityDossier,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import { searchEntityNames } from '../../utils/entities/connectionFiles.ts';
import { formatEntitiesErrorForReader, formatEntityKind } from '../../utils/entities/format.ts';
import { loadEntityDossier } from '../../utils/entities/dossier.ts';
import { isValidEntityId } from '../../utils/entities/transport.ts';
import { countOf } from '../../utils/joinNames.ts';
import { AsyncState } from '../ui/AsyncState.tsx';
import { Button } from '../ui/Button.tsx';
import { Card } from '../ui/Card.tsx';
import { RecordHeading } from '../ui/RecordHeading.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { EntityLink, EntityLinkById } from './EntityLink.tsx';
import { EntityNameBox } from './EntityNameBox.tsx';
import { EntityProfile } from './EntityProfile.tsx';
import type { IdentifierMatches } from './EntityProfileHeader.tsx';

export interface EntityDossierViewProps {
  manifest: PublicationV2Manifest | null;
  manifestError: string | null;
  /** Empty for the page that looks up a name. */
  entityId: string;
  /** Optional pre-filled query from `?q=...` (runs inline disambiguation instead of auto-jumping). */
  initialQuery?: string;
  /** Names to start from. */
  examples: readonly DirectoryEntityItem[];
  initialDossier?: EntityDossier | null;
  initialMatches?: IdentifierMatches | null;
  initialNames?: readonly DossierLabel[] | null;
  initialEgoNetwork?: EgoNetworkResult | null;
  onNavigateEntity: (entityId: string) => void;
  onOpenSixDegrees: (srcEntityId: string) => void;
  onOpenSixDegreesPair?: (srcEntityId: string, dstEntityId: string) => void;
  onTitleResolved?: (title: string) => void;
}

export function EntityDossierView(props: EntityDossierViewProps) {
  if (!props.entityId) {
    return (
      <EntityLookup
        initialQuery={props.initialQuery}
        examples={props.examples}
        onNavigateEntity={props.onNavigateEntity}
      />
    );
  }
  // A new page starts without the filters and lists of the last one.
  return <EntityPage key={props.entityId} {...props} />;
}

/** Short human hint derived from an entity ID prefix when disambiguating duplicate names. */
function entityIdBadge(entityId: string): string {
  const [prefix, tail = ''] = entityId.split(':');
  const shortTail = tail.slice(0, 8);
  if (prefix === 'ref_org') return `Unlinked filing · ${shortTail}`;
  if (prefix === 'ref_person') return `Unlinked person · ${shortTail}`;
  if (prefix === 'gov_unit') return `Gov ID · ${shortTail}`;
  if (prefix === 'person') return `Person ID · ${shortTail}`;
  return `Entity ID · ${shortTail}`;
}

function EntityLookup({
  initialQuery = '',
  examples,
  onNavigateEntity,
}: Pick<EntityDossierViewProps, 'initialQuery' | 'examples' | 'onNavigateEntity'>) {
  const [draft, setDraft] = useState(initialQuery);
  const [note, setNote] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<DirectoryEntityItem[] | null>(null);
  const [searchedQuery, setSearchedQuery] = useState('');

  async function lookupCandidates(rawQuery: string) {
    const typed = rawQuery.trim();
    if (!typed) return;
    if (isValidEntityId(typed)) {
      onNavigateEntity(typed);
      return;
    }
    setSearching(true);
    setNote(null);
    setSearchedQuery(typed);
    try {
      const matches = await searchEntityNames(typed, { limit: 10 });
      if (matches.length === 0) {
        setCandidates([]);
        setNote('We found no match. Check the spelling, or type part of the name and choose a suggestion.');
      } else {
        setCandidates(matches);
      }
    } catch (err) {
      setCandidates(null);
      setNote(formatEntitiesErrorForReader(err, 'the list of names'));
    } finally {
      setSearching(false);
    }
  }

  useEffect(() => {
    const seeded = initialQuery.trim();
    if (!seeded || isValidEntityId(seeded)) return;
    setDraft(seeded);
    void lookupCandidates(seeded);
  }, [initialQuery]);

  function openMatches(event: FormEvent) {
    event.preventDefault();
    void lookupCandidates(draft);
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <div className="space-y-1.5">
          <h2 className="font-editorial text-xl font-semibold text-ink">
            Look up a company, organization or person
          </h2>
          <p className="max-w-prose text-sm leading-relaxed text-ink-secondary">
            Each page shows ownership, management and lobbying, along with grants, sanctions and official ID
            numbers, with the filing behind each one.
          </p>
        </div>
        <form
          role="search"
          onSubmit={openMatches}
          className="flex max-w-3xl flex-col gap-2 sm:flex-row sm:items-start"
        >
          <div className="min-w-0 flex-1">
            <EntityNameBox
              id="entity-lookup"
              label="Look up a company, agency or person by name"
              hideLabel
              inputSize="hero"
              value={draft}
              onChangeText={(text) => {
                setDraft(text);
                setNote(null);
                setCandidates(null);
              }}
              onChoose={(item) => onNavigateEntity(item.entityId)}
            />
          </div>
          <Button type="submit" variant="primary" size="hero" disabled={searching}>
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{searching ? 'Searching…' : 'Look up'}</span>
          </Button>
        </form>
        {note && (
          <p className="text-sm text-ink-secondary" role="status">
            {note}
          </p>
        )}
        {candidates && candidates.length > 0 && (
          <section aria-labelledby="entity-disambiguation-heading" className="border-t border-line-subtle pt-4">
            <h3 id="entity-disambiguation-heading" className="text-sm font-semibold text-ink">
              Matches for “{searchedQuery}” ({candidates.length})
            </h3>
            <p className="mt-1 text-xs text-ink-secondary">
              Choose the exact record you want to inspect. Registered records appear before unlinked filing stubs.
            </p>
            <ul className="mt-3 divide-y divide-line-subtle">
              {candidates.map((item) => (
                <li key={item.entityId} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0 space-y-1">
                    <EntityLink
                      entityId={item.entityId}
                      name={item.canonicalName}
                      className="inline-flex min-h-11 items-center text-sm font-semibold sm:min-h-7"
                    />
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                      <StatusBadge tone={item.isTier2Ref ? 'warn' : 'ok'}>
                        {item.isTier2Ref ? 'Less certain' : 'Matched record'}
                      </StatusBadge>
                      <span>{formatEntityKind(item.entityKind)}</span>
                      <span className="font-mono">{entityIdBadge(item.entityId)}</span>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs text-ink-muted tabular-nums">
                    {countOf(item.strictDegree, 'connection')}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Card>

      {examples.length > 0 && (
        <section aria-labelledby="entity-examples-heading">
          <h2 id="entity-examples-heading" className="font-editorial text-xl font-semibold text-ink">
            Names with many connections
          </h2>
          <ul className="mt-3 grid grid-cols-1 gap-x-6 border-t border-line sm:grid-cols-2 lg:grid-cols-3">
            {examples.map((item) => (
              <li
                key={item.entityId}
                className="flex min-h-11 items-center justify-between gap-3 border-b border-line-subtle py-1 text-sm"
              >
                <EntityLink
                  entityId={item.entityId}
                  name={item.canonicalName}
                  className="inline-flex min-h-11 min-w-0 items-center font-semibold sm:min-h-7"
                />
                <span className="shrink-0 text-xs text-ink-muted tabular-nums">
                  {countOf(item.strictDegree, 'connection')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function EntityPage({
  manifest,
  manifestError,
  entityId,
  initialDossier = null,
  initialEgoNetwork = null,
  initialMatches = null,
  initialNames = null,
  onOpenSixDegrees,
  onOpenSixDegreesPair,
  onTitleResolved,
}: EntityDossierViewProps) {
  const isKnownForm = isValidEntityId(entityId);
  const [includeAssumedOpen, setIncludeAssumedOpen] = useState(false);
  const [includeHistorical, setIncludeHistorical] = useState(false);
  const [dossier, setDossier] = useState<EntityDossier | null>(initialDossier);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!manifest || !isKnownForm) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);
    loadEntityDossier(manifest, entityId, {
      signal: controller.signal,
      includeAssumedOpen,
      includeHistorical,
    })
      .then((result) => {
        if (!controller.signal.aborted) {
          setDossier(result);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setDossier(null);
          setErrorMsg(formatEntitiesErrorForReader(err, 'this page'));
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [manifest, entityId, isKnownForm, includeAssumedOpen, includeHistorical]);

  // The page stays in place while its lists are read again for another filter.
  if (dossier?.found) {
    return (
      <EntityProfile
        manifest={manifest}
        dossier={dossier}
        includeAssumedOpen={includeAssumedOpen}
        includeHistorical={includeHistorical}
        isUpdating={loading}
        initialEgoNetwork={initialEgoNetwork}
        initialMatches={initialMatches}
        initialNames={initialNames}
        onToggleAssumedOpen={setIncludeAssumedOpen}
        onToggleHistorical={setIncludeHistorical}
        onOpenSixDegrees={onOpenSixDegrees}
        onOpenSixDegreesPair={onOpenSixDegreesPair}
        onTitleResolved={onTitleResolved}
      />
    );
  }

  if (dossier || !isKnownForm) {
    return <MissingEntity successors={dossier?.resolution.splitSuccessors ?? []} />;
  }

  const failure = errorMsg ?? manifestError;
  return (
    <>
      <h1 className="sr-only">Entity</h1>
      {failure ? (
        <AsyncState
          kind="failed"
          subject="this page"
          title="This page did not load"
          detail={failure}
          retryable={false}
        />
      ) : (
        <AsyncState
          kind="loading"
          subject="public records"
          title="Loading public records…"
          variant="cards"
          rows={3}
        />
      )}
    </>
  );
}

function MissingEntity({ successors }: { successors: readonly string[] }) {
  return (
    <Card className="space-y-3">
      <RecordHeading
        title={successors.length > 0 ? 'This record was split into several' : 'We have no page for this name'}
      />
      {successors.length > 0 ? (
        <ul>
          {successors.map((id) => (
            <li key={id}>
              <EntityLinkById entityId={id} className="inline-flex min-h-11 items-center text-sm font-semibold sm:min-h-7" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="max-w-prose text-sm leading-relaxed text-ink-secondary">
          The address may be out of date. We also leave out private individuals and records we could not confirm.
        </p>
      )}
      <a
        href="#/entities"
        className="inline-flex min-h-11 items-center text-sm font-semibold text-link underline-offset-2 hover:underline sm:min-h-7"
      >
        Look up a name
      </a>
    </Card>
  );
}
