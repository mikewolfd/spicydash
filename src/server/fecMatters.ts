function humanizeSnakeCase(raw: string): string {
  const words = raw
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => word.toLowerCase());
  if (words.length === 0) return '';
  words[0] = words[0].charAt(0).toUpperCase() + words[0].slice(1);
  return words.join(' ');
}

export function formatFecMatterLabel(rawType: string): string {
  const norm = rawType.trim().toLowerCase().replace(/[\s-]+/g, '_');
  switch (norm) {
    case 'administrative_fine':
    case 'admin_fine':
    case 'af':
      return 'Administrative fine';
    case 'mur':
    case 'matter_under_review':
      return 'Enforcement matter (MUR)';
    case 'adr':
    case 'alternative_dispute_resolution':
      return 'Alternative dispute resolution (ADR)';
    case 'audit':
      return 'Audit';
    case 'ao':
    case 'advisory_opinion':
      return 'Advisory opinion';
    case '':
      return 'Enforcement matter';
    default:
      return humanizeSnakeCase(rawType);
  }
}

export function formatFecStatusLabel(rawStatus: string): string {
  const s = rawStatus.trim();
  if (!s) return '';
  if (/[_-]/.test(s) || s === s.toLowerCase()) {
    return humanizeSnakeCase(s);
  }
  return s;
}

// The same matter can appear in several FEC collections. Only combine
// determinations that agree. Amounts paid are a separate measure.
export function summarizeFecMatters(rows: Record<string, unknown>[]) {
  const matters = new Map<string, {
    id: string; type: string; number: string; title: string; description: string; year: string; url: string; amounts: Set<number>;
  }>();
  for (const row of rows) {
    const id = String(row.matter_id ?? '').trim();
    if (!id) throw new Error('Missing FEC matter identifier');
    const type = String(row.matter_type ?? '');
    const matter = matters.get(id) ?? {
      id, type, number: String(row.native_matter_id || id), title: String(row.title ?? ''), description: '',
      year: String(row.report_year ?? ''), url: String(row.source_url ?? ''), amounts: new Set<number>(),
    };
    if (type !== matter.type) throw new Error('Conflicting FEC matter types');
    matter.title ||= String(row.title ?? '');
    matter.description ||= String(row.description ?? '');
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
