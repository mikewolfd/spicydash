import { SITE_ADDRESS, SITE_NAME } from '../data/siteName.ts';

export interface VerifiedBriefInput {
  title: string;
  pageUrl?: string;
  updatedDate?: string;
  summary?: string;
  question?: string;
  caveats?: readonly string[];
  citations?: readonly { label: string; url?: string }[];
  tables?: readonly { name: string; role?: string; parquetUrl?: string }[];
  reproduceSql?: string;
  exportedAt?: Date;
}

/**
 * Formats a self-contained, firewall-safe Markdown Verified Brief ready to drop into
 * enterprise Copilot, Claude, ChatGPT, or email with zero external domain allowlisting.
 */
export function buildVerifiedBriefMarkdown(input: VerifiedBriefInput): string {
  const exportedIso = (input.exportedAt ?? new Date()).toISOString().slice(0, 10);
  const lines: string[] = [
    `# ${input.title.trim() || `${SITE_NAME} Brief`}`,
    '',
    `- **Source:** ${SITE_NAME} (independent public-records index, not a U.S. government site)`,
    `- **Page URL:** ${input.pageUrl?.trim() || SITE_ADDRESS}`,
    `- **Exported:** ${exportedIso}`,
  ];

  if (input.updatedDate?.trim()) {
    lines.push(`- **Data refreshed:** ${input.updatedDate.trim()}`);
  }

  if (input.question?.trim()) {
    lines.push('', '## Question', '', input.question.trim());
  }

  if (input.summary?.trim()) {
    lines.push('', '## Key context', '', input.summary.trim());
  }

  const caveats = (input.caveats ?? []).map((c) => c.trim()).filter(Boolean);
  lines.push('', '## Coverage & caveats', '');
  if (caveats.length > 0) {
    for (const caveat of caveats) lines.push(`- ${caveat}`);
  } else {
    lines.push('- Verify official legal status and latest filings at the linked primary .gov sources before relying on these figures.');
  }

  const citations = (input.citations ?? []).filter((c) => c.label.trim());
  if (citations.length > 0) {
    lines.push('', '## Official citations', '');
    for (const cite of citations) {
      lines.push(cite.url ? `- [${cite.label.trim()}](${cite.url.trim()})` : `- ${cite.label.trim()}`);
    }
  }

  const tables = (input.tables ?? []).filter((t) => t.name.trim());
  if (tables.length > 0) {
    lines.push('', '## Source tables', '');
    for (const tbl of tables) {
      const role = tbl.role?.trim() ? ` — ${tbl.role.trim()}` : '';
      const url = tbl.parquetUrl?.trim() ? ` (${tbl.parquetUrl.trim()})` : '';
      lines.push(`- \`${tbl.name.trim()}\`${role}${url}`);
    }
  }

  if (input.reproduceSql?.trim()) {
    lines.push('', '## Reproduce with DuckDB SQL', '', '```sql', input.reproduceSql.trim(), '```');
  }

  lines.push(
    '',
    '---',
    `Note: Paste or attach this brief in any AI app or email. Keep answers strictly grounded in the linked primary records and cite dates and caveats.`,
    ''
  );

  return lines.join('\n');
}

export function buildBriefFilename(title: string, date: Date = new Date()): string {
  const iso = date.toISOString().slice(0, 10);
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'brief';
  return `govdataatlas-${slug}-${iso}.md`;
}
