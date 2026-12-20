import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'default' | 'compact' | 'hero';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'border border-accent-line bg-accent text-inverse hover:bg-accent-hover disabled:border-line disabled:bg-subtle disabled:text-ink-muted',
  secondary:
    'border border-line-strong bg-card text-ink hover:border-accent-line hover:bg-subtle disabled:border-line disabled:bg-subtle disabled:text-ink-muted',
  ghost:
    'border border-transparent bg-transparent text-link hover:bg-subtle disabled:text-ink-muted',
  destructive:
    'border border-err-line bg-err-solid text-inverse hover:bg-err-ink disabled:border-line disabled:bg-subtle disabled:text-ink-muted',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  default: 'min-h-11 sm:min-h-0 sm:h-9 px-3.5 text-sm',
  compact: 'min-h-11 sm:min-h-0 sm:h-7 px-2.5 text-xs sm:text-sm',
  hero: 'h-11 px-5 text-sm',
};

export function Button({
  variant = 'secondary',
  size = 'default',
  type = 'button',
  className = '',
  ref,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      data-primary-action={variant === 'primary' ? 'true' : undefined}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md font-sans font-semibold max-w-full whitespace-normal sm:whitespace-nowrap text-center py-1.5 sm:py-0 transition-colors cursor-pointer disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}
