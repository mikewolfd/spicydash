/**
 * Builds an ordered legislative version-lineage stage bar (`LifecycleStage[]`)
 * for bill dossiers from exact recorded dates in `congress_bills`, `bill_actions`,
 * `roll_call_votes`, and `bill_versions`. Never invents missing dates.
 */
import type { LifecycleStage } from '../../../types/visualizations.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { formatCleanDateToken } from '../../../utils/civicLabelFormatters.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';

function billIsoDay(raw: unknown): string {
  const clean = formatCleanDateToken(s(raw));
  return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : '';
}

function earliestActionDay(actions: readonly RawDossierRow[], pattern: RegExp): string {
  const days = actions
    .filter((row) => pattern.test(`${s(row.action_type)} ${s(row.action_text)}`))
    .map((row) => billIsoDay(row.action_date))
    .filter(Boolean)
    .sort();
  return days[0] ?? '';
}

function earliestVersionDay(versions: readonly RawDossierRow[], codes: readonly string[]): string {
  const codeSet = new Set(codes.map((c) => c.toLowerCase()));
  const days = versions
    .filter((row) => codeSet.has(s(row.version_code).toLowerCase()))
    .map((row) => billIsoDay(row.version_date))
    .filter(Boolean)
    .sort();
  return days[0] ?? '';
}

/**
 * Produces the 5-step legislative progression:
 * Introduced -> Committee Reported -> Chamber Passed -> Conference -> Enacted.
 */
export function buildBillLineageStages(params: {
  matchedBill?: RawDossierRow;
  actions: readonly RawDossierRow[];
  versions?: readonly RawDossierRow[];
}): LifecycleStage[] {
  const { matchedBill, actions, versions = [] } = params;
  const introduced =
    billIsoDay(matchedBill?.introduced_date) ||
    earliestActionDay(actions, /\bintroduced\b|\breferred to\b/i) ||
    earliestVersionDay(versions, ['ih', 'is']);
  const committeeReported =
    earliestActionDay(actions, /\breported\b.*\bcommittee\b|\bordered to be reported\b|\bplaced on.*calendar\b/i) ||
    earliestVersionDay(versions, ['rh', 'rs', 'rcp']);
  const chamberPassed =
    earliestActionDay(actions, /\bpassed (?:house|senate)\b|\bon passage\b|\bagreed to in (?:house|senate)\b/i) ||
    earliestVersionDay(versions, ['eh', 'es']);
  const conference =
    earliestActionDay(actions, /\bconference report\b|\bresolving differences\b|\bconferees\b/i) ||
    earliestVersionDay(versions, ['pp', 'enr']);
  const enacted =
    billIsoDay(matchedBill?.signed_date) ||
    earliestActionDay(actions, /\bbecame public law\b|\bsigned by president\b|\benacted\b/i) ||
    earliestVersionDay(versions, ['pl']);

  const steps: Array<{ label: string; date: string; detail: string; reached: boolean }> = [
    {
      label: 'Introduced',
      date: introduced,
      detail: introduced ? 'Filed in Congress and assigned a bill number.' : 'No introduction date recorded.',
      reached: Boolean(introduced),
    },
    {
      label: 'Committee reported',
      date: committeeReported,
      detail: committeeReported ? 'Reported out of committee for floor consideration.' : 'Not yet reported out of committee in recorded actions.',
      reached: Boolean(committeeReported),
    },
    {
      label: 'Chamber passed',
      date: chamberPassed,
      detail: chamberPassed ? 'Passed at least one chamber of Congress.' : 'No chamber passage recorded yet.',
      reached: Boolean(chamberPassed),
    },
    {
      label: 'Conference / enrolled',
      date: conference,
      detail: conference ? 'Reconciled between chambers or enrolled for the President.' : 'Not reconciled or enrolled in recorded actions.',
      reached: Boolean(conference),
    },
    {
      label: 'Enacted into law',
      date: enacted,
      detail: enacted ? 'Signed into law or enacted.' : 'Not enacted in recorded actions.',
      reached: Boolean(enacted),
    },
  ];

  // Mark the furthest reached stage as `current`, earlier reached stages as `complete`, and later as `upcoming`.
  let lastReachedIdx = -1;
  for (let i = 0; i < steps.length; i++) {
    if (steps[i].reached) lastReachedIdx = i;
  }
  if (lastReachedIdx === -1) return [];

  return steps.map((step, idx) => ({
    label: step.label,
    ...(step.date ? { date: step.date } : {}),
    detail: step.detail,
    status: idx < lastReachedIdx ? 'complete' : idx === lastReachedIdx ? 'current' : 'upcoming',
  }));
}
