import type { InsightDashboard } from '../../../types/entities.ts';
import { measuredCounts, sourceTables } from '../../dashboardSources.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydrateTopicAtlasInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, refspecDate, schemeNameMap, topSchemes } = ctx;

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
    comparisonChart: {
      ...base.comparisonChart,
      primarySeriesName: 'Vocabulary entries',
      sourceTable: 'refspec.atlas-concepts',
      title: 'Largest reference lists',
      subtitle: 'Counts include subject terms, codes and other classifications. The same name can appear in more than one list.',
      points: topSchemes.slice(0, 6).map(([scheme, count]) => ({
        label:
          schemeNameMap.get(scheme) ||
          scheme.replace(/^urn:ref:atlas-resource-scheme:/, ''),
        primaryValue: count,
        primaryLabel: `${count.toLocaleString('en-US')} entries`,
      })),
    },
    tables: [
      {
        ...base.tables[0],
        columns: [
          { key: 'scheme', label: 'Vocabulary' },
          { key: 'branch', label: 'Identifier' },
          { key: 'concepts', label: 'Entries' },
        ],
        rows: topSchemes.map(([scheme, count]) => ({
          id: scheme,
          cells: {
            scheme:
              schemeNameMap.get(scheme) ||
              scheme.replace(/^urn:ref:atlas-resource-scheme:/, ''),
            branch: scheme,
            concepts: count.toLocaleString('en-US'),
          },
        })),
      },
    ],
  };
}
