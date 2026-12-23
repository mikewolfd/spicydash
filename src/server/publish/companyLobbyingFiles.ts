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
  planCompanyMatch,
  type CompanyLobbyingFile,
} from '../dossiers/archetypes/companyLobbying.ts';
import { COMPANY_KINDS } from '../dossiers/archetypes/corporateFamilyEnricher.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import { getLiveManifest } from '../manifestService.ts';
import type { SiteFiles } from './siteFiles.ts';

export async function buildCompanyLobbyingFiles(data: MultiCatalogDataCache, files: SiteFiles): Promise<void> {
  const names = [...data.orgMetaById.values()]
    .filter((org) => COMPANY_KINDS.has(org.orgKind))
    .map((org) => org.canonicalName);
  const plan = planCompanyMatch(names);
  const manifest = await getLiveManifest();
  const tally = createLobbyingTally(plan.concerns);
  await scanReleaseTable(manifest, LOBBYING_TABLE, LOBBYING_COLUMNS, tally.add);
  const companies = matchCompanies(plan, tally.finish());
  const contents = new Map<string, CompanyLobbyingFile>();
  for (let n = 0; n < COMPANY_LOBBYING_FILES; n++) {
    contents.set(companyLobbyingFileAt(n), { asOf: manifest.updatedDate, companies: {} });
  }
  for (const [name, lobbying] of companies) {
    const file = contents.get(companyLobbyingFileOf(name));
    if (file) file.companies[name] = lobbying;
  }
  for (const [name, file] of contents) await files.addPage(name, file);
  const matched = [...companies.values()].filter((company) => company.years.length > 0).length;
  // A changed column would otherwise make every company look as if it never lobbied.
  if (matched === 0) throw new Error(`No company could be matched to ${LOBBYING_TABLE}`);
  console.log(`[publish] lobbying: ${matched} companies matched, ${companies.size - matched} with similar names only`);
}
