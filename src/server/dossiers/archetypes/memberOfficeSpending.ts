/** What a House member's office spent, from the House's quarterly Statements of Disbursements. */
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { asNumber as n, asString as s, formatIsoDate, formatUtcShortDate } from '../../../utils/civicPrimitives.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { fmtReportedUsd } from '../../reportedText.ts';
import { buildRelatedTable } from '../definedRecords/buildDefinedRecord.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows, type KeyedRows } from '../keyedReads.ts';
import { foldName } from '../sameNameChoices.ts';

const OFFICE_SPENDING: LookupTable = {
  table: 'house_disbursements_summary',
  keyColumn: 'organization',
  columns: ['report_year', 'report_period_end', 'row_kind', 'organization', 'description', 'qtd_amount'],
  // The build finds the member of each office (see publish/lookupJoins.ts).
  keysOf: (row) => [s(row.bioguide_id)],
  shape: {
    columns: ['member', 'year', 'through', 'category', 'amount'],
    of: (row) => ({ member: s(row.bioguide_id), year: n(row.report_year), through: formatIsoDate(row.report_period_end), category: categoryOf(row), amount: n(row.qtd_amount) }),
  },
  onlyFromLookup: true,
};

export const OFFICE_SPENDING_LOOKUPS = [OFFICE_SPENDING];

type Category = 'staff' | 'travel' | 'rent' | 'mail' | 'other';

function categoryOf(row: RawDossierRow): Category {
  const text = s(row.description).toUpperCase();
  if (text.startsWith('PERSONNEL')) return 'staff';
  if (text.startsWith('TRAVEL')) return 'travel';
  if (text.startsWith('RENT')) return 'rent';
  return /FRANKED|PRINTING/.test(text) ? 'mail' : 'other';
}

const SUFFIX = /\s(?:jr|sr|ii|iii|iv|md|phd)$/;
/** "2025 HON. DONALD S. BEYER  JR." is year 2025 and "donald s beyer". */
function readOffice(organization: string): { year: number; name: string } | undefined {
  const [, year, name] = organization.match(/^(\d{4})\s+HON\.\s*(.+)$/i) ?? [];
  return name ? { year: Number(year), name: foldName(name).replace(SUFFIX, '') } : undefined;
}

interface HouseMember {
  id: string;
  last: string;
  /** First letters of the given names, since the House writes "Rick" where others write "Eric". */
  initials: ReadonlySet<string>;
  names: ReadonlySet<string>;
  years: [first: number, last: number][];
}

/**
 * Finds the member an office is named after. The House gives no ID, so the last name must match a
 * member who served that year. Where several share it, the given name has to single one out.
 */
export function createOfficeOwnerLookup(members: RawDossierRow[], terms: RawDossierRow[]): (organization: string) => string | undefined {
  const years = new Map<string, [number, number][]>();
  for (const term of terms) {
    if (s(term.term_type) !== 'rep') continue;
    const [first, last] = [term.term_start, term.term_end].map((day) => Number(formatIsoDate(day).slice(0, 4)));
    years.set(s(term.bioguide_id), [...(years.get(s(term.bioguide_id)) ?? []), [first, last]]);
  }
  const house = members.flatMap((member): HouseMember[] => {
    const served = years.get(s(member.bioguide_id));
    const last = foldName(s(member.name_last)).replace(SUFFIX, '');
    if (!served || !last) return [];
    const given = foldName([member.name_first, member.name_nickname, s(member.name_official_full)].map((name) => s(name)).join(' ')).split(' ').filter((word) => word && !last.split(' ').includes(word));
    return [{ id: s(member.bioguide_id), last, names: new Set(given), initials: new Set(given.map((word) => word[0])), years: served }];
  });
  const found = new Map<string, string | undefined>();
  const find = (organization: string): string | undefined => {
    const office = readOffice(organization);
    if (!office) return undefined;
    const given = (member: HouseMember) => office.name.slice(0, -member.last.length).trim().split(' ').filter(Boolean);
    const fitting = house.filter(
      (member) => office.name.endsWith(` ${member.last}`) && member.years.some(([first, last]) => first <= office.year && last >= office.year) && given(member).some((word) => member.initials.has(word[0]))
    );
    const named = fitting.filter((member) => given(member).some((word) => word.length > 1 && member.names.has(word)));
    const [owner, another] = named.length > 0 ? named : fitting;
    return another ? undefined : owner?.id;
  };
  return (organization) => {
    if (!found.has(organization)) found.set(organization, find(organization));
    return found.get(organization);
  };
}

export const readOfficeSpending = (bioguideId: string): Promise<KeyedRows> => readKeyedRows(OFFICE_SPENDING, [bioguideId]);

/** One row for each calendar year. Refunds are subtracted, as the House does. */
export function sumOfficeSpending(rows: RawDossierRow[]): RawDossierRow[] {
  const years = new Map<number, Record<Category | 'total' | 'year', number> & { through: string }>();
  for (const row of rows) {
    const year = n(row.year);
    const sum = years.get(year) ?? { year, through: '', total: 0, staff: 0, travel: 0, rent: 0, mail: 0, other: 0 };
    sum.total += n(row.amount);
    sum[s(row.category) as Category] += n(row.amount);
    if (s(row.through) > sum.through) sum.through = s(row.through);
    years.set(year, sum);
  }
  return [...years.values()].sort((a, b) => b.year - a.year);
}

const money = (key: Category | 'total', label: string) => ({ key, label, value: (row: RawDossierRow) => fmtReportedUsd(row[key]), align: 'right' as const, mono: true });

export function addOfficeSpending(dossier: LiveArchetypeDossier, spending: KeyedRows): LiveArchetypeDossier {
  if (spending.rows.length === 0) return dossier;
  return {
    ...dossier,
    tables: [
      ...dossier.tables,
      ...buildRelatedTable({
        id: 'member-office-spending',
        title: 'What the House office spent',
        subtitle: 'Public money for staff, travel and other costs of the office, by calendar year.',
        scopeNote: () => 'From the House’s quarterly reports since 2016. Refunds are subtracted.',
        fields: [
          { key: 'year', label: 'Year', value: (row) => (s(row.through).endsWith('-12-31') ? s(row.year) : `${s(row.year)}, through ${formatUtcShortDate(s(row.through))}`), mono: true },
          money('total', 'Total'),
          money('staff', 'Staff pay'),
          money('travel', 'Travel'),
          money('rent', 'Rent, phones and utilities'),
          money('mail', 'Mail and printing'),
          money('other', 'Other'),
        ],
      }, OFFICE_SPENDING.table, { ...spending, rows: sumOfficeSpending(spending.rows) }),
    ],
    ddkTables: [...dossier.ddkTables, { tableName: OFFICE_SPENDING.table, plainRole: 'What House offices spent, by quarter' }],
  };
}
