import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { namesTable } from '../../directory.ts';
import type { ArchetypeDossierContext } from '../dossierContext.ts';
import { buildEntityGraphSummaryAndStats } from './entityGraphDossierTransforms.ts';
import { resolveEntityGraphRecord } from './entityGraphResolver.ts';

/**
 * Adds what only the people directory knows about a member: committee seats, other names and
 * the FEC number. Without it, a reader would need a second page for the same person.
 */
export function addMemberDirectoryFacts(
  { spec, data }: Pick<ArchetypeDossierContext, 'spec' | 'data'>,
  dossier: LiveArchetypeDossier
): LiveArchetypeDossier {
  // A page that lists people with one name is about none of them.
  const person = data.people.byExternal.get(dossier.key.toLowerCase());
  if (!person) return dossier;
  const resolved = resolveEntityGraphRecord(data, spec, 'member-of-congress', dossier.key);
  const { stats } = buildEntityGraphSummaryAndStats(data.projectedAsOfDate, resolved);
  const seats = stats.filter(({ filterRole }) => filterRole === 'committee_member:current');
  return {
    ...dossier,
    stats: [...dossier.stats.slice(0, 1), ...seats, ...dossier.stats.slice(1)],
    tables: person.names.length > 0 ? [...dossier.tables, namesTable(person.names, true)] : dossier.tables,
    identifiers: person.candidate
      ? [...dossier.identifiers, { label: 'FEC candidate ID', value: person.candidate, system: 'fec_candidate' }]
      : dossier.identifiers,
  };
}
