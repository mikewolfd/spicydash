import { useField } from '@formspec-org/react/hooks';
import { SelectField, TextInput } from '../ui/ControlRow';

/** Formspec's own message for an empty required answer is the one word "Required". */
const REQUIRED_MESSAGE = 'Fill this in so we know what to look at.';

/** One question of the form, drawn from its Formspec definition with the site's own controls. */
export function ReportField({ path }: { path: string }) {
  const field = useField(path);
  if (!field.visible) return null;

  const id = `report-${path}`;
  const error = field.touched && field.error ? field.error : null;
  const describedBy = [field.hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  const control = {
    id,
    name: path,
    value: String(field.value ?? ''),
    onBlur: field.touch,
    onChange: (e: { target: { value: string } }) => field.setValue(e.target.value),
    'aria-required': field.required,
    'aria-invalid': error !== null,
    'aria-describedby': describedBy || undefined,
  };

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        {field.label}
        {!field.required && <span className="font-normal text-ink-secondary"> (optional)</span>}
      </label>
      {field.hint && (
        <p id={`${id}-hint`} className="mt-0.5 text-sm text-ink-secondary">
          {field.hint}
        </p>
      )}
      {field.dataType === 'choice' ? (
        <SelectField {...control} className="mt-1.5 w-full">
          {field.options.map((option) => (
            <option key={String(option.value)} value={String(option.value)}>
              {option.label}
            </option>
          ))}
        </SelectField>
      ) : field.dataType === 'text' ? (
        <textarea
          {...control}
          rows={4}
          className="mt-1.5 block w-full rounded-md border border-line-strong bg-card px-3 py-2 font-sans text-base sm:text-sm text-ink focus:border-accent-line"
        />
      ) : (
        <TextInput {...control} autoComplete="off" className="mt-1.5 w-full" />
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-err-ink">
          {error === 'Required' ? REQUIRED_MESSAGE : error}
        </p>
      )}
    </div>
  );
}
