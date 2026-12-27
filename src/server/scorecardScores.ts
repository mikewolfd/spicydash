/** Tells a score that a group gave from a mark that it gave none. The pages of members and the dashboard share it. */
import { asOptionalNumber, asString as s } from '../utils/civicPrimitives.ts';

type RawRow = Record<string, unknown>;

/** "N/A", "NA", "n.a.", "--", "?" and "###". Groups also write real scores as text, such as "Champions". */
const NO_SCORE_TEXT = /^(?:n\.?\/?a\.?|-+|\?+|#+)$/i;

export const metricKey = (scorecardId: unknown, metricId: unknown): string => `${s(scorecardId)}::${s(metricId)}`;

/**
 * Finds the ratings that only say "no score". Many publishers' tools store that as -1. Scales that
 * really go below zero have other negative scores too, so it needs all ratings of a measure and
 * not only those of one member.
 */
export function createNoScoreTest(allRatings: Iterable<RawRow>): (rating: RawRow) => boolean {
  const onlyNegativeIsMinusOne = new Map<string, boolean>();
  for (const rating of allRatings) {
    const value = asOptionalNumber(rating.value_number);
    if (value === null || value >= 0) continue;
    const key = metricKey(rating.scorecard_id, rating.metric_id);
    onlyNegativeIsMinusOne.set(key, value === -1 && onlyNegativeIsMinusOne.get(key) !== false);
  }
  return (rating) =>
    NO_SCORE_TEXT.test(s(rating.value_text)) ||
    (asOptionalNumber(rating.value_number) === -1 && onlyNegativeIsMinusOne.get(metricKey(rating.scorecard_id, rating.metric_id)) === true);
}
