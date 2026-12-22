import type { InsightDashboard } from '../../../types/entities.ts';
import { schemeLabel } from '../../../utils/graphKernel.ts';
import { measuredCounts, sourceTables } from '../../dashboardSources.ts';
import { partOf, takeawayList } from '../findings.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydrateTopicAtlasInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, refspecDate, schemeNameMap, topSchemes } = ctx;
  const schemeName = (scheme: string) => schemeNameMap.get(scheme) || schemeLabel(scheme);

  return {
    ...base,
    title: 'Federal policy topic vocabularies',
    ddkTables: sourceTables({
      'refspec.atlas-concepts': 'Terms, codes and definitions',
      'refspec.atlas-schemes': 'Vocabulary names and identifiers',
      'refspec.atlas-relations': 'Published links between terms',
    }),
    stats: measuredCounts('Vocabulary coverage', '', 'refspec.atlas-concepts', [
      ['Vocabularies', data.atlasSchemes.length, 'Source lists', 'refspec.atlas-schemes'],
      ['Source entries', data.atlasConcepts.length, 'A term may be used in multiple vocabularies'],
      ['Relationships', data.atlasRelations.length, 'Includes links within each vocabulary', 'refspec.atlas-relations'],
    ]).stats,
    dataSource: 'live',
    releaseId: data.refspecRelease,
    updatedDate: refspecDate,
    cardHeadline: `${data.atlasConcepts.length.toLocaleString('en-US')} vocabulary entries across ${data.atlasSchemes.length} vocabularies`,
    cardSummary: `Compare how Congress, agencies and courts classify the same subject. A term can have several meanings across the ${data.atlasSchemes.length} vocabularies.`,
    takeaways: takeawayList(
      topSchemes[0] &&
        `${schemeName(topSchemes[0][0])} is the largest vocabulary: ${partOf(topSchemes[0][1], data.atlasConcepts.length, 'entries')}.`
    ),
    comparisonChart: {
      ...base.comparisonChart,
      primarySeriesName: 'Vocabulary entries',
      sourceTable: 'refspec.atlas-concepts',
      title: 'Largest reference lists',
      subtitle: 'Counts include subject terms, codes and other classifications. The same name can appear in more than one list.',
      points: topSchemes.slice(0, 6).map(([scheme, count]) => ({
        label: schemeName(scheme),
        primaryValue: count,
        primaryLabel: `${count.toLocaleString('en-US')} entries`,
        explorerFilter: { filter: schemeName(scheme) },
      })),
    },
    tables: [
      {
        ...base.tables[0],
        columns: [
          { key: 'scheme', label: 'Vocabulary' },
          { key: 'branch', label: 'Identifier' },
          { key: 'concepts', label: 'Entries', align: 'right', mono: true },
        ],
        rows: topSchemes.map(([scheme, count]) => ({
          id: scheme,
          cells: {
            scheme: schemeName(scheme),
            branch: scheme,
            concepts: count.toLocaleString('en-US'),
          },
        })),
      },
    ],
  };
}
