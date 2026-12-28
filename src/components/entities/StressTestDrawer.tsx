import { useEffect, useState } from 'react';
import { QUESTIONS, stressTest, type Check } from '../../utils/entities/graphFindings';
import { Button } from '../ui/Button';
import { EvidenceDrawer } from '../ui/EvidenceDrawer';
import { RecordCredits } from '../ui/RecordEvidence';
import { StatusBadge } from '../ui/StatusBadge';

interface Props { recordId: string; oneMode?: boolean }

export function StressTestDrawer({ recordId, oneMode = false }: Props) {
  return (
    <EvidenceDrawer title="Stress-Test This Finding" label="Check if this holds up">
      <Checks key={recordId} recordId={recordId} oneMode={oneMode} />
    </EvidenceDrawer>
  );
}

function Checks({ recordId, oneMode }: Required<Props>) {
  const [selected, setSelected] = useState<Check>();
  return (
    <>
      {(Object.keys(QUESTIONS) as Check[]).map((check) => (
        <div key={check}>
          <Button className="sm:whitespace-normal! sm:h-auto!" disabled={check === 'expand_bridge' && !oneMode}
            aria-pressed={check === selected} onClick={() => setSelected(check)}>{QUESTIONS[check]}</Button>
          {check === 'expand_bridge' && !oneMode && (
            <p className="mt-1 text-xs text-ink-secondary">This check needs a network that compares one kind of record with its peers.</p>
          )}
          {check === selected && <Answer recordId={recordId} oneMode={oneMode} check={check} />}
        </div>
      ))}
    </>
  );
}

function Answer({ recordId, check, oneMode }: Required<Props> & { check: Check }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof stressTest>> | null>();
  useEffect(() => {
    const controller = new AbortController();
    stressTest(recordId, check, oneMode, { signal: controller.signal }).then(
      (data) => { if (!controller.signal.aborted) setResult(data); },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('[graph] Could not verify records', { operation: 'StressTestDrawer', errorClass: error instanceof Error ? error.name : 'unavailable' });
        setResult(null);
      }
    );
    return () => controller.abort();
  }, [recordId, check, oneMode]);
  return (
    <div role="status" className="mt-3 space-y-2">
      {result === undefined ? 'Checking the records…' : !result ? 'This check is unavailable.' : (
        <>
          <StatusBadge>{result.label}</StatusBadge>
          <p>{result.detail}</p>
          <RecordCredits credits={result.credits} />
        </>
      )}
    </div>
  );
}
