import type { EntityArchetypeId } from '../../../types/navigation.ts';
import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
  normalizeJudgeLookupName,
} from '../../../utils/displayNormalization.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

const JUDICIAL_TABS: DashboardExplorerTab[] = [
  { id: 'reimbursements', label: 'Travel and seminar reimbursements', sourceTable: 'court_financial_disclosure_reimbursements' },
  { id: 'gifts', label: 'Reported gifts', sourceTable: 'court_financial_disclosure_gifts' },
];

interface JudgePersonInfo {
  name: string;
  slug: string;
  fjcId: string;
}

interface JudgeDisclosureInfo {
  personId: string;
  year: string;
}

function buildJudicialLookupMaps(
  discRows: Record<string, unknown>[],
  peopleRows: Record<string, unknown>[]
): {
  personMap: Map<string, JudgePersonInfo>;
  discMap: Map<string, JudgeDisclosureInfo>;
} {
  const personMap = new Map<string, JudgePersonInfo>();
  for (const p of peopleRows) {
    const pid = s(p.person_id);
    if (!pid) continue;
    const name = normalizeJudgeLookupName(
      normalizeDisplayName(
        [s(p.name_first), s(p.name_middle), s(p.name_last), s(p.name_suffix)].filter(Boolean).join(' ')
      )
    );
    personMap.set(pid, { name, slug: s(p.slug), fjcId: s(p.fjc_id) });
  }
  const discMap = new Map<string, JudgeDisclosureInfo>();
  for (const d of discRows) {
    const did = s(d.financial_disclosure_id);
    if (!did) continue;
    discMap.set(did, { personId: s(d.person_id), year: s(d.year) });
  }
  return { personMap, discMap };
}

export function formatJudicialGiftValue(raw: unknown): string {
  const txt = s(raw).trim();
  if (!txt || /^[-—–]+$/.test(txt) || /^(?:n\/?a|none|blank|not\s+reported)$/i.test(txt)) {
    return 'Not reported';
  }
  const cleanNumeric =
    /^(?:over|under|approx\.?|about|~)?\s*\$?\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?(?:\s*(?:[-–]|to)\s*\$?\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?)?$/i.test(txt) ||
    /^(?:over|under|approx\.?|about|~)?\s*\$?\s*\d+(?:\.\d{1,2})?$/i.test(txt);
  if (cleanNumeric) return txt;
  return 'Unreadable in source';
}

export function transformJudicialGiftRows(
  giftRows: Record<string, unknown>[],
  discRows: Record<string, unknown>[],
  peopleRows: Record<string, unknown>[]
): ExplorerRow[] {
  const { personMap, discMap } = buildJudicialLookupMaps(discRows, peopleRows);
  return giftRows
    .map((r, i) => {
      const disc = discMap.get(s(r.financial_disclosure_id));
      const person = disc ? personMap.get(disc.personId) : undefined;
      const yr = disc?.year || '—';
      const src = normalizeDisplayName(s(r.source));
      const val = formatJudicialGiftValue(r.value);
      const hasReadableVal = val !== 'Not reported' && val !== 'Unreadable in source';
      const desc = s(r.description);
      const completeness = (src ? 2 : 0) + (hasReadableVal ? 2 : 0) + (desc && desc.length > 12 ? 1 : 0);
      return {
        completeness,
        yrNum: n(yr),
        row: {
          id: `j-gift-${s(r.gift_id) || i}`,
          _filterVal: yr,
          cells: {
            judge: person?.name || 'Federal judge',
            source: src || 'Unspecified source',
            description: desc || '—',
            value: val,
            year: yr,
          },
          cellDestinations: person?.fjcId
            ? { judge: { kind: 'archetype' as const, archetype: 'federal-judge' as EntityArchetypeId, key: person.fjcId } }
            : person?.name
              ? { judge: { kind: 'archetype' as const, archetype: 'federal-judge' as EntityArchetypeId, key: person.name } }
              : undefined,
          sortValues: { year: n(yr) },
        } as ExplorerRow,
      };
    })
    .sort((a, b) => b.completeness - a.completeness || b.yrNum - a.yrNum)
    .map((x) => x.row);
}

export function transformJudicialReimbursementRows(
  reimbRows: Record<string, unknown>[],
  discRows: Record<string, unknown>[],
  peopleRows: Record<string, unknown>[]
): ExplorerRow[] {
  const { personMap, discMap } = buildJudicialLookupMaps(discRows, peopleRows);
  return reimbRows
    .map((r, i) => {
      const disc = discMap.get(s(r.financial_disclosure_id));
      const person = disc ? personMap.get(disc.personId) : undefined;
      const yr = disc?.year || '—';
      return {
        yrNum: n(yr),
        row: {
          id: `j-reimb-${s(r.reimbursement_id) || i}`,
          _filterVal: yr,
          cells: {
            judge: person?.name || 'Federal judge',
            source: normalizeDisplayName(s(r.source, 'Sponsor')),
            location: normalizeDisplayName(s(r.location)) || '—',
            purpose: s(r.purpose, '—').slice(0, 120),
            year: yr,
          },
          cellDestinations: person?.fjcId
            ? { judge: { kind: 'archetype' as const, archetype: 'federal-judge' as EntityArchetypeId, key: person.fjcId } }
            : person?.name
              ? { judge: { kind: 'archetype' as const, archetype: 'federal-judge' as EntityArchetypeId, key: person.name } }
              : undefined,
          sortValues: { year: n(yr) },
        } as ExplorerRow,
      };
    })
    .sort((a, b) => b.yrNum - a.yrNum)
    .map((x) => x.row);
}

export async function loadJudicialRecusalExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = JUDICIAL_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'reimbursements';

  const [discRows, peopleRows] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'court_financial_disclosures',
      ['financial_disclosure_id', 'person_id', 'year', 'download_filepath'],
      33000,
      35000
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
    readExplorerSliceRows(
      ctx.manifest,
      'court_people',
      ['person_id', 'name_first', 'name_middle', 'name_last', 'name_suffix', 'slug', 'fjc_id'],
      16500,
      17000
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
  ]);

  if (activeTab === 'gifts') {
    const giftRows = await readExplorerSliceRows(
      ctx.manifest,
      'court_financial_disclosure_gifts',
      ['gift_id', 'financial_disclosure_id', 'source', 'description', 'value'],
      2100,
      2500
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformJudicialGiftRows(giftRows, discRows, peopleRows);
    return {
      title: 'Explore federal judge travel and gift disclosures',
      subtitle: 'Judicial gift disclosures joined with federal judge identities from CourtListener.',
      searchPlaceholder: 'Search judge name, gift source, or description…',
      sourceTable: 'court_financial_disclosure_gifts',
      tabs: JUDICIAL_TABS,
      activeTab,
      filterLabel: 'Filing year',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('court_financial_disclosure_gifts'),
      scannedRows: giftRows.length,
      columns: [
        { key: 'judge', label: 'Federal judge' },
        { key: 'source', label: 'Gift source' },
        { key: 'description', label: 'Description' },
        { key: 'value', label: 'Reported value', align: 'right', mono: true },
        { key: 'year', label: 'Year', align: 'right', mono: true },
      ],
      rows,
    };
  }

  const reimbRows = await readExplorerSliceRows(
    ctx.manifest,
    'court_financial_disclosure_reimbursements',
    ['reimbursement_id', 'financial_disclosure_id', 'source', 'location', 'purpose', 'date_raw'],
    2000,
    3000
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformJudicialReimbursementRows(reimbRows, discRows, peopleRows);
  return {
    title: 'Explore federal judge travel and gift disclosures',
    subtitle: 'Privately funded judicial travel and seminar reimbursements joined with judge names.',
    searchPlaceholder: 'Search judge name, law school, sponsor, or location…',
    sourceTable: 'court_financial_disclosure_reimbursements',
    tabs: JUDICIAL_TABS,
    activeTab,
    filterLabel: 'Filing year',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('court_financial_disclosure_reimbursements'),
    scannedRows: reimbRows.length,
    columns: [
      { key: 'judge', label: 'Federal judge' },
      { key: 'source', label: 'Funding source' },
      { key: 'location', label: 'Location' },
      { key: 'purpose', label: 'Purpose' },
      { key: 'year', label: 'Year', align: 'right', mono: true },
    ],
    rows,
  };
}
