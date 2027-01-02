import type { RulePostureBanner } from '../../types/entities';
import { CivicLink } from '../CivicLink';
import { ExternalLink } from '../ui/ExternalLink';
import { Notice } from '../ui/Notice';
import { StatusBadge } from '../ui/StatusBadge';

export function RuleLegalPostureBanner({ banner }: { banner: RulePostureBanner }) {
  return (
    <Notice
      tone={banner.tone}
      role={banner.tone === 'err' ? 'alert' : 'note'}
      className="mt-4"
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {banner.badgeLabel && (
            <StatusBadge tone={banner.tone}>{banner.badgeLabel}</StatusBadge>
          )}
          <span className="font-semibold text-ink">{banner.heading}</span>
        </div>
        <p className="text-sm leading-relaxed">{banner.message}</p>
        {banner.links && banner.links.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5 text-sm">
            {banner.links.map((item) =>
              item.destination ? (
                <CivicLink
                  key={`${item.label}-dest`}
                  text={item.label}
                  destination={item.destination}
                  className="font-semibold underline underline-offset-2"
                />
              ) : item.href ? (
                <ExternalLink key={`${item.label}-${item.href}`} href={item.href} compact>
                  {item.label}
                </ExternalLink>
              ) : null
            )}
          </div>
        )}
      </div>
    </Notice>
  );
}
