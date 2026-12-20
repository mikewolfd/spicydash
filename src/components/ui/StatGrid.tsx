import { Children, isValidElement } from 'react';
import type { ReactNode } from 'react';

export interface StatGridProps {
  children: ReactNode;
  className?: string;
}

/**
 * Orphan-free responsive grid per VIS-26:
 * - N = 1: 1 col everywhere
 * - N = 2: 2 cols everywhere
 * - N = 3: 2 cols on phone (3rd spans 2), 3 cols on tablet & desktop
 * - N = 4: 2 cols on phone & tablet, 4 cols on desktop
 * - N = 5: 2 cols on phone (5th spans 2), 6 cols (3+3 / 2+2+2) on tablet, 5 equal cols on desktop (lg:grid-cols-5)
 * - N = 6: 2 cols on phone, 3 cols on tablet & desktop
 * - N > 6: 2 cols on phone, 3 cols on tablet, 4 cols on desktop
 */
export function StatGrid({ children, className = '' }: StatGridProps) {
  const items = Children.toArray(children).filter((child) => isValidElement(child));
  const count = items.length;
  if (count === 0) return null;

  let gridClass = 'grid grid-cols-1 gap-3 sm:gap-4';
  if (count === 2) {
    gridClass = 'grid grid-cols-2 gap-3 sm:gap-4';
  } else if (count === 3) {
    gridClass = 'grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4';
  } else if (count === 4) {
    gridClass = 'grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4';
  } else if (count === 5) {
    gridClass = 'grid grid-cols-2 md:grid-cols-6 lg:grid-cols-5 gap-3 sm:gap-4';
  } else if (count === 6) {
    gridClass = 'grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4';
  } else if (count > 6) {
    gridClass = 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4';
  }

  return (
    <div className={`${gridClass} ${className}`.trim()}>
      {items.map((item, idx) => {
        let spanClass = 'min-w-0';
        if (count === 3 && idx === 2) {
          spanClass = 'min-w-0 col-span-2 md:col-span-1';
        } else if (count === 5) {
          if (idx < 2) {
            spanClass = 'min-w-0 md:col-span-3 lg:col-span-1';
          } else if (idx === 4) {
            spanClass = 'min-w-0 col-span-2 md:col-span-2 lg:col-span-1';
          } else {
            spanClass = 'min-w-0 md:col-span-2 lg:col-span-1';
          }
        } else if (count > 6 && count % 2 === 1 && idx === count - 1) {
          spanClass = 'min-w-0 col-span-2 md:col-span-1';
        }
        return (
          <div key={idx} className={spanClass}>
            {item}
          </div>
        );
      })}
    </div>
  );
}
