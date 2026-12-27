/** The ways that a reader takes through the site: from a bar to its records, from a name to its page, from a link to its target. */
import type { DashboardExploreResponse, InsightDashboard, LiveArchetypeDossier, MultiCatalogSearchResponse } from '../src/types/entities.ts';
import type { ComparisonPoint } from '../src/types/visualizations.ts';
import { pageOfFact } from '../src/utils/officialRecordLinks.ts';
import type { SiteGet } from './checkSite.ts';
import { forEachOf, spread, type Sweep, type SweepResult } from './sweep.ts';
import { asText } from './truthCase.ts';

/** Charts whose bars do not count the rows that they open, and what they do instead. */
const COUNTS_SOMETHING_ELSE = new Map([
  ['bill-version-changes', 'counts changed words, and the table lists versions'],
  ['popular-acts-and-us-code', 'counts index entries, and the table joins entries that repeat a law, as the chart says'],
]);
/** A list that says it is partial still has to show this many of a bar's records. */
const ENOUGH_OF_A_LONG_LIST = 1000;

/** Why the records that a bar opens do not bear out the bar, or null when they do. */
export function judgeBar(point: Pick<ComparisonPoint, 'primaryValue'>, opened: Pick<DashboardExploreResponse, 'totalRows' | 'scopeNote' | 'scannedRows' | 'sourceTotalRows'> | null): string | null {
  if (!opened) return 'opens nothing';
  if (opened.totalRows >= point.primaryValue) return null;
  const counts = `counts ${point.primaryValue.toLocaleString('en-US')} and opens ${opened.totalRows.toLocaleString('en-US')}`;
  const isPartial = (opened.scannedRows ?? 0) < (opened.sourceTotalRows ?? 0) && Boolean(opened.scopeNote);
  if (!isPartial) return `${counts}, and the list does not say that it is partial`;
  return opened.totalRows >= ENOUGH_OF_A_LONG_LIST ? null : `${counts}, which is too few for a partial list`;
}

const chartBars: Sweep = {
  covers: 'dashboards',
  what: 'every bar that counts records opens at least as many',
  atLeast: 60,
  run: async (ask) => {
    const insights = (await ask<{ insights: InsightDashboard[] }>('/insights')).body?.insights ?? [];
    const bars = insights
      .filter(({ id }) => !COUNTS_SOMETHING_ELSE.has(id))
      .flatMap((insight) =>
        [insight.comparisonChart, ...(insight.supportingCharts ?? [])].flatMap((chart) =>
          chart?.unit === 'count' ? chart.points.filter((p) => p.tableFilter).map((point) => ({ id: insight.id, point })) : []
        )
      );
    const problems: string[] = [];
    await forEachOf(bars, async ({ id, point }) => {
      const { tab, filter } = point.tableFilter ?? {};
      const params = new URLSearchParams({ ...(tab ? { tab } : {}), ...(filter ? { filter } : {}) });
      const problem = judgeBar(point, (await ask<DashboardExploreResponse>(`/insights/${id}/explore?${params}`)).body);
      if (problem) problems.push(`${id}, bar "${point.label}" ${problem}`);
    });
    return { checked: bars.length, problems };
  },
};

const search = async (ask: SiteGet, query: string): Promise<MultiCatalogSearchResponse | null> =>
  (await ask<MultiCatalogSearchResponse>(`/search?q=${encodeURIComponent(query)}`)).body;

const NAMES_SEARCHED = 250;

const fullNames: Sweep = {
  covers: 'search',
  what: 'members of Congress and laws, each found by its own full name',
  atLeast: NAMES_SEARCHED * 2,
  run: async (ask, source) => {
    const members = (await source.rows('members', ['bioguide_id', 'name_official_full'])).filter((r) => asText(r.bioguide_id) && asText(r.name_official_full));
    const laws = (await source.rows('usc-popular-names', ['name'], 'refspec')).filter((r) => asText(r.name));
    const wanted = [
      ...spread(members, NAMES_SEARCHED).map((r) => ({ type: 'member-of-congress', key: asText(r.bioguide_id), name: asText(r.name_official_full) })),
      ...spread(laws, NAMES_SEARCHED).map((r) => ({ type: 'popular-act', key: asText(r.name), name: asText(r.name) })),
    ];
    const problems: string[] = [];
    await forEachOf(wanted, async ({ type, key, name }) => {
      const matches = (await search(ask, name))?.matches ?? [];
      if (!matches.some((m) => m.archetype === type && m.key.toLowerCase() === key.toLowerCase())) problems.push(`"${name}" does not find ${type} ${key}`);
    });
    return { checked: wanted.length, problems };
  },
};

/** What people type, and what they mean. A wrong first letter, a wrong last word, two swapped letters. */
const MISTYPED: [typed: string, meant: string][] = [
  ['klean water act', 'Clean Water Act'],
  ['clen air act', 'Clean Air Act'],
  ['voting rigths act', 'Voting Rights Act'],
  ['endangred species act', 'Endangered Species Act'],
  ['civil rihgts act of 1964', 'Civil Rights Act of 1964'],
  ['social securty act', 'Social Security Act'],
  ['freedom of informaton act', 'Freedom of Information Act'],
  ['enviornmental protection agency', 'Environmental Protection Agency'],
];

const mistypedNames: Sweep = {
  covers: 'search',
  what: 'a mistyped name finds what the right one finds',
  atLeast: MISTYPED.length,
  run: async (ask) => {
    const problems: string[] = [];
    const found = (answer: MultiCatalogSearchResponse | null) => JSON.stringify([answer?.matches.map((m) => m.key), answer?.nameAnswers]);
    await forEachOf(MISTYPED, async ([typed, meant]) => {
      const [answer, right] = [await search(ask, typed), await search(ask, meant)];
      if (!right?.matches.length) problems.push(`"${meant}" itself finds nothing`);
      else if (answer?.correction?.correctedQuery.toLowerCase() !== meant.toLowerCase()) problems.push(`"${typed}" is not read as "${meant}"`);
      else if (found(answer) !== found(right)) problems.push(`"${typed}" finds other things than "${meant}"`);
    });
    return { checked: MISTYPED.length, problems };
  },
};

const DOCKETS_OPENED = 100;

const docketRules: Sweep = {
  covers: 'docket',
  what: 'the rule number on a docket opens that rule',
  atLeast: DOCKETS_OPENED,
  run: async (ask, source) => {
    const dockets = await source.select('dockets', ['docket_id', 'rin'], (r) => /^\d{4}-[A-Z]{2}\d{2}$/.test(asText(r.rin)));
    const result: SweepResult = { checked: 0, problems: [] };
    await forEachOf(spread(dockets, DOCKETS_OPENED), async (docket) => {
      const [id, rin] = [asText(docket.docket_id), asText(docket.rin)];
      const page = (await ask<LiveArchetypeDossier>(`/entities/docket/${encodeURIComponent(id)}`)).body;
      const fact = page?.identifiers.find((i) => i.label === 'Rule number (RIN)');
      result.checked += 1;
      if (fact?.value !== rin) result.problems.push(`${id} shows ${fact?.value ?? 'no rule number'}, the source gives ${rin}`);
      // The page guesses a link where the data states none, so ask for the link that a reader gets.
      const target = fact && pageOfFact(fact, 'docket');
      if (target?.kind !== 'archetype') return;
      const rule = (await ask<LiveArchetypeDossier>(`/entities/${target.archetype}/${encodeURIComponent(target.key)}`)).body;
      if (!rule) result.problems.push(`${id} links to ${target.archetype} ${target.key}, which has no page`);
    });
    return result;
  },
};

export const READER_SWEEPS: Sweep[] = [chartBars, fullNames, mistypedNames, docketRules];
