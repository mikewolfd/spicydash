import type { RuleCurve, RuleCohort, RuleTiming, TimeQuantiles } from '../../../types/visualizations.ts';
import { asOptionalNumber, asString, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { reginfoReviewUrl } from '../../../utils/officialUrlComposer.ts';
import type { OiraReviewRow } from './coreTypes.ts';

const HORIZON = 1095;

export interface RuleHistory {
  agency_code?: string | null;
  proposal_form?: string | null;
  proposal_date?: Date | string | null;
  final_date?: Date | string | null;
  withdrawal_date?: Date | string | null;
  censor_date?: Date | string | null;
  outcome?: string | null;
}

export interface Observation {
  days: number;
  event: boolean;
}

export function elapsedDays(start: string, end: string): number | null {
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000;
  return Number.isInteger(days) && days >= 0 ? days : null;
}

/** Events at day t use the entire risk set, including observations censored on t. */
export function kaplanMeier(observations: Observation[], plotDays = Infinity): RuleCurve {
  const times = new Map<number, { events: number; removed: number }>();
  for (const { days, event } of observations) {
    if (!Number.isFinite(days) || days < 0) throw new Error('Invalid time at risk');
    const time = times.get(days) ?? { events: 0, removed: 0 };
    time.removed++;
    if (event) time.events++;
    times.set(days, time);
  }
  const quantiles: TimeQuantiles = { q1: null, median: null, q3: null, p90: null };
  const steps: RuleCurve['steps'] = [];
  let atRisk = observations.length;
  let survival = 1;
  let events = 0;
  let observedDays = 0;
  for (const [day, time] of [...times].sort(([a], [b]) => a - b)) {
    observedDays = day;
    if (time.events) {
      events += time.events;
      survival *= (atRisk - time.events) / atRisk;
      const share = 1 - survival;
      if (day <= plotDays) steps.push([day, share]);
      // Tolerate floating-point error at an exact threshold.
      if (share >= 0.25 - 1e-12) quantiles.q1 ??= day;
      if (share >= 0.50 - 1e-12) quantiles.median ??= day;
      if (share >= 0.75 - 1e-12) quantiles.q3 ??= day;
      if (share >= 0.90 - 1e-12) quantiles.p90 ??= day;
    }
    atRisk -= time.removed;
  }
  return { ...quantiles, count: observations.length, events, observedDays, steps };
}

/** The log usually files agency withdrawals as concluded, with a separate outcome. */
export function reviewStatus(row: OiraReviewRow) {
  const status = asString(row.review_status).toLowerCase();
  if (status === 'withdrawn' || /^withdrawn\b/i.test(asString(row.review_outcome))) return 'withdrawn';
  if (status === 'under review') return 'pending';
  return status === 'concluded' ? 'concluded' : null;
}

export function reviewObservation(row: OiraReviewRow, asOf: string) {
  const start = formatIsoDate(row.received_date);
  const elapsed = elapsedDays(start, asOf);
  const status = reviewStatus(row);
  if (elapsed == null || !status) return null;
  if (status === 'pending') return { status, event: false, days: elapsed };
  const days = asOptionalNumber(row.review_days) ?? elapsedDays(start, formatIsoDate(row.concluded_date));
  if (days == null || days < 0 || days > elapsed) return null;
  return { status, event: true, days };
}

export function ruleCohort(
  rows: RuleHistory[],
  stage: 'proposed' | 'advance_proposed',
  asOf: string,
  agencyName: (code: string) => string
): RuleCohort {
  const federal: Observation[] = [];
  const offices = new Map<string, Observation[]>();
  let withdrawn = 0;
  let excluded = 0;
  for (const row of rows) {
    if (row.proposal_form !== stage || !row.outcome) continue;
    const start = formatIsoDate(row.proposal_date);
    const censor = formatIsoDate(row.censor_date);
    const cutoff = censor && censor < asOf ? censor : asOf;
    if (!start || !cutoff) { excluded++; continue; }
    // Compare anniversaries rather than approximating three years as 1,095 days.
    const anniversary = String(Number(start.slice(0, 4)) + 3) + start.slice(4);
    if (anniversary > cutoff) continue;
    const final = row.outcome === 'final';
    const withdrawal = row.outcome === 'withdrawn';
    const end = final ? formatIsoDate(row.final_date) : withdrawal ? formatIsoDate(row.withdrawal_date) : cutoff;
    if ((!final && !withdrawal && row.outcome !== 'censored') || !end) { excluded++; continue; }
    if (withdrawal && elapsedDays(start, end) == null) { excluded++; continue; }
    // Everyone has at least 1,095 days of follow-up. Keeping withdrawals as non-final
    // through cutoff makes 1 − survival equal the Aalen–Johansen incidence over this window.
    const days = elapsedDays(start, final && end < cutoff ? end : cutoff);
    if (days == null) { excluded++; continue; }
    if (withdrawal && end <= cutoff) withdrawn++;
    const observation = { days, event: final && end <= cutoff && days <= HORIZON };
    federal.push(observation);
    const code = row.agency_code?.trim();
    if (!code) continue;
    const group = offices.get(code) ?? [];
    group.push(observation);
    offices.set(code, group);
  }
  const agencies = Array.from(offices, ([code, observations]) => ({
    code, name: agencyName(code), ...kaplanMeier(observations, HORIZON),
  })).sort((a, b) => a.name.localeCompare(b.name));
  return { federal: kaplanMeier(federal, HORIZON), agencies, withdrawn, excluded };
}

export function overdueReviews(reviews: OiraReviewRow[], asOf: string): RuleTiming['reviews'] {
  const counts = { pending: 0, withdrawn: 0, concluded: 0 };
  const waiting = reviews.flatMap((review) => {
    const status = reviewStatus(review);
    if (status) counts[status]++;
    if (status !== 'pending') return [];
    const receivedDate = formatIsoDate(review.received_date);
    const days = elapsedDays(receivedDate, asOf);
    return days == null ? [] : [{ review, receivedDate, days }];
  }).sort((a, b) => b.days - a.days);
  const overdue = waiting.filter(({ days }) => days > 90);
  return {
    ...counts, asOf, dated: waiting.length,
    over90: overdue.length,
    over120: overdue.filter(({ days }) => days > 120).length,
    overYear: overdue.filter(({ receivedDate }) =>
      String(Number(receivedDate.slice(0, 4)) + 1) + receivedDate.slice(4) < asOf
    ).length,
    overdue: overdue.map(({ review, days, receivedDate }) => {
      const rin = asString(review.rin).toUpperCase().replace(/^RIN\s+/, '');
      const significant = asString(review.economically_significant).toLowerCase();
      return {
        days, title: asString(review.title) || rin || 'Title not reported',
        rin: rin || null, reginfoUrl: reginfoReviewUrl(rin),
        agencyCode: asString(review.agency_code) || null,
        agencyName: asString(review.agency_name) || null,
        stage: asString(review.stage) || null, receivedDate,
        economicallySignificant: significant === 'yes' || significant === 'true' ? true
          : significant === 'no' || significant === 'false' ? false : null,
      };
    }),
  };
}
