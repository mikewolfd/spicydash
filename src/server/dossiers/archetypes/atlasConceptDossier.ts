import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { asRawString as str } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { readParquetFromUrl } from '../../graph/parquetLoaders.ts';
import { logDegradedRead } from '../../logger.ts';
import { findMedicarePartDDrugByName } from '../../extendedSearchService.ts';
import { getLiveManifest } from '../../manifestService.ts';
import { topicProfile, type Bill } from '../../topics.ts';
import {
  buildNotFoundDossier,
  type ArchetypeDossierContext,
} from '../dossierContext.ts';

export async function buildAtlasConceptDossier(
  ctx: ArchetypeDossierContext
): Promise<LiveArchetypeDossier> {
  const { spec, key, rollupMode, data } = ctx;
  const entries = data.atlas.exact(key);
  if (!entries.length) {
    const drug = await findMedicarePartDDrugByName(key);
    if (drug) {
      const spendFormatted =
        drug.spending >= 1e9
          ? `$${(drug.spending / 1e9).toFixed(2)}B`
          : drug.spending >= 1e6
            ? `$${(drug.spending / 1e6).toFixed(1)}M`
            : `$${Math.round(drug.spending).toLocaleString('en-US')}`;
      const displayTitle = drug.generic ? `${drug.brand} (${drug.generic})` : drug.brand;
      return {
        key: drug.brand,
        title: displayTitle,
        archetype: 'atlas-concept',
        archetypeLabel: 'Medicare Part D drug',
        engineGroup: 'legal-policy',
        subtitle: [
          drug.manufacturer || 'CMS Medicare Part D',
          drug.year ? `Benefit year ${drug.year}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        plainSummary: `${displayTitle} appears in CMS Medicare Part D drug spending records with ${spendFormatted} in reported spending${drug.year ? ` for ${drug.year}` : ''}.`,
        whyItMatters: '',
        catalogSources: ['spicygov'],
        servingTable: 'cms_part_d_drug_spending',
        rollupMode,
        supportsParentRollup: false,
        conflictCount: 0,
        identifiersHeading: 'CMS Part D drug record',
        identifiers: [
          { label: 'Brand name', value: drug.brand, system: 'plain' },
          ...(drug.generic
            ? [{ label: 'Generic name', value: drug.generic, system: 'plain' as const }]
            : []),
          ...(drug.manufacturer
            ? [{ label: 'Manufacturer', value: drug.manufacturer, system: 'plain' as const }]
            : []),
        ],
        stats: [
          {
            label: 'Medicare Part D spending',
            value: spendFormatted,
            plainNote: 'Reported CMS Part D total spending',
            stafferNote: 'cms_part_d_drug_spending.total_spending_usd',
          },
          ...(drug.year
            ? [
                {
                  label: 'Benefit year',
                  value: String(drug.year),
                  plainNote: 'Latest reported CMS benefit year',
                  stafferNote: 'cms_part_d_drug_spending.benefit_year',
                },
              ]
            : []),
          ...(drug.manufacturer
            ? [
                {
                  label: 'Manufacturer',
                  value: drug.manufacturer,
                  plainNote: 'CMS manufacturer grouping',
                  stafferNote: 'cms_part_d_drug_spending.manufacturer_name',
                },
              ]
            : []),
        ],
        relationships: [],
        tables: [
          {
            id: 'part-d-drug-summary',
            title: 'CMS Medicare Part D spending record',
            subtitle: 'Reported drug spending from the Centers for Medicare & Medicaid Services (CMS) Part D dashboard.',
            sourceTable: 'cms_part_d_drug_spending',
            columns: [
              { key: 'brand', label: 'Brand name' },
              { key: 'generic', label: 'Generic name' },
              { key: 'manufacturer', label: 'Manufacturer' },
              { key: 'year', label: 'Year', mono: true },
              { key: 'spending', label: 'Total spending', align: 'right', mono: true },
            ],
            rows: [
              {
                id: `drug-${drug.brand}`,
                cells: {
                  brand: drug.brand,
                  generic: drug.generic || '—',
                  manufacturer: drug.manufacturer || 'Overall',
                  year: drug.year ? String(drug.year) : '—',
                  spending: spendFormatted,
                },
                cellDestinations: {
                  brand: {
                    kind: 'dashboard',
                    insightId: 'medicare-medicaid-drugs',
                    label: `Inspect ${drug.brand} in Healthcare and drug spending`,
                    explorer: { query: drug.brand },
                  },
                },
              },
            ],
          },
        ],
        ddkTables: [
          {
            tableName: 'cms_part_d_drug_spending',
            plainRole: 'CMS Medicare Part D prescription drug spending',
            whereSql: `brand_name = '${drug.brand.replaceAll("'", "''")}'`,
          },
        ],
      };
    }
    return buildNotFoundDossier(spec, key, rollupMode);
  }
  return topicProfile(
    entries,
    rollupMode,
    async () => {
      const source = data.billSubjects;
      if (!source) return [];
      data.bills ??= readParquetFromUrl(source.url, ['bill_id', 'subjects'], 'bill_subjects')
        .then((rows) => (rows.length === source.rowCount ? (rows as Bill[]) : []));
      const bills = await data.bills;
      if (!bills.length) data.bills = undefined;
      return bills;
    },
    async (billIds) => {
      const metaMap = new Map<
        string,
        { title?: string; sponsor?: string; latestActionDate?: string; latestActionText?: string }
      >();
      if (!billIds.length) return metaMap;
      try {
        const manifest = await getLiveManifest();
        const { rows } = await readRowsByRowGroupKey<Record<string, unknown>>(
          manifest,
          'congress_bills',
          'bill_id',
          billIds,
          ['bill_id', 'title', 'sponsor_full_name', 'latest_action_date', 'latest_action_text']
        );
        for (const r of rows) {
          const bid = str(r.bill_id);
          if (!bid) continue;
          metaMap.set(bid, {
            title: str(r.title) || undefined,
            sponsor: str(r.sponsor_full_name)
              ? normalizeDisplayName(str(r.sponsor_full_name))
              : undefined,
            latestActionDate: str(r.latest_action_date).slice(0, 10) || undefined,
            latestActionText: str(r.latest_action_text) || undefined,
          });
        }
      } catch (err) {
        logDegradedRead('multiCatalog', 'congress_bills_topic_meta', err);
      }
      return metaMap;
    }
  );
}
