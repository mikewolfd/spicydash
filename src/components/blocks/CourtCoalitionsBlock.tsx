import { useId, useState } from 'react';
import type { CourtCoalitions } from '../../types/visualizations';
import { formatUtcShortDate } from '../../utils/civicPrimitives';
import { courtListenerSearchUrl } from '../../utils/officialUrlComposer';
import { CivicLink } from '../CivicLink';
import { Card } from '../ui/Card';
import { SelectField } from '../ui/ControlRow';
import { ExternalLink } from '../ui/ExternalLink';
import { FilterChip } from '../ui/FilterChip';
import { SectionHeader } from '../ui/SectionHeader';

const choices = ['All', 'Constitutional', 'Statutory'] as const;
type Decision = CourtCoalitions['cases'][number];

function share(era: CourtCoalitions['recent']) {
  return `${era.sixThree} of ${era.decisions.toLocaleString('en-US')} decisions (${(100 * era.sixThree / era.decisions).toFixed(1)}%)`;
}

function CaseLink({ decision }: { decision: Decision }) {
  const title = decision.caseName || decision.usCite || 'Case name not reported';
  return decision.caseId ? (
    <CivicLink text={title} explicitArchetype="court-case" explicitKey={decision.caseId}
      className="font-semibold">{title}</CivicLink>
  ) : <strong>{title}</strong>;
}

function CaseReceipt({ decision, id }: { decision: Decision; id: string }) {
  const { term, dateDecision, usCite, docket, caseName, majorityJustices, dissentJustices } = decision;
  const query = usCite || caseName;
  return (
    <div id={id} aria-live="polite" aria-atomic="true" className="space-y-1 rounded-md bg-subtle p-3 break-words">
      <CaseLink decision={decision} />
      <p>{term} term{dateDecision && ` · Decided ${formatUtcShortDate(dateDecision)}`}
        {usCite && ` · ${usCite}`}{docket && ` · Docket ${docket}`}</p>
      <p>{decision.issue} · {decision.law}</p>
      <p><strong>Majority</strong> · {majorityJustices.join(', ')}</p>
      <p><strong>Dissent</strong> · {dissentJustices.join(', ')}</p>
      {query && <ExternalLink href={courtListenerSearchUrl(query)}
        ariaLabel={`Search CourtListener for ${query}`}>Search CourtListener</ExternalLink>}
    </div>
  );
}

function DecisionsTable({ cases }: { cases: Decision[] }) {
  return (
    <details>
      <summary className="min-h-11 cursor-pointer py-3 font-semibold text-link">
        Show all {cases.length} {cases.length === 1 ? 'decision' : 'decisions'} as a table
      </summary>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="6–3 decision records">
        <table className="w-full text-left">
          <caption className="sr-only">Supreme Court 6–3 decisions in this selection</caption>
          <thead><tr>
            <th scope="col" className="py-2 pr-3">Case and term</th>
            <th scope="col" className="pr-3">Majority</th>
            <th scope="col">Dissent</th>
          </tr></thead>
          <tbody>{cases.map((row, i) => (
            <tr key={row.caseId || i} className="border-t border-line align-top">
              <th scope="row" className="py-2 pr-3 font-normal">
                <CaseLink decision={row} />
                <span className="block">{row.term} term · {row.issue} · {row.law}</span>
                {row.coalition === 'unknown' && <span className="block">Unclassified</span>}
              </th>
              <td className="py-2 pr-3">{row.majorityJustices.join(', ') || 'Not reported'}</td>
              <td className="py-2">{row.dissentJustices.join(', ') || 'Not reported'}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </details>
  );
}

export function CourtCoalitionsBlock({ data }: { data: CourtCoalitions }) {
  const [law, setLaw] = useState<typeof choices[number]>('All');
  const [issue, setIssue] = useState('');
  const [selected, setSelected] = useState<Decision>();
  const panelId = useId();
  if (!data.recent.decisions) return null;
  const issues = [...new Set(data.cases.map((row) => row.issue))].sort();
  const cases = data.cases.filter((row) => (law === 'All' || row.law === law) && (!issue || issue === row.issue));
  const bloc = cases.filter((row) => row.coalition === 'bloc');
  const cross = cases.filter((row) => row.coalition === 'cross');
  const marks = [...bloc, ...cross];
  const missing = cases.length - marks.length;
  const current = selected && marks.includes(selected) ? selected : marks[0];
  function showCase(row: Decision) {
    setSelected(row);
    // The panel can be a screen away on a phone. Activation also gives keyboard
    // users a direct path to the record without tabbing back through the grid.
    document.getElementById(panelId)?.querySelector('a')?.focus();
  }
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
      <div className="space-y-2 text-sm">
        {cases.length === 0 ? <p role="status">No 6–3 decisions in this selection.</p> : (
          <>
            {current && <p className="font-semibold" aria-live="polite">
              Of {missing > 0 ? `${marks.length} classified 6–3 decisions` : `${cases.length} decisions`} since the 2020 term, {cross.length} had a majority with appointees of both parties.
            </p>}
            {current && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                <div className="space-y-2 min-w-0">
                  <p>Choose a mark to see the case and how each justice voted.</p>
                  <div role="group" aria-label="6–3 decisions" className="grid max-w-md grid-cols-5 py-1 sm:grid-cols-10">
                    {marks.map((row) => (
                      <button key={row.caseId} type="button" aria-controls={panelId} aria-pressed={current === row}
                        aria-label={`${row.caseName || row.caseId}, ${row.term} term, ${row.coalition === 'bloc' ? 'all six Republican appointees' : 'appointees of both parties'} in the majority`}
                        onFocus={() => setSelected(row)} onClick={() => showCase(row)}
                        className="grid size-11 cursor-pointer place-items-center rounded-sm text-ink hover:bg-subtle aria-pressed:bg-tint aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-ink sm:size-8">
                        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5">
                          {row.coalition === 'bloc' ? <rect width="20" height="20" fill="currentColor" />
                            : <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="2" fill="none" />}
                        </svg>
                      </button>
                    ))}
                  </div>
                  <p><strong>{bloc.length} solid squares</strong> · All six Republican appointees formed the majority. All three Democratic appointees dissented.</p>
                  <p><strong>{cross.length} open circles</strong> · Appointees of both parties joined the majority.</p>
                </div>
                <div className="min-w-0">
                  <CaseReceipt decision={current} id={panelId} />
                </div>
              </div>
            )}
            {missing > 0 && <p>The chart omits {missing} {missing === 1 ? 'decision' : 'decisions'} we could not classify from the individual votes.</p>}
            <DecisionsTable cases={cases} />
          </>
        )}
      </div>
      <p className="text-xs text-ink-secondary">
        We group justices by the party of the president who appointed them—a record fact, not a measure of a justice's ideology or legal reasoning.
        6–3 counts include only full-court nine-justice decisions. The Supreme Court Database records the votes, issue area and legal basis.
        “All” also includes cases outside the constitutional and federal statute categories.
      </p>
    </Card>
  );
}
