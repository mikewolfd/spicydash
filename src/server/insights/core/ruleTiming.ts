import type { RuleCurve, RuleCohort, TimeQuantiles } from '../../../types/visualizations.ts';
import { asOptionalNumber, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import type { OiraReviewRow } from './coreTypes.ts';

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

export function reviewObservation(row: OiraReviewRow, asOf: string): Observation | null {
  const start = formatIsoDate(row.received_date);
  const elapsed = elapsedDays(start, asOf);
  if (elapsed == null) return null;
  const status = row.review_status?.toLowerCase();
  if (status === 'under review') return { event: false, days: elapsed };
  const days = asOptionalNumber(row.review_days);
  if (status !== 'concluded' || days == null || days < 0 || days > elapsed) return null;
  return { event: true, days };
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
    const days = elapsedDays(start, end > cutoff ? cutoff : end);
    if (days == null) { excluded++; continue; }
    if (withdrawal && end <= cutoff) withdrawn++;
    const observation = { days, event: final && end <= cutoff };
    federal.push(observation);
    const code = row.agency_code?.trim();
    if (!code) continue;
    const group = offices.get(code) ?? [];
    group.push(observation);
    offices.set(code, group);
  }
  const agencies = Array.from(offices, ([code, observations]) => ({
    code, name: agencyName(code), ...kaplanMeier(observations, 1095),
  })).sort((a, b) => a.name.localeCompare(b.name));
  return { federal: kaplanMeier(federal, 1095), agencies, withdrawn, excluded };
}

export function overdueReviews(reviews: OiraReviewRow[], asOf: string) {
  const waiting = reviews.flatMap((review) => {
    const observation = reviewObservation(review, asOf);
    return observation && !observation.event ? [{ review, days: observation.days }] : [];
  }).sort((a, b) => b.days - a.days);
  const overdue = waiting.filter(({ days }) => days > 90);
  return {
    asOf, dated: waiting.length,
    over90: overdue.length,
    over120: overdue.filter(({ days }) => days > 120).length,
    overYear: overdue.filter(({ review }) => {
      const start = formatIsoDate(review.received_date);
      return String(Number(start.slice(0, 4)) + 1) + start.slice(4) < asOf;
    }).length,
    overdue: overdue.map(({ review, days }) => ({ days, title: review.title || review.rin || 'Title not reported' })),
  };
}
