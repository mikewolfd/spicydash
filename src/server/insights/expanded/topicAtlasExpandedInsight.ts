import type { InsightDashboard } from '../../../types/entities.ts';
import { sourceTables } from '../../dashboardSources.ts';
import { shareOf } from '../insightStats.ts';
import { countStat } from '../insightStats.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydrateTopicAtlasInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, refspecDate, schemeNameMap, topSchemes } = ctx;
  const entryCount = data.atlasConcepts.length;
  const vocabularyName = (scheme: string): string =>
    schemeNameMap.get(scheme) || 'Vocabulary without a published name';
  const largest = topSchemes[0];
  const largestShare = largest ? shareOf(largest[1], entryCount) : null;
  const headline =
    largest && largestShare != null
      ? `${vocabularyName(largest[0])} holds ${Math.round(largestShare)}% of the ${entryCount.toLocaleString('en-US')} entries in ${data.atlasSchemes.length} official vocabularies`
      : `${entryCount.toLocaleString('en-US')} entries across ${data.atlasSchemes.length} official vocabularies`;

  return {
    ...base,
    title: 'Federal policy topic vocabularies',
    ddkTables: sourceTables({
      'refspec.atlas-concepts': 'Terms, codes and definitions',
      'refspec.atlas-schemes': 'Vocabulary names and identifiers',
      'refspec.atlas-relations': 'Published links between terms',
    }),
    stats: [
      countStat({
        key: 'vocabularies',
        label: 'Vocabularies',
        value: data.atlasSchemes.length,
        plainNote: 'Source lists',
        stafferNote: 'refspec.atlas-schemes · rows',
      }),
      countStat({
        key: 'terms',
        label: 'Source entries',
        value: data.atlasConcepts.length,
        plainNote: 'A term may be used in multiple vocabularies',
        stafferNote: 'refspec.atlas-concepts · rows',
      }),
      countStat({
        key: 'relationships',
        label: 'Relationships',
        value: data.atlasRelations.length,
        plainNote: 'Includes links within each vocabulary',
        stafferNote: 'refspec.atlas-relations · rows',
      }),
    ],
    dataSource: 'live',
    releaseId: data.refspecRelease,
    updatedDate: refspecDate,
    cardHeadline: headline,
    cardSummary: `${headline}. Compare how Congress, agencies and courts classify the same subject.`,
    comparisonChart: {
      ...base.comparisonChart,
      primarySeriesName: 'Vocabulary entries',
      sourceTable: 'refspec.atlas-concepts',
      title: 'Largest reference lists',
      subtitle: 'Counts include subject terms, codes and other classifications. The same name can appear in more than one list.',
      points: topSchemes.slice(0, 6).map(([scheme, count]) => ({
        label: vocabularyName(scheme),
        primaryValue: count,
        primaryLabel: `${count.toLocaleString('en-US')} entries`,
        ...(schemeNameMap.has(scheme) ? { tableFilter: { filter: vocabularyName(scheme) } } : {}),
      })),
    },
    tables: [
      {
        ...base.tables[0],
        columns: [
          { key: 'scheme', label: 'Vocabulary' },
          { key: 'concepts', label: 'Entries', align: 'right', mono: true },
        ],
        subtitle: `All ${topSchemes.length} vocabularies that have entries, largest first.`,
        rows: topSchemes.map(([scheme, count], idx) => ({
          id: `vocabulary-${idx}`,
          cells: {
            scheme: vocabularyName(scheme),
            concepts: count.toLocaleString('en-US'),
          },
          sortValues: { concepts: count },
        })),
      },
    ],
  };
}
