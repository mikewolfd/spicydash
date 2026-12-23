/** Adds up the lobbying reports of each company in the directory, for its page to read. */
import { scanReleaseTable } from '../core/parquetSlice.ts';
import {
  COMPANY_LOBBYING_FILES,
  companyLobbyingFileAt,
  companyLobbyingFileOf,
  createLobbyingTally,
  LOBBYING_COLUMNS,
  LOBBYING_TABLE,
  matchCompanies,
  type CompanyLobbyingFile,
} from '../dossiers/archetypes/companyLobbying.ts';
import { COMPANY_KINDS } from '../dossiers/archetypes/corporateFamilyEnricher.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import { getLiveManifest } from '../manifestService.ts';
import type { SiteFiles } from './siteFiles.ts';

export async function buildCompanyLobbyingFiles(data: MultiCatalogDataCache, files: SiteFiles): Promise<void> {
  const manifest = await getLiveManifest();
  const tally = createLobbyingTally();
  await scanReleaseTable(manifest, LOBBYING_TABLE, LOBBYING_COLUMNS, tally.add);
  // A changed column would otherwise make every company look as if it never lobbied.
  if (tally.clients.size === 0) throw new Error(`No client could be read from ${LOBBYING_TABLE}`);

  const names = [...data.orgMetaById.values()]
    .filter((org) => COMPANY_KINDS.has(org.orgKind))
    .map((org) => org.canonicalName);
  const companies = matchCompanies(names, tally.clients);
  const contents = new Map<string, CompanyLobbyingFile>();
  for (let n = 0; n < COMPANY_LOBBYING_FILES; n++) {
    contents.set(companyLobbyingFileAt(n), { asOf: manifest.updatedDate, companies: {} });
  }
  for (const [name, lobbying] of companies) {
    const file = contents.get(companyLobbyingFileOf(name));
    if (file) file.companies[name] = lobbying;
  }
  for (const [name, file] of contents) await files.addPage(name, file);
  const exact = [...companies.values()].filter((company) => company.years.length > 0).length;
  console.log(
    `[publish] lobbying: ${tally.clients.size} client names, ${exact} companies matched exactly, ${companies.size - exact} by a similar name only`
  );
}
