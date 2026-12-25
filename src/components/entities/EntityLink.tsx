import { useEffect, useState } from 'react';
import { loadFiledName } from '../../utils/entities/connectionFiles.ts';
import { entitiesRouteHref, formatEntityName } from '../../utils/entities/format.ts';

/** A name that opens its page. */
export function EntityLink({
  entityId,
  name,
  className = 'font-semibold',
}: {
  entityId: string;
  name: string;
  className?: string;
}) {
  return (
    <a
      href={entitiesRouteHref({ entityId })}
      className={`text-link underline-offset-2 hover:underline break-words ${className}`}
    >
      {formatEntityName(name)}
    </a>
  );
}

/** The name behind an ID. Undefined while it loads, null when there is none to show. */
export function useFiledName(entityId: string): string | null | undefined {
  const [found, setFound] = useState<{ entityId: string; name: string | null } | null>(null);
  useEffect(() => {
    if (!entityId) return;
    const controller = new AbortController();
    loadFiledName(entityId, controller.signal).then(
      (name) => {
        if (!controller.signal.aborted) setFound({ entityId, name: name ?? null });
      },
      () => {
        // Expected: the list of names can be out of reach. The page then shows the ID.
        if (!controller.signal.aborted) setFound({ entityId, name: null });
      }
    );
    return () => controller.abort();
  }, [entityId]);
  return found?.entityId === entityId ? found.name : undefined;
}

/** For records that name another record by its ID only. */
export function EntityLinkById({ entityId, className }: { entityId: string; className?: string }) {
  return <EntityLink entityId={entityId} name={useFiledName(entityId) ?? entityId} className={className} />;
}
