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
      <ol className="flex max-[420px]:flex-wrap items-center gap-x-1.5 min-w-0">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li
              key={`${item.label}-${idx}`}
              className={`inline-flex max-w-full items-center gap-1.5 ${isLast ? 'min-w-0' : 'shrink-0'}`}
            >
              {idx > 0 && (
                <span aria-hidden="true" className="text-ink-muted select-none">
                  /
                </span>
              )}
              {isLast ? (
                <span
                  aria-current="page"
                  title={item.label}
                  className="min-w-0 truncate font-medium text-ink"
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
