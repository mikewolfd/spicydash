import { useState } from 'react';
import type { RuleCurve, RuleTiming } from '../../types/visualizations';
import { formatUtcShortDate } from '../../utils/civicPrimitives';
import { Card } from '../ui/Card';
import { SelectField } from '../ui/ControlRow';
import { FilterChip } from '../ui/FilterChip';
import { SectionHeader } from '../ui/SectionHeader';

const HORIZON = 1095;

function estimate(curve: RuleCurve, day: number): string {
  if (!curve.count || (day > curve.observedDays && curve.events < curve.count)) return 'Not observed';
  let share = 0;
  for (const [time, finalized] of curve.steps) {
    if (time > day) break;
    share = finalized;
  }
  return `${(100 * share).toFixed(1)}%`;
}

function stepPath(curve: RuleCurve): string {
  if (!curve.count) return '';
  const end = curve.events === curve.count ? HORIZON : Math.min(curve.observedDays, HORIZON);
  return 'M0 100' + curve.steps.map(([day, share]) => `H${day}V${100 * (1 - share)}`).join('') + `H${end}`;
}

const daysLabel = (days: number | null) => days == null ? 'not reached' : `${days.toLocaleString('en-US')} ${days === 1 ? 'day' : 'days'}`;

function FinalizationCurve({ timing }: { timing: RuleTiming }) {
  const [advance, setAdvance] = useState(false);
  const [code, setCode] = useState('');
  const [day, setDay] = useState(365);
  const { federal, agencies, withdrawn, excluded } = advance ? timing.advance_proposed : timing.proposed;
  const selected = agencies.find((a) => a.code === code);
  const curve = selected ?? federal;
  return (
    <Card className="min-w-0 space-y-4">
      <SectionHeader title="Share of rules finalized"
        subtitle="How often did a notice lead to a final rule? These estimates follow notices issued at least three years before the end of tracking." />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Notice type">
        <FilterChip label="Proposed rules (NPRM)" selected={!advance} onClick={() => { setAdvance(false); setCode(''); }} />
        <FilterChip label="Advance notices (ANPRM)" selected={advance} onClick={() => { setAdvance(true); setCode(''); }} />
      </div>
      {!federal.count ? <p>No eligible notices for this stage.</p> : (
        <>
          <SelectField aria-label="Compare an agency with the federal estimate" value={code}
            className="w-full max-w-full" onChange={(event) => setCode(event.target.value)}>
            <option value="">All agencies</option>
            {agencies.map((office) => <option key={office.code} value={office.code}>{office.name} ({office.count})</option>)}
          </SelectField>
          <div className="space-y-1 text-sm tabular-nums" aria-live="polite">
            <p className="font-semibold text-ink">Day {day.toLocaleString('en-US')} · {estimate(curve, day)} finalized
              {selected && ` vs. ${estimate(federal, day)} nationally`}</p>
            <p>{selected?.name ?? 'Federal'} median {daysLabel(curve.median)}
              {selected && ` · Federal median ${daysLabel(federal.median)}`}</p>
            <p>{curve.q3 == null
              ? `25th percentile ${daysLabel(curve.q1)} · 75th percentile not reached`
              : `Middle 50% from ${daysLabel(curve.q1)} to ${daysLabel(curve.q3)}`} · 90th percentile {daysLabel(curve.p90)}</p>
          </div>
          <div className="relative ml-10 mr-2">
            <div className="absolute -left-10 top-0 bottom-0 flex flex-col justify-between text-xs text-ink-secondary" aria-hidden="true">
              <span>100%</span><span>50%</span><span>0%</span>
            </div>
            <svg viewBox="0 0 1095 100" preserveAspectRatio="none" aria-hidden="true"
              className="block h-44 w-full touch-pan-y cursor-crosshair border-b border-l border-line-strong"
              onPointerDown={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                if (!box.width) return;
                setDay(Math.max(0, Math.min(HORIZON, Math.round(HORIZON * (event.clientX - box.left) / box.width))));
              }}>
              <path d="M0 50H1095" stroke="var(--color-line-strong)" vectorEffect="non-scaling-stroke" />
              {selected && <path d={stepPath(federal)} stroke="var(--color-ink-secondary)" strokeDasharray="5 4"
                strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" />}
              <path d={stepPath(curve)} fill="none" stroke="var(--color-chart-1)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
              <path d={`M${day} 0V100`} stroke="var(--color-ink)" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
          <div className="ml-10 flex justify-between text-xs text-ink-secondary" aria-hidden="true">
            <span>Start</span><span>365</span><span>730</span><span>1,095 days</span>
          </div>
          <input className="block min-h-11 w-full cursor-pointer accent-current" type="range" min="0" max={HORIZON}
            aria-label="Days since notice" aria-valuetext={`${day} days, ${estimate(curve, day)} finalized`}
            value={day} onChange={(event) => setDay(Number(event.target.value))} />
          <p className="text-sm text-ink-secondary">
            {selected && 'The dashed line shows all agencies. '}
            The estimate follows {curve.count.toLocaleString('en-US')} notices. {curve.events.toLocaleString('en-US')} reached a final rule during tracking.
          </p>
          <details className="text-sm text-ink-secondary">
            <summary className="min-h-11 cursor-pointer py-3 font-semibold">How to read this estimate</summary>
            The Federal Register records include unfinished rules until the last day observed. The Kaplan–Meier
            estimate also stops following withdrawals on the withdrawal date ({withdrawn.toLocaleString('en-US')} across all agencies).
            This assumes those rules would have followed the same pattern as those still tracked, so it can overstate the actual share finalized.
            A percentile is unavailable when the estimate never reaches that share.
            {excluded > 0 && ` We excluded ${excluded} notices with incomplete or inconsistent dates or outcomes.`}
          </details>
        </>
      )}
    </Card>
  );
}

export function RuleTimingBlock({ timing }: { timing: RuleTiming }) {
  const { asOf, dated, over90, over120, overYear, overdue } = timing.reviews;
  return (
    <>
      <FinalizationCurve timing={timing} />
      <Card className="min-w-0 space-y-3">
        <SectionHeader title="Pending White House reviews past 90 days"
          subtitle={`Of ${dated} dated reviews still pending at the Office of Information and Regulatory Affairs (OIRA), ${over90} passed the usual 90-day review period under Executive Order 12866. Extensions are possible.`} />
        <p className="text-sm font-semibold tabular-nums">{over90} over 90 days · {over120} over 120 days · {overYear} over one year</p>
        <div className="flex flex-wrap gap-1.5" aria-hidden="true">
          {overdue.map(({ days }, i) => <span key={i} className={`size-3 rounded-lg border-2 border-current ${days > 120 ? 'bg-current' : ''}`} />)}
        </div>
        {overdue.length > 0 && (
          <>
            <p className="text-xs text-ink-secondary">One dot per review past 90 days. Solid dots have passed 120 days.</p>
            <ol aria-label="Longest pending reviews" tabIndex={0} className="flex snap-x gap-3 overflow-x-auto pb-3">
              {overdue.map(({ days, title }, i) => (
                <li key={i} className="w-60 max-w-full shrink-0 snap-start rounded-md bg-subtle p-3 text-sm break-words">
                  <strong className="block mb-1 tabular-nums">{days} days</strong>{title}
                </li>
              ))}
            </ol>
          </>
        )}
        <p className="text-xs text-ink-muted">OIRA review log through {formatUtcShortDate(asOf)}, the last recorded activity.</p>
      </Card>
    </>
  );
}
