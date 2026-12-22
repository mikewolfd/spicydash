import { asString as s } from '../utils/civicPrimitives.ts';
import { NOT_REPORTED } from './reportedText.ts';

export const AGENCY_REVIEW_CASE_TYPE = 'Review of a federal agency decision';

/**
 * Turns the court's case-type text into one label. Federal courts write the same type many
 * ways: code 899 is review of an agency decision, and some districts put another digit in
 * front of the three-digit code ("2899"). Other types keep the court's own words.
 */
export function describeCaseType(rawSuit: unknown): string {
  const suit = s(rawSuit);
  if (!suit) return NOT_REPORTED;
  const coded = suit.match(/^\d?(\d{3})\b\s*(.*)$/);
  const text = coded ? coded[2] : suit;
  if (coded?.[1] === '899' || /admin\w*\.?\s+(?:proc|review)\w*\.?/i.test(text)) return AGENCY_REVIEW_CASE_TYPE;
  return text || suit;
}
