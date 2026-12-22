import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import { LDA_ISSUE_LABELS } from './insights/core/coreTypes.ts';

/**
 * Names of records-table filters that a chart bar opens and that are not a value in the table's
 * own filter list. A chart and its table both build the name here, so a bar never opens an
 * empty table. Readers see the name while the filter is on.
 */

/** The open recommendations of one agency. */
export const openGaoFilter = (agency: string): string => `Open: ${agency}`;

/** One president's executive orders, each listed once, without documents that have no order number. */
export const numberedOrdersFilter = (president: string): string =>
  `Numbered orders: ${normalizeDisplayName(president)}`;

/**
 * Tells which names belong to one entity only. A table filter goes by name, so for two entities
 * with one name it would open the records of both, and their bars get no filter.
 */
export function namesOfOneEntity(names: string[]): (name: string) => boolean {
  const key = (name: string) => normalizeDisplayName(name).toLowerCase();
  const counts = new Map<string, number>();
  for (const name of names) counts.set(key(name), (counts.get(key(name)) ?? 0) + 1);
  return (name) => counts.get(key(name)) === 1;
}

/** The past and present subsidiaries of one parent company. */
export const subsidiariesFilter = (parent: string): string =>
  `Subsidiaries of ${normalizeDisplayName(parent)}`;

/** The companies in which one investor reports a stake above 10%. */
export const tenPercentStakesFilter = (investor: string): string =>
  `Stakes above 10%: ${normalizeDisplayName(investor)}`;

/** One lobbying issue in every year on record. */
export const lobbyingIssueFilter = (code: string): string =>
  LDA_ISSUE_LABELS[code] ?? `Issue code ${code}`;
