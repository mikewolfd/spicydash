import type { LiveArchetypeDossier } from '../types/entities.ts';
import type { KeyStat } from '../types/visualizations.ts';
import { getRecordTypeLabel } from '../data/recordTypeLabels.ts';
import { formatCatalogUpdatedLabel } from './formatters.ts';

function isExactUsableStat(stat: KeyStat): boolean {
  const val = String(stat.value ?? '').trim();
  if (!val || /^(?:n\/a|not covered|unavailable|unknown|-|—)$/i.test(val)) {
    return false;
  }
  if (/^0(?:\.0+)?%?$/.test(val)) return false;
  if (stat.coverage) {
    return stat.coverage.state === 'complete';
  }
  const scope = (stat.scopeNote ?? '').toLowerCase();
  if (/\b(?:partial|sample|sampled|unavailable|failed|not covered|not loaded|at least|capped)\b/.test(scope)) {
    return false;
  }
  return true;
}

const PRESERVE_ACRONYMS = new Set([
  'OIRA', 'GAO', 'FARA', 'FEC', 'SEC', 'CMS', 'EPA', 'IRS', 'FDA', 'HHS',
  'GSA', 'CBO', 'CRS', 'DOE', 'DOJ', 'DOD', 'DHS', 'OMB', 'NRC', 'FCC',
  'OGE', 'ADR', 'APA', 'CFR', 'CIK', 'EIN', 'NPI', 'CCN', 'RIN', 'ACS',
  'SCDB', 'SCOTUS', 'PAC', 'LDA', 'EO', 'FY', 'U.S.', 'U.S.C.', 'USA',
  'Medicare', 'Medicaid', 'Congress', 'Senate', 'House', 'Supreme', 'White',
]);

function lowercaseStatLabel(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .map((word) => {
      const stripped = word.replace(/[,;:()]+$/g, '');
      const clean = word.replace(/[.,;:()]+$/g, '');
      if (
        PRESERVE_ACRONYMS.has(stripped) ||
        PRESERVE_ACRONYMS.has(clean) ||
        /^[A-Z]{2,6}s?$/.test(clean)
      ) {
        return word;
      }
      return word.toLowerCase();
    })
    .join(' ');
}

function formatStatPhrase(stat: KeyStat): string {
  const value = String(stat.value).trim();
  const label = lowercaseStatLabel(stat.label);
  const unit = stat.unit ? stat.unit.trim().toLowerCase() : '';
  if (!unit) return `${value} ${label}`;
  const labelLower = label.toLowerCase();
  const unitFirst = unit.split(/\s+/)[0] ?? '';
  if (
    labelLower.includes(unit) ||
    (unitFirst.length >= 4 && labelLower.includes(unitFirst.replace(/s$/, '')))
  ) {
    return `${value} ${label}`;
  }
  return `${value} ${unit} (${label})`;
}

function withArticle(noun: string): string {
  const trimmed = noun.trim();
  if (/^u\.s\./i.test(trimmed)) return `a ${trimmed}`;
  return /^[aeiou]/i.test(trimmed) ? `an ${trimmed}` : `a ${trimmed}`;
}

function formatIsoOrReadableDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const fromCatalog = formatCatalogUpdatedLabel(trimmed);
  if (fromCatalog) {
    return fromCatalog.replace(/^Catalog updated\s+/i, '');
  }
  const isoMatch = trimmed.match(/\b(19|20)\d{2}-\d{2}-\d{2}\b/);
  if (isoMatch) {
    const dt = new Date(`${isoMatch[0]}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      });
    }
  }
  return null;
}

function extractDossierDateCoverage(dossier: LiveArchetypeDossier): string | null {
  if (dossier.staleData?.asOf) {
    const formatted = formatIsoOrReadableDate(dossier.staleData.asOf);
    if (formatted) return `Showing saved records as of ${formatted}.`;
  }
  if (dossier.documentContent?.effectiveOn) {
    const formatted = formatIsoOrReadableDate(dossier.documentContent.effectiveOn);
    if (formatted) return `Effective ${formatted}.`;
  }
  const years: number[] = [];
  for (const rel of dossier.relationships) {
    for (const raw of [rel.validFrom, rel.validThrough]) {
      const m = raw?.match(/\b(19|20)\d{2}\b/);
      if (m) years.push(Number(m[0]));
    }
  }
  for (const tbl of dossier.tables) {
    for (const row of tbl.rows) {
      for (const [k, v] of Object.entries(row.cells)) {
        if (/(?:date|year|filed|published|signed|period)/i.test(k)) {
          const m = v.match(/\b(19|20)\d{2}\b/);
          if (m) years.push(Number(m[0]));
        }
      }
    }
  }
  if (years.length === 0) return null;
  const minY = Math.min(...years);
  const maxY = Math.max(...years);
  if (minY === maxY) return `Records shown cover ${maxY}.`;
  return `Records shown cover ${minY}–${maxY}.`;
}

/**
 * Pure rule-based 2–3 sentence "At a glance" summary for every profile (UX-27 / D2).
 * Only cites exact, present figures; omits any sentence whose metric is partial or missing.
 */
export function buildProfileAtAGlance(dossier: LiveArchetypeDossier): string {
  const noun = getRecordTypeLabel(dossier.archetype, 1);
  const title = dossier.title.trim().replace(/\.+$/, '');
  const firstSentence = `${title} is ${withArticle(noun)} profile built from public federal records.`;

  const exactStats = dossier.stats.filter(isExactUsableStat).slice(0, 3);
  const statsSentence =
    exactStats.length > 0
      ? `Key counts include ${exactStats.map(formatStatPhrase).join(', ')}.`
      : dossier.relationships.length > 0
        ? `This profile links ${dossier.relationships.length.toLocaleString('en-US')} documented ${dossier.relationships.length === 1 ? 'connection' : 'connections'} across public filings.`
        : null;

  const dateSentence = extractDossierDateCoverage(dossier);
  return [firstSentence, statsSentence, dateSentence].filter(Boolean).join(' ');
}

/**
 * Pure rule-based 2–3 sentence "At a glance" summary for every dashboard (UX-27 / D2).
 */
export function buildDashboardAtAGlance(args: {
  title: string;
  stats: KeyStat[];
  updatedDate?: string | null;
}): string {
  const firstSentence = `${args.title} brings together linked public filings in one searchable view.`;
  const exactStats = args.stats.filter(isExactUsableStat).slice(0, 3);
  const statsSentence =
    exactStats.length > 0
      ? `Exact figures include ${exactStats.map(formatStatPhrase).join(', ')}.`
      : null;
  const dateLabel = formatIsoOrReadableDate(args.updatedDate);
  const dateSentence = dateLabel ? `Source catalog updated ${dateLabel}.` : null;
  return [firstSentence, statsSentence, dateSentence].filter(Boolean).join(' ');
}

/**
 * Pure rule-based 2–3 sentence "At a glance" summary for every topic briefing (UX-27 / D2).
 */
export function buildTopicAtAGlance(args: {
  topicName: string;
  stats: KeyStat[];
  updatedDate?: string | null;
}): string {
  const firstSentence = `${args.topicName} connects federal agencies, proposed rules, bills, and lobbying disclosures on this subject.`;
  const exactStats = args.stats.filter(isExactUsableStat).slice(0, 3);
  const statsSentence =
    exactStats.length > 0
      ? `Exact totals include ${exactStats.map(formatStatPhrase).join(', ')}.`
      : null;
  const dateLabel = formatIsoOrReadableDate(args.updatedDate);
  const dateSentence = dateLabel ? `Source catalog updated ${dateLabel}.` : null;
  return [firstSentence, statsSentence, dateSentence].filter(Boolean).join(' ');
}
