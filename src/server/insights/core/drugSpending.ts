import { asOptionalNumber } from '../../../utils/civicPrimitives.ts';
import { cleanDrugBrand, type CmsMedicaidRow, type CmsPartDRow } from './coreTypes.ts';

export interface DrugSpending {
  brand: string;
  generic: string;
  manufacturer: string;
  partDUsd: number | null;
  medicaidUsd: number | null;
  totalUsd: number | null;
  beneficiaries: number | null;
  perPatientUsd: number | null;
}

export type MatchedDrug = DrugSpending & { partDUsd: number; medicaidUsd: number; totalUsd: number };

/** Combine duplicate rows within a program before joining. Unknown components leave the sum unknown. */
export function sumDrugAmounts(rows: CmsPartDRow[], key: 'total_spending_usd' | 'beneficiaries'): number | null {
  if (!rows.length) return null;
  let total = 0;
  for (const row of rows) {
    const amount = asOptionalNumber(row[key]);
    // Neither spending nor beneficiary counts can use negative suppression codes.
    if (amount == null || amount < 0) return null;
    total += amount;
  }
  return total;
}

/** Full outer join of the two all-manufacturer series in one benefit year. */
export function aggregateCombinedDrugs(partD: CmsPartDRow[], medicaid: CmsMedicaidRow[], year: number): DrugSpending[] {
  interface Group {
    brand: string;
    generic: string;
    partD: CmsPartDRow[];
    medicaid: CmsMedicaidRow[];
  }
  const groups = new Map<string, Group>();
  const makers = new Map<string, Map<string, number>>();
  function collect(rows: CmsPartDRow[], program: 'partD' | 'medicaid') {
    for (const row of rows) {
      if (Number(row.benefit_year) !== year) continue;
      const brand = cleanDrugBrand(row.brand_name ?? '');
      const generic = cleanDrugBrand(row.generic_name ?? '');
      // Missing identifiers cannot establish a match, even with another blank.
      const key = brand && generic ? JSON.stringify([brand.toLowerCase(), generic.toLowerCase()]) : `${program}-${groups.size}`;
      if (row.aggregation_level?.toLowerCase() !== 'all_manufacturers') {
        const maker = row.manufacturer_name?.trim();
        const amount = asOptionalNumber(row.total_spending_usd);
        if (program !== 'partD' || !maker || maker.toLowerCase() === 'overall' || amount == null || !brand || !generic) continue;
        const byMaker = makers.get(key) ?? new Map<string, number>();
        byMaker.set(maker, (byMaker.get(maker) ?? 0) + amount);
        makers.set(key, byMaker);
        continue;
      }
      const group: Group = groups.get(key) ?? { brand, generic, partD: [], medicaid: [] };
      group[program].push(row);
      groups.set(key, group);
    }
  }
  collect(partD, 'partD');
  collect(medicaid, 'medicaid');
  return Array.from(groups, ([key, group]) => {
    const partDUsd = sumDrugAmounts(group.partD, 'total_spending_usd');
    const medicaidUsd = sumDrugAmounts(group.medicaid, 'total_spending_usd');
    const beneficiaries = sumDrugAmounts(group.partD, 'beneficiaries');
    const ranked = [...(makers.get(key) ?? [])].sort((a, b) => b[1] - a[1]);
    return {
      brand: group.brand || 'Brand not reported',
      generic: group.generic,
      manufacturer: !ranked.length || !group.partD.length ? 'Not reported'
        : ranked[0][0] + (ranked.length > 1 ? ` (+${ranked.length - 1} more)` : ''),
      partDUsd,
      medicaidUsd,
      totalUsd: partDUsd == null || medicaidUsd == null ? null : partDUsd + medicaidUsd,
      beneficiaries,
      perPatientUsd: partDUsd != null && beneficiaries != null && beneficiaries > 0 ? partDUsd / beneficiaries : null,
    };
  });
}

/** The combined ranking has one denominator. Each unmatched program has its own list. */
export function drugLeaders(drugs: DrugSpending[], limit = 5) {
  const matched = drugs.filter((d): d is MatchedDrug => d.totalUsd != null)
    .sort((a, b) => b.totalUsd - a.totalUsd);
  const partD = drugs.filter((d) => d.partDUsd != null && d.medicaidUsd == null)
    .sort((a, b) => b.partDUsd! - a.partDUsd!);
  const medicaid = drugs.filter((d) => d.medicaidUsd != null && d.partDUsd == null)
    .sort((a, b) => b.medicaidUsd! - a.medicaidUsd!);
  const combined = matched.slice(0, limit);
  const shown = [...combined, ...partD.slice(0, limit), ...medicaid.slice(0, limit)];
  const missing = drugs.length - matched.length - partD.length - medicaid.length;
  const count = (rows: DrugSpending[]) => `${rows.length.toLocaleString('en-US')} ${rows.length === 1 ? 'drug has' : 'drugs have'}`;
  const scope = `${count(matched)} spending in both programs. ` +
    `${count(partD)} only a Part D amount and ${count(medicaid)} only a Medicaid amount.` +
    (missing ? ` Neither program reports an amount for ${missing.toLocaleString('en-US')} more.` : '');
  return { combined, shown, scope };
}
