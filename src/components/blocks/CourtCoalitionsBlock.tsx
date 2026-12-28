import { useState } from 'react';
import type { CourtCoalitions } from '../../types/visualizations';
import { Card } from '../ui/Card';
import { SelectField } from '../ui/ControlRow';
import { FilterChip } from '../ui/FilterChip';
import { SectionHeader } from '../ui/SectionHeader';

const choices = ['All', 'Constitutional', 'Statutory'] as const;

function share(era: CourtCoalitions['recent']) {
  return `${era.sixThree} of ${era.decisions.toLocaleString('en-US')} decisions (${(100 * era.sixThree / era.decisions).toFixed(1)}%)`;
}

export function CourtCoalitionsBlock({ data }: { data: CourtCoalitions }) {
  const [law, setLaw] = useState<typeof choices[number]>('All');
  const [issue, setIssue] = useState('');
  if (!data.recent.decisions) return null;
  const issues = [...new Set(data.cases.map((row) => row.issue))].sort();
  const cases = data.cases.filter((row) => (law === 'All' || row.law === law) && (!issue || issue === row.issue));
  const bloc = cases.filter((row) => row.coalition === 'bloc').length;
  const cross = cases.filter((row) => row.coalition === 'cross').length;
  const missing = cases.length - bloc - cross;
  return (
    <Card className="min-w-0 space-y-4">
      <SectionHeader title="Who voted together in 6–3 decisions?"
        subtitle={`From the 2020 term onward, the Roberts Court split 6–3 in ${share(data.recent)}.${data.earlier.decisions ? ` Before 2020 it did so in ${share(data.earlier)}.` : ''}`} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Legal basis">
        {choices.map((choice) => (
          <FilterChip key={choice} label={choice} selected={law === choice} onClick={() => setLaw(choice)} />
        ))}
      </div>
      <SelectField aria-label="Issue area" className="w-full max-w-full sm:w-auto"
        value={issue} onChange={(event) => setIssue(event.target.value)}>
        <option value="">All issue areas</option>
        {issues.map((name) => <option key={name}>{name}</option>)}
      </SelectField>
      <div className="space-y-2 text-sm" aria-live="polite">
        {cases.length === 0 ? <p>No 6–3 decisions in this selection.</p> : (
          <>
            <p className="font-semibold">
              Of {missing > 0 ? `${bloc + cross} classified 6–3 decisions` : `${cases.length} decisions`} since the 2020 term, {cross} had a majority with appointees of both parties.
            </p>
            <div aria-hidden="true" className="grid max-w-80 grid-cols-10 gap-1.5 py-1">
              {Array.from({ length: bloc + cross }, (_, i) => (
                <svg key={i} viewBox="0 0 20 20" className="aspect-square w-full text-ink">
                  {i < bloc ? <rect width="20" height="20" fill="currentColor" />
                    : <circle cx="10" cy="10" r="9" stroke="currentColor" strokeWidth="2" fill="none" />}
                </svg>
              ))}
            </div>
            <p><strong>{bloc} solid squares</strong> · All six Republican appointees formed the majority. All three Democratic appointees dissented.</p>
            <p><strong>{cross} open circles</strong> · Appointees of both parties joined the majority.</p>
            {missing > 0 && <p>The chart omits {missing} {missing === 1 ? 'decision' : 'decisions'} we could not classify from the individual votes.</p>}
          </>
        )}
      </div>
      <p className="text-xs text-ink-secondary">
        Each mark represents one decision. We group justices by the party of the president who appointed them.
        This is a proxy for ideology. The Supreme Court Database records the votes, issue area and legal basis.
        “All” also includes cases outside the constitutional and federal statute categories.
      </p>
    </Card>
  );
}
