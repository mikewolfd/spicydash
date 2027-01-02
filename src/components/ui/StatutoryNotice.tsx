import { STATUTORY_NOTICES, type StatutoryNoticeKind } from '../../data/complianceNotices';
import { ExternalLink } from './ExternalLink';
import { Notice } from './Notice';

export interface StatutoryNoticeProps {
  kind: StatutoryNoticeKind;
  compact?: boolean;
  className?: string;
}

/**
 * Reusable statutory restriction and accounting disclosure block.
 * Placed directly above regulated exports (STOCK Act / OGE, FEC, LDA).
 */
export function StatutoryNotice({ kind, compact = false, className = '' }: StatutoryNoticeProps) {
  const copy = STATUTORY_NOTICES[kind];
  return (
    <Notice
      tone={kind === 'lda_accounting' ? 'info' : 'warn'}
      role="note"
      title={`${copy.heading} (${copy.citation})`}
      className={`${compact ? 'px-3 py-2 text-xs' : ''} ${className}`.trim()}
    >
      <p className={compact ? 'leading-snug' : 'leading-relaxed'}>
        {copy.body}
        {copy.officialHref && copy.officialLabel && (
          <>
            {' '}
            <ExternalLink
              href={copy.officialHref}
              variant="plain"
              className="inline-flex items-center gap-1 whitespace-nowrap font-semibold underline underline-offset-2"
            >
              {copy.officialLabel}
            </ExternalLink>
          </>
        )}
      </p>
    </Notice>
  );
}
