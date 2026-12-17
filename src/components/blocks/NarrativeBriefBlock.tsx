import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import { CivicLink } from '../CivicLink';

interface NarrativeBriefBlockProps {
  plainSummary: string;
  whyItMatters: string;
  takeaways: string[];
  identifiers?: { label: string; value: string }[];
}

export function NarrativeBriefBlock({
  plainSummary,
  whyItMatters,
  takeaways,
  identifiers = [],
}: NarrativeBriefBlockProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  function handleCopyIdentifier(val: string) {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    setCopiedId(val);
    setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
        Overview
      </h2>

      <p className="mt-3 text-[15px] leading-relaxed text-[#2c3830]">
        {plainSummary}
      </p>

      {whyItMatters && (
        <div className="mt-4 rounded-lg bg-[#f3f6f1] border border-[#dfe5dc] px-4 py-3.5">
          <div className="text-xs font-semibold text-[#245c3a]">
            Why it matters
          </div>
          <p className="mt-1 text-sm leading-relaxed text-[#2c3830]">
            {whyItMatters}
          </p>
        </div>
      )}

      {takeaways.length > 0 && (
        <div className="mt-5">
          <h3 className="text-xs font-semibold text-[#4f6055]">
            Key Takeaways
          </h3>
          <ol className="mt-3 space-y-2.5">
            {takeaways.map((point, index) => (
              <li
                key={index}
                className="flex items-start gap-2.5 text-sm leading-relaxed text-[#2c3830]"
              >
                <span className="mt-0.5 shrink-0 font-mono text-xs font-semibold text-[#245c3a] tabular-nums">
                  {index + 1}.
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {identifiers.length > 0 && (
        <div className="mt-6 border-t border-[#dfe5dc] pt-5">
          <h3 className="text-xs font-semibold text-[#4f6055]">
            Official Identifiers
          </h3>
          <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {identifiers.map((ident) => {
              const official = composeOfficialSourceLink(
                ident.value,
                ident.label
              );
              return (
                <div
                  key={ident.label}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#dfe5dc] bg-[#fcfcf7] px-3 py-2"
                >
                  <div className="min-w-0">
                    <dt className="text-[11px] font-medium text-[#6c7d72]">
                      {ident.label}
                    </dt>
                    <dd className="truncate font-mono text-xs font-semibold text-[#1a211d]">
                      <CivicLink
                        text={ident.value}
                        colKey="identifier"
                        accent
                        className="font-mono text-xs font-semibold"
                      />
                    </dd>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {official && (
                      <a
                        href={official.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={official.label}
                        title={official.label}
                        className="rounded p-1 text-[#4f6055] hover:bg-[#e9f1ea] hover:text-[#245c3a]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopyIdentifier(ident.value)}
                      aria-label={`Copy ${ident.label}`}
                      className="rounded p-1 text-[#6c7d72] hover:bg-[#e9f1ea] hover:text-[#245c3a] cursor-pointer"
                    >
                      {copiedId === ident.value ? (
                        <Check className="h-3.5 w-3.5 text-[#245c3a]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </dl>
        </div>
      )}
    </section>
  );
}
