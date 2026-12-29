/** How the data gate finds one company's lobbying on its page, and counts it from the source. */
import type { KeyStat } from '../src/types/visualizations.ts';
import type { SourceRow } from './sourceTables.ts';
import { asText, type SiteView, type SourceView } from './truthCase.ts';

export const findLillyLobbying = async (site: SiteView): Promise<KeyStat | undefined> =>
  (await site.record('corporate-family', 'org:24d2f6d5d536fbb2'))?.stats.find((s) => s.label === 'Spent on lobbying');

/** Eli Lilly's lobbying reports, each in the version posted last, and the newest day any company's report was posted. */
export async function readLillyReports(source: SourceView): Promise<{ reports: SourceRow[]; newestDay: string }> {
  const postedAt = (r: SourceRow) => (r.dt_posted instanceof Date ? r.dt_posted.toISOString() : asText(r.dt_posted));
  let newest = '';
  const rows = await source.select(
    'lobbying_filings',
    ['client_name', 'client_id', 'registrant_id', 'filing_type', 'filing_year', 'filing_period', 'dt_posted', 'expenses'],
    (r) => {
      if (postedAt(r) > newest) newest = postedAt(r);
      return /^eli\s+lilly(?:\s*(?:and|&)\s*co(?:mpany)?)?\W*$/i.test(asText(r.client_name)) && !/^R/i.test(asText(r.filing_type));
    }
  );
  const lastVersions = new Map<string, SourceRow>();
  for (const r of rows) {
    const id = [r.registrant_id, r.client_id, r.filing_year, r.filing_period].map(asText).join('|');
    const known = lastVersions.get(id);
    if (!known || postedAt(r) > postedAt(known)) lastVersions.set(id, r);
  }
  return { reports: [...lastVersions.values()], newestDay: newest.slice(0, 10) };
}
