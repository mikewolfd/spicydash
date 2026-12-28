import { SelectField } from '../ui/ControlRow';

export interface PathLimits {
  minHops: 1 | 2;
  asOfYear?: number;
}

export function PathControls({ limits, onChange }: { limits: PathLimits; onChange: (limits: PathLimits) => void }) {
  const year = new Date().getUTCFullYear();
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      <label className="inline-flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={limits.minHops === 2}
          onChange={(event) => onChange({ ...limits, minHops: event.target.checked ? 2 : 1 })} />
        Skip direct links
      </label>
      <label className="inline-flex items-center gap-2">
        As of year
        <SelectField className="min-h-11!" value={limits.asOfYear ?? ''}
          onChange={(event) => onChange({ ...limits, asOfYear: Number(event.target.value) || undefined })}>
          <option value="">Current</option>
          {Array.from({ length: year - 1900 + 1 }, (_, index) => <option key={index}>{year - index}</option>)}
        </SelectField>
      </label>
    </div>
  );
}
