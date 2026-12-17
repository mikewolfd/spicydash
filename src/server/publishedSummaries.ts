import type { FileMetaData } from 'hyparquet';

// The archive contains millions of case names. Only read the footer for coverage.
export function docketCoverage(meta: FileMetaData) {
  const dates = new Set<string>();
  let missing = 0, total = 0, laterDate = false;
  for (const group of meta.row_groups) {
    const stats = (field: string) => group.columns.find(c =>
      c.meta_data?.path_in_schema.join('.') === field)?.meta_data?.statistics;
    const dump = stats('dump_date');
    const filed = stats('date_filed');
    const date = String(dump?.min_value ?? '');
    if (!dump || !/^\d{4}-\d\d-\d\d$/.test(date) || date !== dump.max_value ||
        Number(dump.null_count) !== 0 || filed?.null_count == null ||
        dump.is_min_value_exact === false || dump.is_max_value_exact === false) {
      throw new Error('Incomplete bankruptcy archive statistics');
    }
    total += Number(group.num_rows);
    missing += Number(filed.null_count);
    dates.add(date);
    if (filed.max_value instanceof Date && filed.max_value.toISOString().slice(0, 10) > date) laterDate = true;
  }
  if (dates.size !== 1 || total !== Number(meta.num_rows)) throw new Error('Inconsistent bankruptcy snapshot');
  return { date: [...dates][0], missing, laterDate };
}

const clinicianTypes = new Set(['Covered Recipient Physician', 'Covered Recipient Non-Physician Practitioner']);

type PaymentRow = Record<string, unknown>;

export function openPaymentsTotals(rows: PaymentRow[]) {
  const national = rows.filter(r => r.aggregation_level === 'national' && clinicianTypes.has(String(r.recipient_type)));
  const year = Math.max(...national.map(r => Number(r.program_year)));
  const groups = new Map<string, PaymentRow[]>();
  for (const r of rows) {
    if (Number(r.program_year) !== year || !clinicianTypes.has(String(r.recipient_type))) continue;
    let key: string;
    if (r.aggregation_level === 'national' && ['General', 'Research'].includes(String(r.payment_category))) {
      key = String(r.payment_category);
    } else if (r.aggregation_level === 'states' && r.country_code === 'US' && r.state && r.payment_category === 'General') {
      key = String(r.state);
    } else continue;
    const group = groups.get(key) ?? [];
    group.push(r);
    groups.set(key, group);
  }
  // Every total needs exactly one valid summary per clinician type. Never impute missing payments.
  function total(category: string) {
    const items = groups.get(category) ?? [];
    if (items.length !== clinicianTypes.size || new Set(items.map(r => r.recipient_type)).size !== items.length) {
      throw new Error(`Missing or duplicate CMS summary for ${category}`);
    }
    let cents = 0, payments = 0;
    for (const r of items) {
      const value = Math.round(Number(r.category_amount_usd) * 100);
      const count = Number(r.category_payment_count);
      if (!String(r.category_amount_usd ?? '').trim() || !String(r.category_payment_count ?? '').trim() ||
          !Number.isSafeInteger(value) || !Number.isSafeInteger(count) || count < 0) {
        throw new Error(`Invalid CMS summary for ${category}`);
      }
      cents += value;
      payments += count;
    }
    return { category, amount: cents / 100, payments };
  }
  const states = Array.from(groups.keys()).filter(key => key !== 'General' && key !== 'Research')
    .map(state => ({ state, ...total(state) })).sort((a, b) => b.amount - a.amount || a.state.localeCompare(b.state));
  if (!states.length || !Number.isInteger(year)) throw new Error('No CMS geographic summaries');
  return { year, general: total('General'), research: total('Research'), states };
}
