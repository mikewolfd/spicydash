import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react';

export interface ControlRowProps {
  children: ReactNode;
  className?: string;
}

export function ControlRow({ children, className = '' }: ControlRowProps) {
  return (
    <div
      data-control-row="true"
      className={`flex flex-wrap items-center gap-2 sm:gap-3 ${className}`.trim()}
    >
      {children}
    </div>
  );
}

export interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  inputSize?: 'default' | 'hero';
}

export function TextInput({
  inputSize = 'default',
  className = '',
  ...rest
}: TextInputProps) {
  const sizeClass =
    inputSize === 'hero'
      ? 'h-11 px-3.5 text-base'
      : 'min-h-11 sm:min-h-0 sm:h-9 px-3 text-base sm:text-sm';
  return (
    <input
      className={`rounded-md border border-line-strong bg-card font-sans text-ink placeholder:text-ink-muted focus:border-accent-line disabled:border-line disabled:bg-subtle disabled:text-ink-muted ${sizeClass} ${className}`.trim()}
      {...rest}
    />
  );
}

export type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement>;

export function SelectField({ className = '', children, ...rest }: SelectFieldProps) {
  return (
    <select
      className={`min-h-11 sm:min-h-0 sm:h-9 w-full sm:w-auto rounded-md border border-line-strong bg-card px-3 font-sans text-base sm:text-sm text-ink focus:border-accent-line cursor-pointer disabled:border-line disabled:bg-subtle disabled:text-ink-muted ${className}`.trim()}
      {...rest}
    >
      {children}
    </select>
  );
}
