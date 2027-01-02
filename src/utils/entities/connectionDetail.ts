/**
 * The note on a connection, in words. The records write it in codes, such as
 * "tax_year=2024;total_cash_usd=9000;grant_count=1;filing_id=202543189349305969". The build puts
 * the words in its files, so that the codes that mean nothing to a reader take no space there.
 */
import { cleanRoleDetail } from '../displayNormalization.ts';

type Fields = Readonly<Record<string, string | undefined>>;

const PROVIDERS: Readonly<Record<string, string>> = {
  snf: 'Nursing home',
  hospital: 'Hospital',
  hha: 'Home health agency',
  hospice: 'Hospice',
  rhc: 'Rural health clinic',
  fqhc: 'Community health center',
};

const FUND_ROLES: Readonly<Record<string, string>> = {
  adviser: 'Adviser',
  sub_adviser: 'Sub-adviser',
  custodian: 'Custodian',
  administrator: 'Administrator',
  transfer_agent: 'Transfer agent',
};

/** How a federal post is filled, from the codes of the OPM list of appointees. */
const APPOINTMENTS: Readonly<Record<string, string>> = {
  PAS: 'a post that needs Senate confirmation',
  PA: 'a presidential appointment that needs no Senate vote',
  NA: 'a political appointment to a senior staff job',
  SC: 'a political appointment to a policy or support job',
};

/** Notes that only say how the record was made. */
const EMPTY_NOTES = new Set([
  'n',
  'see remarks',
  'parent_reciprocal',
  'parent_one_sided',
  'predecessor_status:inactive',
  'short_form_foreign_agent',
  'subcommittee',
]);

const quantityOf = (value: string | undefined, one: string, many = `${one}s`): string | null => {
  const count = Number(value);
  return value && Number.isFinite(count) ? `${count.toLocaleString('en-US')} ${count === 1 ? one : many}` : null;
};

const dollars = (value: string | undefined): string | null => {
  const amount = Number(value);
  if (!value || !Number.isFinite(amount)) return null;
  return amount.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
};

const percentOwned = (value: number): string | null =>
  value > 0 && value <= 100 ? `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })}% owned` : null;

const periodOf = (fields: Fields): string | null => {
  if (fields.tax_year) return `in tax year ${fields.tax_year}`;
  if (fields.fiscal_year) return `in fiscal year ${fields.fiscal_year}`;
  if (fields.source_cycle) return `in the ${fields.source_cycle} election cycle`;
  const year = fields.year ?? fields.filing_year;
  return year ? `in ${year}` : null;
};

/** The dollars in a note such as "$9,000 in the 2010 election cycle, 2 payments", or -1 for any other note. */
export function electionAmountOf(detail: string | null | undefined): number {
  if (!detail?.startsWith('$')) return -1;
  const [, amount] = /^\$([\d,]+) in the \d{4} election cycle/.exec(detail) ?? [];
  return amount ? Number(amount.replaceAll(',', '')) : -1;
}

const joined = (parts: readonly (string | null | undefined)[], separator = ', '): string | null =>
  parts.filter(Boolean).join(separator) || null;

/** The share that a range from an investment adviser's filing stands for, such as ">=75%". */
function rangeOwned(range: string): string | null {
  if (/^>=\s*\d+%$/.test(range)) return `${range.replace(/^>=\s*/, '')} or more owned`;
  const [, from, to] = /^(\d+%)\s*-\s*(\d+%)$/.exec(range) ?? [];
  return from ? `${from} to ${to} owned` : null;
}

/** Older releases cut a long text, often inside a word. A space at the cut is lost, so the text can be one shorter. */
const withEllipsis = (text: string, cutAt: number): string => {
  if (text.length !== cutAt && text.length !== cutAt - 1) return text;
  return `${text.length < cutAt ? text : text.replace(/\s+\S*$/, '')}…`;
};

function wordsOfFields(fields: Fields): string | null {
  const period = periodOf(fields);
  if (fields.conviction_summary) return withEllipsis(fields.conviction_summary, 160);
  if (fields.jurisdiction === 'CA-FED') {
    return joined(['Registered with the Government of Canada', fields.former_poh && `formerly ${withEllipsis(fields.former_poh, 149)}`]);
  }
  if (fields.dual_role) return joined([fields.dual_role, fields.state, fields.year]);
  if (fields.dedup_spend_usd) {
    const filings = quantityOf(fields.selected_filings, 'lobbying filing');
    const amount = dollars(fields.dedup_spend_usd);
    return filings && amount ? `${filings} ${period ?? ''} reporting ${amount} in all`.replace(/\s+/g, ' ') : null;
  }
  const amount = dollars(fields.total_cash_usd ?? fields.total_usd ?? fields.allocated_candidate_usd);
  if (amount) {
    const items = Number(fields.grant_count) > 1 ? quantityOf(fields.grant_count, 'grant') : quantityOf(fields.tx_count, 'payment');
    return joined([joined([amount, period], ' '), items]);
  }
  if (fields.comment_count) return joined([quantityOf(fields.comment_count, 'comment'), period], ' ');
  if (fields.filings) return joined([joined([quantityOf(fields.filings, 'filing'), period], ' '), fields.state]);
  if (fields.shared_opinion_clusters) return quantityOf(fields.shared_opinion_clusters, 'shared opinion');
  if (fields.degree_levels || fields.degree_details) {
    return joined([fields.degree_details ?? fields.degree_levels?.toUpperCase(), fields.degree_year]);
  }
  if (fields.provider_type) return PROVIDERS[fields.provider_type] ?? null;
  if (fields.plan_type) return joined([fields.plan_type, fields.contract && `contract ${fields.contract}`]);
  if (fields.program || fields.list_type || fields.sanctions_program) {
    return joined([
      fields.list_type && `List: ${fields.list_type}`,
      (fields.program || fields.sanctions_program) && `Program: ${fields.program || fields.sanctions_program}`,
      fields.aka && `AKA: ${fields.aka}`,
      fields.as_of && `As of ${fields.as_of}`,
    ]);
  }
  if (fields.range) return rangeOwned(fields.range);
  if (fields.role) return FUND_ROLES[fields.role] ?? null;
  return null;
}

const FIELD_START = /;(?=\s*(?:[a-z][a-z0-9_]*=|former_poh:))/;

function fieldsOf(text: string): { note: string; fields: Fields } {
  const notes: string[] = [];
  const fields: Record<string, string> = {};
  // A value can hold semicolons of its own, as the counts of a conviction do. Only a new field ends it.
  for (const part of text.split(FIELD_START)) {
    const [, key, value] = /^\s*([a-z][a-z0-9_]*(?==)|former_poh)[=:](.*)$/.exec(part) ?? [];
    if (key) fields[key] = value.replace(/[;\s]+$/, '').trim();
    else if (part.trim()) notes.push(part.replace(/(?:\s*;)+\s*$/, '').trim());
  }
  return { note: notes.join('; '), fields };
}

/** Null when the note has nothing for a reader. */
export function connectionDetail(raw: unknown): string | null {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (!text || EMPTY_NOTES.has(text.toLowerCase())) return null;
  if (text === 'in_house') return 'Own staff';
  if (text.startsWith('{')) {
    const [, share] = /"fraction_owned":\s*([\d.]+)/.exec(text) ?? [];
    return share ? percentOwned(Number(share) * 100) : null;
  }
  if (/(?:^|[;|])\s*[a-z][a-z0-9_]*=/.test(text)) {
    // A filing repeats its fields for each share or fund: "range=5%-10%;…|range=>=75%;…"
    const repeats = text.split(/\|(?=[a-z][a-z0-9_]*=)/).map(fieldsOf);
    const [{ note, fields }] = repeats;
    if (note) {
      const share = fields.pct ? percentOwned(Number(fields.pct)) : null;
      if (/OWNERSHIP INTEREST$/.test(note)) return share ?? '5% or more owned';
      return joined([cleanRoleDetail(note), fields.pct && Number(fields.pct) < 100 ? `${Number(fields.pct)}%` : null]);
    }
    const words = new Set(repeats.map((repeat) => wordsOfFields(repeat.fields)));
    // Shares that changed over time say nothing certain about today.
    return words.size === 1 ? [...words][0] : null;
  }
  const [, post, appointment] = /^([^;[]+) \[(PAS|PA|NA|SC)\]$/.exec(text) ?? [];
  if (post) return joined([cleanRoleDetail(post), APPOINTMENTS[appointment]]);
  const plain = text
    .replace(/^title (?:\(inferred\) )?/i, '')
    .replace(/(?:^|;)\s*rank \d+$/i, '')
    .replace(/^(?:officer_or_director|officer|director|trustee|key_employee):\s*/i, '')
    .replace(/^(?:NonProcurement|Reciprocal|Procurement):/, '')
    .replace(/\s*\|\s*/g, '; ')
    .replace(/(?:\s*;)+\s*/g, '; ')
    .replace(/^; |; $/g, '');
  return cleanRoleDetail(plain) || null;
}
