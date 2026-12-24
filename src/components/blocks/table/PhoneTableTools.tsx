import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useIsPhone } from '../../../hooks/useMediaQuery';
import { Button } from '../../ui/Button';

/** On a phone, a list's tools take as much room as its first rows, so they wait behind one button. */
export function PhoneTableTools({ tableTitle, inUse, children }: { tableTitle: string; inUse: boolean; children: ReactNode }) {
  const isPhone = useIsPhone();
  const toolsId = useId();
  const [isOpen, setIsOpen] = useState(inUse);
  if (!isPhone) return children;
  const Chevron = isOpen ? ChevronUp : ChevronDown;
  return (
    <>
      <Button
        className="self-start"
        aria-expanded={isOpen}
        aria-controls={toolsId}
        aria-label={`Filter, sort or download ${tableTitle}`}
        onClick={() => setIsOpen(!isOpen)}
      >
        <span>Filter, sort or download</span>
        <Chevron className="h-4 w-4 shrink-0" aria-hidden="true" />
      </Button>
      <div id={toolsId} className={isOpen ? 'flex w-full flex-wrap items-center gap-2' : 'hidden'}>
        {children}
      </div>
    </>
  );
}
