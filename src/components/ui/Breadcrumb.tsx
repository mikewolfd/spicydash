import { isPlainLeftClick } from '../../utils/destinationModel';

export interface BreadcrumbItem {
  label: string;
  href?: string;
  onClick?: () => void;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
  className?: string;
}

export function Breadcrumb({ items, className = '' }: BreadcrumbProps) {
  if (items.length === 0) return null;
  return (
    <nav
      aria-label="Breadcrumb"
      className={`min-w-0 text-xs sm:text-sm text-ink-secondary ${className}`.trim()}
    >
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li
              key={`${item.label}-${idx}`}
              className="inline-flex min-w-0 items-center gap-1.5"
            >
              {idx > 0 && (
                <span aria-hidden="true" className="text-ink-muted select-none">
                  /
                </span>
              )}
              {isLast ? (
                <span
                  aria-current="page"
                  className="font-medium text-ink break-words min-w-0"
                >
                  {item.label}
                </span>
              ) : item.href ? (
                <a
                  href={item.href}
                  onClick={(e) => {
                    if (!item.onClick || !isPlainLeftClick(e)) return;
                    e.preventDefault();
                    item.onClick();
                  }}
                  className="inline-flex min-h-11 min-w-6 sm:min-h-7 items-center text-link underline-offset-2 hover:underline rounded-sm break-words"
                >
                  {item.label}
                </a>
              ) : (
                <span className="break-words min-w-0">{item.label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
