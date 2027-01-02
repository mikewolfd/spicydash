import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { RuleActionCard as RuleActionCardData } from '../../types/entities';
import { formatUtcShortDate } from '../../utils/civicPrimitives';
import { triggerBlobDownload } from '../../utils/downloadFile';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { SelectField } from '../ui/ControlRow';
import { ExternalLink } from '../ui/ExternalLink';
import { SectionHeader } from '../ui/SectionHeader';
import { StatusBadge } from '../ui/StatusBadge';

function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function buildRuleActionCardCsv(card: RuleActionCardData, selectedState: string): string {
  const header = ['RIN', 'Document number', 'FR citation', 'Docket ID', 'Posture', 'Effective date', 'Comments close', 'Organization', 'Comment ID', 'Posted date', 'State', 'Comment URL'];
  const rows = card.commenters.filter((c) => selectedState === 'all' || c.state === selectedState);
  if (rows.length === 0) {
    return [
      header.map(csvCell).join(','),
      [
        card.rin ?? '',
        card.documentNumber ?? '',
        card.frCitation ?? '',
        card.docketId ?? '',
        card.postureLabel,
        card.effectiveDate ?? '',
        card.commentCloseDate ?? '',
        '',
        '',
        '',
        selectedState === 'all' ? '' : selectedState,
        card.regulationsUrl ?? card.frUrl ?? '',
      ].map(csvCell).join(','),
    ].join('\n');
  }
  return [
    header.map(csvCell).join(','),
    ...rows.map((c) =>
      [
        card.rin ?? '',
        card.documentNumber ?? '',
        card.frCitation ?? '',
        card.docketId ?? '',
        card.postureLabel,
        card.effectiveDate ?? '',
        card.commentCloseDate ?? '',
        c.organization,
        c.commentId,
        c.postedDate,
        c.state ?? '',
        c.url,
      ].map(csvCell).join(',')
    ),
  ].join('\n');
}

export function RuleActionCard({ card }: { card: RuleActionCardData }) {
  const [selectedState, setSelectedState] = useState('all');
  const [copied, setCopied] = useState(false);
  const filteredCommenters = card.commenters.filter(
    (c) => selectedState === 'all' || c.state === selectedState
  );
  const preview = filteredCommenters.slice(0, 8);
  const slug = (card.documentNumber || card.rin || 'rule').toLowerCase().replace(/[^a-z0-9-]+/g, '-');

  function handleDownloadCsv() {
    const csv = buildRuleActionCardCsv(card, selectedState);
    const suffix = selectedState === 'all' ? 'all-states' : selectedState.toLowerCase();
    triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `rule-action-card-${slug}-${suffix}.csv`);
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Expected: clipboard API can be unavailable in restricted browser contexts.
      setCopied(false);
    }
  }

  return (
    <Card as="section" id="rule-action-card" className="scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeader
          title="Rule-to-State Action Card"
          subtitle="Shareable compliance summary with key dates, official text links, and deduplicated organizational comments."
        />
        <StatusBadge tone={card.postureTone}>{card.postureLabel}</StatusBadge>
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-y border-line-subtle py-3 text-sm">
        <div>
          <dt className="text-xs text-ink-secondary">Identifiers</dt>
          <dd className="mt-1 font-mono text-ink break-words">
            {[card.rin && `RIN ${card.rin}`, card.documentNumber, card.frCitation].filter(Boolean).join(' · ') || 'Not reported'}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-secondary">Effective date</dt>
          <dd className="mt-1 font-medium text-ink tabular-nums">
            {card.effectiveDate ? formatUtcShortDate(card.effectiveDate) : 'Not published'}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-secondary">
            {card.commentPeriodOpen ? 'Comments open until' : 'Comments closed'}
          </dt>
          <dd className="mt-1 font-medium text-ink tabular-nums">
            {card.commentCloseDate ? formatUtcShortDate(card.commentCloseDate) : 'Not reported'}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-secondary">Docket comments</dt>
          <dd className="mt-1 font-medium text-ink tabular-nums">
            {card.totalComments !== undefined ? card.totalComments.toLocaleString('en-US') : 'Not counted'}
          </dd>
        </div>
      </dl>

      {card.phasedComplianceDates.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="text-xs font-semibold text-ink-secondary">Phased effective and compliance dates</h3>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-sm">
            {card.phasedComplianceDates.map((item) => (
              <li key={`${item.label}-${item.date}`} className="rounded-md border border-line-subtle bg-subtle px-3 py-2">
                <span className="block text-xs text-ink-secondary">{item.label}</span>
                <strong className="font-semibold text-ink tabular-nums">{formatUtcShortDate(item.date)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}

      {card.craCue && (
        <p className="rounded-md border border-line bg-subtle px-3 py-2 text-xs text-ink-secondary">
          {card.craCue}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {card.stateOptions.length > 0 && (
          <SelectField
            aria-label="Filter organizational commenters by state"
            value={selectedState}
            onChange={(e) => setSelectedState(e.target.value)}
            className="w-full sm:w-44"
          >
            <option value="all">All states</option>
            {card.stateOptions.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </SelectField>
        )}
        <Button variant="secondary" onClick={handleDownloadCsv}>
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Export state CSV</span>
        </Button>
        <Button variant="secondary" onClick={handleCopyLink}>
          {copied ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span>{copied ? 'Link copied' : 'Copy share link'}</span>
        </Button>
        {card.ecfrUrl && (
          <ExternalLink href={card.ecfrUrl} variant="secondary">Compare on eCFR.gov</ExternalLink>
        )}
        {card.regulationsUrl && (
          <ExternalLink href={card.regulationsUrl} variant="secondary">Open docket</ExternalLink>
        )}
      </div>

      {preview.length > 0 && (
        <div className="space-y-2 border-t border-line-subtle pt-3">
          <h3 className="text-xs font-semibold text-ink-secondary">
            Substantive docket digest ({filteredCommenters.length} deduplicated organizational {filteredCommenters.length === 1 ? 'commenter' : 'commenters'})
          </h3>
          <ul className="divide-y divide-line-subtle text-sm">
            {preview.map((item) => (
              <li key={item.commentId} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5">
                <span className="min-w-0 font-medium text-ink">{item.organization}</span>
                <span className="shrink-0 font-mono text-xs text-ink-secondary">
                  <ExternalLink href={item.url} mono compact>{item.commentId}</ExternalLink>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs text-ink-muted">{card.caveat}</p>
    </Card>
  );
}
