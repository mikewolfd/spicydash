import { formatFecMatterType } from '../utils/civicLabelFormatters.ts';

/** The one matter-type label, so the dashboard and its table use the same words. */
export const formatFecMatterLabel = formatFecMatterType;

/** "open_under_review" becomes "Open under review"; a status already in plain words is kept. */
export function formatFecStatusLabel(rawStatus: string): string {
  const status = rawStatus.trim();
  if (!/[_-]/.test(status) && status !== status.toLowerCase()) return status;
  const words = status.replace(/[_\s-]+/g, ' ').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// The same matter can appear in several FEC collections. Only combine
// determinations that agree. Amounts paid are a separate measure.
export function summarizeFecMatters(rows: Record<string, unknown>[]) {
  const matters = new Map<string, {
    type: string; number: string; title: string; year: string; url: string; amounts: Set<number>;
  }>();
  for (const row of rows) {
    const id = String(row.matter_id ?? '').trim();
    if (!id) throw new Error('Missing FEC matter identifier');
    const type = String(row.matter_type ?? '');
    const matter = matters.get(id) ?? {
      type, number: String(row.native_matter_id ?? id), title: String(row.title ?? ''),
      year: String(row.report_year ?? ''), url: String(row.source_url ?? ''), amounts: new Set<number>(),
    };
    if (type !== matter.type) throw new Error('Conflicting FEC matter types');
    const amount = String(row.final_determination_amount ?? '').trim();
    if (type === 'administrative_fine' && amount && Number.isFinite(Number(amount))) {
      matter.amounts.add(Number(amount));
    }
    matters.set(id, matter);
  }
  const fines = [...matters.values()].filter(m => m.type === 'administrative_fine');
  const determinations = fines.flatMap(({ amounts, ...fine }) =>
    amounts.size === 1 ? [{ ...fine, amount: [...amounts][0] }] : []
  ).sort((a, b) => b.amount - a.amount || a.number.localeCompare(b.number));

  return {
    matters: [...matters.values()], determinations,
    missingOrConflicting: fines.length - determinations.length,
    total: determinations.reduce((sum, fine) => sum + Math.round(fine.amount * 100), 0) / 100,
  };
}
