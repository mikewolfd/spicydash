import { useId, useRef, useState } from 'react';
import type { RuleCurve, RuleTiming } from '../../types/visualizations';
import { formatUtcShortDate } from '../../utils/civicPrimitives';
import { REGINFO_PENDING_REVIEWS } from '../../utils/officialUrlComposer';
import { CivicLink } from '../CivicLink';
import { Card } from '../ui/Card';
import { SelectField } from '../ui/ControlRow';
import { ExternalLink } from '../ui/ExternalLink';
import { FilterChip } from '../ui/FilterChip';
import { SectionHeader } from '../ui/SectionHeader';

const HORIZON = 1095;
const STEP = 15;
const MILESTONES = [30, 90, 180, 365, 730, HORIZON];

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
  const [day, setDay] = useState(360);
  const { federal, agencies, withdrawn, excluded } = advance ? timing.advance_proposed : timing.proposed;
  const selected = agencies.find((a) => a.code === code);
  const curve = selected ?? federal;
  return (
    <Card className="min-w-0 space-y-4">
      <SectionHeader title="Share of rules finalized" />
      <p className="text-sm text-ink-secondary">
        We follow notices issued at least three years before tracking ended and count withdrawn rules as unfinished.
      </p>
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
                const position = HORIZON * (event.clientX - box.left) / box.width;
                setDay(Math.max(0, Math.min(HORIZON, Math.round(position / STEP) * STEP)));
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
          <input className="block min-h-11 w-full cursor-pointer accent-current" type="range" min="0" max={HORIZON} step={STEP}
            aria-label="Days since notice" aria-valuetext={`${day} days, ${estimate(curve, day)} finalized`}
            value={day} onChange={(event) => setDay(Number(event.target.value))} />
          <p className="text-sm text-ink-secondary">
            {selected && 'The dashed line shows all agencies. '}
            Of {curve.count.toLocaleString('en-US')} notices, {curve.events.toLocaleString('en-US')} reached a final rule within 1,095 days.
          </p>
          <details className="text-sm">
            <summary className="min-h-11 cursor-pointer py-3 font-semibold text-link">Show the numbers</summary>
            <table className="w-full text-right tabular-nums">
              <caption className="text-left text-ink-secondary">Share finalized by days since notice</caption>
              <thead><tr>
                <th scope="col" className="py-2 text-left">Day</th>
                {selected && <th scope="col">{selected.name}</th>}
                <th scope="col">All agencies</th>
              </tr></thead>
              <tbody>{MILESTONES.map((day) => (
                <tr key={day} className="border-t border-line">
                  <th scope="row" className="py-2 text-left font-normal">{day.toLocaleString('en-US')}</th>
                  {selected && <td>{estimate(selected, day)}</td>}
                  <td>{estimate(federal, day)}</td>
                </tr>
              ))}</tbody>
            </table>
          </details>
          <details className="text-sm text-ink-secondary">
            <summary className="min-h-11 cursor-pointer py-3 font-semibold">How to read this estimate</summary>
            Each percentage uses the original group of notices, including the {withdrawn.toLocaleString('en-US')} withdrawals
            recorded across all agencies. A percentile is unavailable if the share finalized never reached it by day 1,095.
            {excluded > 0 && ` We excluded ${excluded} notices with incomplete or inconsistent dates or outcomes.`}
          </details>
        </>
      )}
    </Card>
  );
}

function ReviewCards({ overdue }: Pick<RuleTiming['reviews'], 'overdue'>) {
  const id = useId();
  const cards = useRef<HTMLOListElement>(null);
  const [selected, setSelected] = useState(0);
  function reveal(index: number, activate: boolean) {
    setSelected(index);
    const card = cards.current?.children[index];
    card?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (activate) card?.querySelector('a')?.focus();
  }
  if (!overdue.length) return null;
  return (
    <>
      <p className="text-sm text-ink-secondary">Choose a dot to read the review. Solid dots mark waits over 120 days.</p>
      <div className="flex flex-wrap" role="group" aria-label="Reviews past 90 days">
        {overdue.map(({ title, days, receivedDate }, i) => (
          <button key={i} type="button" aria-controls={`${id}-${i}`} aria-pressed={selected === i}
            aria-label={`${title}, ${days} days, received ${formatUtcShortDate(receivedDate)}`}
            onFocus={() => reveal(i, false)} onClick={() => reveal(i, true)}
            className="grid size-11 cursor-pointer place-items-center rounded-md text-ink hover:bg-subtle aria-pressed:bg-tint aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-ink sm:size-7">
            <span aria-hidden="true" className={`size-3 rounded-md border-2 border-current ${days > 120 ? 'bg-current' : ''}`} />
          </button>
        ))}
      </div>
      <ol ref={cards} aria-label="Longest pending reviews" className="relative flex snap-x gap-3 overflow-x-auto p-1">
        {overdue.map(({ days, title, rin, reginfoUrl, agencyCode, agencyName, stage, receivedDate, economicallySignificant }, i) => (
          <li key={i} id={`${id}-${i}`} aria-current={selected === i} onFocus={() => setSelected(i)}
            className="w-64 max-w-full shrink-0 snap-start space-y-1 rounded-md bg-subtle p-3 text-sm break-words aria-[current=true]:ring-2 aria-[current=true]:ring-ink">
            <strong className="block tabular-nums">{days} days</strong>
            {rin && reginfoUrl ? (
              <CivicLink text={title} explicitArchetype="federal-rule" explicitKey={rin}
                className="min-h-11 font-semibold sm:min-h-11">{title}</CivicLink>
            ) : <span className="block font-semibold">{title}</span>}
            <p>{agencyName || agencyCode || 'Office not reported'}{stage && ` · ${stage}`}</p>
            <p>Received {formatUtcShortDate(receivedDate)}{rin && ` · ${rin}`}</p>
            {economicallySignificant != null && <p>{economicallySignificant ? 'Marked economically significant' : 'Not marked economically significant'}</p>}
            {reginfoUrl && <ExternalLink href={reginfoUrl} className="min-h-11 sm:min-h-11"
              ariaLabel={`Reginfo.gov record for ${title}`}>Reginfo.gov record</ExternalLink>}
          </li>
        ))}
      </ol>
      <p className="text-sm text-ink-secondary">
        If a record does not open, look for its regulation identifier number (RIN) in the{' '}
        <ExternalLink href={REGINFO_PENDING_REVIEWS}>Reginfo.gov pending reviews list</ExternalLink>.
      </p>
    </>
  );
}

export function RuleTimingBlock({ timing }: { timing: RuleTiming }) {
  const { asOf, dated, over90, over120, overYear, overdue, concluded, withdrawn, pending } = timing.reviews;
  return (
    <>
      <FinalizationCurve timing={timing} />
      <Card className="min-w-0 space-y-3">
        <SectionHeader title="Pending White House reviews past 90 days"
          subtitle={`Of ${dated} pending reviews with a receipt date at the Office of Information and Regulatory Affairs (OIRA), ${over90} have passed 90 days.`} />
        <p className="text-sm">Under Executive Order 12866, the usual review lasts up to 90 days.
          The White House budget director can add 30 days for a total of 120 days. An agency head can also request more time.</p>
        <p className="text-sm font-semibold tabular-nums">{over90} over 90 days · {over120} over 120 days · {overYear} over one year</p>
        <ReviewCards overdue={overdue} />
        <p className="text-xs text-ink-secondary">Full OIRA log through {formatUtcShortDate(asOf)} · {concluded.toLocaleString('en-US')} concluded · {withdrawn.toLocaleString('en-US')} withdrawn · {pending.toLocaleString('en-US')} pending</p>
      </Card>
    </>
  );
}
