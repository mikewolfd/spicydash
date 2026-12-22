import type { CoverageState } from '../../../types/coverage.ts';
import type { DdkTableRef } from '../../../types/navigation.ts';
import type {
  DataTableSection,
  KeyStat,
} from '../../../types/visualizations.ts';
import {
  asNumber as n,
  asString as s,
  isPlaceholderEntityKey,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

export function transformCorporateFamilyEnrichment(
  opts: { name: string; secCik?: string },
  secRows: RawDossierRow[],
  awardRows: RawDossierRow[],
  meetingRows: RawDossierRow[],
  coverage?: {
    sec?: CoverageState;
    awards?: CoverageState;
    meetings?: CoverageState;
  }
): { tables: DataTableSection[]; stats: KeyStat[]; ddkTables: DdkTableRef[] } {
  const tables: DataTableSection[] = [];
  const stats: KeyStat[] = [];
  const ddkTables: DdkTableRef[] = [];

  const cleanName = opts.name.trim().toLowerCase();
  const cleanCik = (opts.secCik ?? '').replace(/^0+/, '').trim();

  const secMatches = cleanCik
    ? secRows
        .filter((f) => s(f.cik).replace(/^0+/, '') === cleanCik)
        .sort((a, b) => s(b.filing_date).localeCompare(s(a.filing_date)))
    : [];

  if (secMatches.length > 0) {
    tables.push({
      id: 'corp-sec-filings',
      title: 'SEC EDGAR corporate filings',
      subtitle: 'Recent Securities and Exchange Commission disclosures matched to this company.',
      sourceTable: 'sec_filings',
      ...(coverage?.sec ? { coverage: coverage.sec } : {}),
      columns: [
        { key: 'form', label: 'Form', mono: true },
        { key: 'date', label: 'Filed', mono: true },
        { key: 'cik', label: 'SEC CIK', mono: true },
        { key: 'accession', label: 'Accession number', mono: true },
      ],
      rows: secMatches.slice(0, 30).map((f, idx) => ({
        id: `sec-${idx}`,
        cells: {
          form: s(f.form) || '—',
          date: formatCleanDateToken(s(f.filing_date)) || '—',
          cik: s(f.cik) || '—',
          accession: s(f.accession) || '—',
        },
        cellHrefs: s(f.filing_url).startsWith('http')
          ? { accession: { url: s(f.filing_url), label: 'Open SEC filing', external: true } }
          : undefined,
      })),
    });
    stats.push({
      label: 'SEC filings',
      value: secMatches.length.toLocaleString('en-US'),
      targetSectionId: 'corp-sec-filings',
      plainNote: 'EDGAR disclosures matched in the indexed corporate slice.',
      stafferNote: 'sec_filings by CIK.',
    });
    ddkTables.push({ tableName: 'sec_filings', plainRole: 'SEC EDGAR corporate disclosure filings' });
  }

  const normalizeCorpName = (raw: string): string =>
    raw
      .toLowerCase()
      .replace(/^the\s+/, '')
      .replace(/,?\s+(?:&|and)\s+(?:co\.?|company)\b/g, '')
      .replace(/,?\s+\b(?:inc\.?|corp\.?|corporation|llc|llp|ltd\.?|limited|plc|co\.?|company|holdings?)\b\.?/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const normTarget = normalizeCorpName(cleanName);
  const matchOrgText = (text: string): boolean => {
    const raw = text.toLowerCase().trim();
    if (!raw) return false;
    if (cleanName && raw === cleanName.toLowerCase().trim()) return true;
    const normCand = normalizeCorpName(raw);
    return Boolean(normTarget && normTarget.length >= 4 && normCand === normTarget);
  };

  const awardMatches = awardRows
    .filter((a) => matchOrgText(s(a.recipient_name)))
    .sort((a, b) => n(b.federal_action_obligation) - n(a.federal_action_obligation));

  if (awardMatches.length > 0) {
    const totalAwards = awardMatches.reduce((acc, a) => acc + n(a.federal_action_obligation), 0);
    tables.push({
      id: 'corp-federal-awards',
      title: 'Federal contracts and awards (USAspending)',
      subtitle: 'Federal contract and assistance award transactions matched in USAspending.',
      sourceTable: 'usaspending_transactions',
      ...(coverage?.awards ? { coverage: coverage.awards } : {}),
      columns: [
        { key: 'agency', label: 'Agency code', mono: true },
        { key: 'type', label: 'Award type and key' },
        { key: 'date', label: 'Action date', mono: true },
        { key: 'amount', label: 'Obligated', align: 'right', mono: true },
      ],
      rows: awardMatches.slice(0, 30).map((a, idx) => ({
        id: `awd-${idx}`,
        cells: {
          agency: s(a.awarding_agency_code) || '—',
          type: [normalizeDisplayName(s(a.award_family)), s(a.award_key)].filter(Boolean).join(' · ') || '—',
          date: formatCleanDateToken(s(a.action_date)) || '—',
          amount: formatUsdCompact(n(a.federal_action_obligation)),
        },
      })),
    });
    stats.push({
      label: 'Indexed federal awards',
      value: formatUsdCompact(totalAwards),
      unit: `${awardMatches.length} awards`,
      targetSectionId: 'corp-federal-awards',
      plainNote: 'Federal award transactions matched in USAspending.',
      stafferNote: 'usaspending_transactions matched by recipient name.',
    });
    ddkTables.push({ tableName: 'usaspending_transactions', plainRole: 'USAspending federal contracts and grants' });
  }

  const meetingMatches = meetingRows
    .filter((m) => matchOrgText(s(m.requestor_organization)))
    .sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)));

  if (meetingMatches.length > 0) {
    tables.push({
      id: 'corp-oira-meetings',
      title: 'White House OIRA regulatory meetings',
      subtitle: 'EO 12866 stakeholder meetings where this company met with federal regulatory reviewers.',
      sourceTable: 'oira_meetings',
      ...(coverage?.meetings ? { coverage: coverage.meetings } : {}),
      columns: [
        { key: 'date', label: 'Meeting date', mono: true },
        { key: 'rin', label: 'Rule RIN', mono: true },
        { key: 'rule', label: 'Rule title' },
        { key: 'rep', label: 'Representative' },
      ],
      rows: meetingMatches.slice(0, 30).map((m, idx) => {
        const validRin = isPlaceholderEntityKey(m.rin) ? '' : s(m.rin);
        return {
          id: `cmtg-${idx}`,
          cells: {
            date: formatCleanDateToken(s(m.meeting_date)) || '—',
            rin: validRin || '—',
            rule: clip(s(m.title) || '—', 120),
            rep: normalizeDisplayName(s(m.requestor_name)) || '—',
          },
          cellDestinations: validRin
            ? { rin: { kind: 'archetype', archetype: 'federal-rule', key: validRin } }
            : undefined,
        };
      }),
    });
    ddkTables.push({ tableName: 'oira_meetings', plainRole: 'White House OIRA stakeholder meetings' });
  }

  return { tables, stats, ddkTables };
}

export async function enrichCorporateFamilyDossier(opts: {
  name: string;
  secCik?: string;
}): Promise<{ tables: DataTableSection[]; stats: KeyStat[]; ddkTables: DdkTableRef[] }> {
  const [secSlice, awardsSlice, meetingsSlice] = await Promise.all([
    readCachedDossierSlice('sec_filings', ['cik', 'accession', 'form', 'filing_date', 'filing_url'], 2000),
    readCachedDossierSlice(
      'usaspending_transactions',
      ['award_key', 'award_family', 'awarding_agency_code', 'recipient_name', 'recipient_uei', 'federal_action_obligation', 'action_date', 'fiscal_year'],
      5000
    ),
    readCachedDossierSlice('oira_meetings', ['rin', 'meeting_date', 'requestor_name', 'requestor_organization', 'title'], 2000),
  ]);

  return transformCorporateFamilyEnrichment(
    opts,
    secSlice.rows,
    awardsSlice.rows,
    meetingsSlice.rows,
    {
      sec: secSlice.coverage,
      awards: awardsSlice.coverage,
      meetings: meetingsSlice.coverage,
    }
  );
}
