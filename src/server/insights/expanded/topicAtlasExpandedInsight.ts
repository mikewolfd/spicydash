import type { InsightDashboard } from '../../../types/entities.ts';
import { sourceTables } from '../../dashboardSources.ts';
import { countStat } from '../insightStats.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydrateTopicAtlasInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, refspecDate, schemeNameMap, topSchemes } = ctx;
  const entryCount = data.atlasConcepts.length;
  const vocabularyName = (scheme: string): string =>
    schemeNameMap.get(scheme) || 'List without a published name';
  const headline = `These ${data.atlasSchemes.length} lists of subjects, names and codes hold ${entryCount.toLocaleString('en-US')} entries used to label public records`;

  return {
    ...base,
    title: 'Official subject lists behind bills and rules',
    ddkTables: sourceTables({
      'refspec.atlas-concepts': 'Terms, codes and definitions',
      'refspec.atlas-schemes': 'Vocabulary names and identifiers',
      'refspec.atlas-relations': 'Published links between terms',
    }),
    stats: [
      countStat({
        key: 'vocabularies',
        label: 'Lists',
        value: data.atlasSchemes.length,
        plainNote: 'From Congress, agencies, courts and others',
        stafferNote: 'refspec.atlas-schemes · rows',
      }),
      countStat({
        key: 'terms',
        label: 'Entries',
        value: data.atlasConcepts.length,
        plainNote: 'A term can be on several lists',
        stafferNote: 'refspec.atlas-concepts · rows',
      }),
      countStat({
        key: 'relationships',
        label: 'Relationships',
        value: data.atlasRelations.length,
        plainNote: 'Includes links within each list',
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
      primarySeriesName: 'Entries',
      sourceTable: 'refspec.atlas-concepts',
      title: 'Largest lists',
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
          { key: 'scheme', label: 'List' },
          { key: 'concepts', label: 'Entries', align: 'right', mono: true },
        ],
        subtitle: `All ${topSchemes.length} lists that have entries, largest first.`,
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
