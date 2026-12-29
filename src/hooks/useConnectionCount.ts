import { CONNECTION_COUNT_FILE, readConnectionCount } from '../utils/entities/connectionCount';
import { loadOptionalSiteFile } from '../utils/siteData';
import { useLazyResource } from './useLazyResource';

/** How many connections the site has, as "8.3 million". Null until it is known, so the page leaves its sentence out. */
export function useConnectionCount(): string | null {
  const { data } = useLazyResource(
    true,
    (_refresh, signal) => loadOptionalSiteFile(CONNECTION_COUNT_FILE, readConnectionCount, () => null, signal),
    'the number of connections'
  );
  return data;
}
