import { asString as s } from '../utils/civicPrimitives.ts';
import { titleCaseOrg } from './insights/core/coreTypes.ts';

/**
 * How USAspending's recipient list is counted and named. The dashboard summary and its
 * records table both use these, so one recipient has one name and one place in the order.
 *
 * A parent's total (level P) already includes its subsidiaries (level C), so C is left out:
 * listing or adding both would count money twice. R holds awards with no parent on record.
 */
export const COUNTED_RECIPIENT_LEVELS: Readonly<Record<string, string | undefined>> = {
  P: 'Parent, subsidiaries included',
  R: 'No parent on record',
};

/** "HEALTH CARE SERVICES, CALIFORNIA DEPARTMENT OF" as "California Department of Health Care Services". */
export function awardRecipientName(raw: unknown): string {
  const name = s(raw);
  if (!name) return 'Name not reported';
  const inverted = name.match(/^([^,]+),\s*(.+\s(?:OF|FOR))$/i);
  return titleCaseOrg(inverted ? `${inverted[2]} ${inverted[1]}` : name);
}
