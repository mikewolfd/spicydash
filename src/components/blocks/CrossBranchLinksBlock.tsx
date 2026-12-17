import { ArrowRight } from 'lucide-react';
import { BRANCH_META } from '../../data/civicGraph';
import {
  BranchKey,
  CivicRecord,
} from '../../types/civic';
import { countLinksByBranch, ResolvedCrossLink } from '../../utils/search';

const CONSTELLATION_NODES: { key: BranchKey; x: number; label: string }[] = [
  { key: 'legislative', x: 45, label: 'Congress' },
  { key: 'executive', x: 135, label: 'Agencies' },
  { key: 'judicial', x: 225, label: 'Courts' },
  { key: 'money', x: 315, label: 'Money' },
];

interface CrossBranchLinksBlockProps {
  title?: string;
  subtitle?: string;
  selfBranch?: BranchKey;
  record?: CivicRecord;
  resolvedLinks?: ResolvedCrossLink[];
  directRecords?: CivicRecord[];
  onOpenRecord: (record: CivicRecord) => void;
}

export function CrossBranchLinksBlock({
  title = 'Cross-Branch Connections',
  subtitle = 'Click any connected person, bill, agency, court case, or organization to open its dashboard.',
  selfBranch,
  record,
  resolvedLinks,
  directRecords,
  onOpenRecord,
}: CrossBranchLinksBlockProps) {
  const linkCounts = record ? countLinksByBranch(record) : null;

  const totalCount = resolvedLinks
    ? resolvedLinks.length
    : directRecords
      ? directRecords.length
      : 0;

  if (totalCount === 0) return null;

  return (
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
          {title}
        </h2>
        <span className="font-mono text-xs text-[#6c7d72] tabular-nums">
          {totalCount} linked
        </span>
      </div>
      <p className="mt-1 text-xs text-[#4f6055]">{subtitle}</p>

      {linkCounts && selfBranch && (
        <div className="mt-4 rounded-lg border border-[#dfe5dc] bg-[#fcfcf7] px-2 py-2.5">
          <svg
            viewBox="0 0 360 88"
            className="w-full h-auto"
            role="img"
            aria-label="Branch connection overview showing linked records across Congress, Agencies, Courts, and Money"
          >
            <line
              x1="45"
              y1="36"
              x2="315"
              y2="36"
              stroke="#c6d2c5"
              strokeWidth="1.5"
            />
            {CONSTELLATION_NODES.map((node) => {
              const isSelf = selfBranch === node.key;
              const count = linkCounts[node.key];
              const hasActivity = isSelf || count > 0;
              const fill = hasActivity
                ? BRANCH_META[node.key].nodeFill
                : '#c6d2c5';

              return (
                <g key={node.key}>
                  {isSelf && (
                    <circle
                      cx={node.x}
                      cy="36"
                      r="18"
                      fill="none"
                      stroke={fill}
                      strokeWidth="1.5"
                      strokeDasharray="3 2"
                    />
                  )}
                  <circle cx={node.x} cy="36" r="13" fill={fill} />
                  <text
                    x={node.x}
                    y="36"
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#FFFFFF"
                    fontSize="11"
                    fontFamily="IBM Plex Mono, monospace"
                    fontWeight="600"
                  >
                    {isSelf ? (count > 0 ? `+${count}` : '✳') : count}
                  </text>
                  <text
                    x={node.x}
                    y="68"
                    textAnchor="middle"
                    fill={hasActivity ? '#1a211d' : '#8a9a8e'}
                    fontSize="11"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                    fontWeight={isSelf ? '700' : '500'}
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      <ul className="mt-4 divide-y divide-[#edf1eb]">
        {resolvedLinks
          ? resolvedLinks.map(({ link, target }) => {
              const targetMeta = BRANCH_META[target.branch];
              return (
                <li key={target.id}>
                  <button
                    type="button"
                    onClick={() => onOpenRecord(target)}
                    aria-label={`Open linked dashboard for ${target.name}`}
                    className="group -mx-2 flex w-[calc(100%+1rem)] items-start justify-between gap-3 rounded-md px-2 py-3 text-left transition-colors hover:bg-[#f3f6f1] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
                        <span className={`font-semibold ${targetMeta.textClass}`}>
                          {targetMeta.shortLabel}
                        </span>
                        <span className="text-[#9fb0a3]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#4f6055]">{link.role}</span>
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-[#1a211d] group-hover:text-[#245c3a]">
                        {target.name}
                      </div>
                      <div className="mt-0.5 text-xs leading-relaxed text-[#6c7d72]">
                        {link.plainWhy}
                      </div>
                    </div>
                    <ArrowRight
                      className="mt-1 h-4 w-4 shrink-0 text-[#6c7d72] transition-transform group-hover:translate-x-0.5 group-hover:text-[#245c3a]"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })
          : (directRecords || []).map((target) => {
              const targetMeta = BRANCH_META[target.branch];
              return (
                <li key={target.id}>
                  <button
                    type="button"
                    onClick={() => onOpenRecord(target)}
                    aria-label={`Open dashboard for ${target.name}`}
                    className="group -mx-2 flex w-[calc(100%+1rem)] items-start justify-between gap-3 rounded-md px-2 py-3 text-left transition-colors hover:bg-[#f3f6f1] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
                        <span className={`font-semibold ${targetMeta.textClass}`}>
                          {targetMeta.shortLabel}
                        </span>
                        <span className="text-[#9fb0a3]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#4f6055]">{target.kind}</span>
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-[#1a211d] group-hover:text-[#245c3a]">
                        {target.name}
                      </div>
                      <div className="mt-0.5 text-xs leading-relaxed text-[#6c7d72] line-clamp-2">
                        {target.subtitle}
                      </div>
                    </div>
                    <ArrowRight
                      className="mt-1 h-4 w-4 shrink-0 text-[#6c7d72] transition-transform group-hover:translate-x-0.5 group-hover:text-[#245c3a]"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
      </ul>
    </section>
  );
}
