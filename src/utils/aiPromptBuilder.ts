export const DEFAULT_AI_QUESTION =
  'Which agencies have the most open GAO recommendations?';

export const FEDERATION_POINTER_URL =
  'https://data.spicygov.ai/ddk-catalogs/federation/current.json';

export const SPICYGOV_POINTER_URL =
  'https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json';

export const PROPOSE_DASHBOARD_GITHUB_BASE =
  'https://github.com/mikewolfd/spicygov/issues/new';

export function isDefaultGaoQuestion(question: string): boolean {
  const normalized = question.trim().replace(/\s+/g, ' ').toLowerCase();
  const defaultNormalized = DEFAULT_AI_QUESTION.trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  return normalized === defaultNormalized;
}

export interface BuildAiPromptParams {
  question: string;
  catalogDdkUrl?: string | null;
  releaseShortId?: string | null;
}

/**
 * Builds a concise, copy-ready prompt for an external coding agent using the
 * currently resolved SpicyGov catalog.ddk.json URL and optional federation pointer.
 * Includes the GAO `listed_open=true` note only when the default GAO question is kept.
 */
export function buildAiCodingPrompt({
  question,
  catalogDdkUrl,
  releaseShortId,
}: BuildAiPromptParams): string {
  const cleanQuestion = question.trim() || DEFAULT_AI_QUESTION;
  const catalogLine = catalogDdkUrl
    ? `Primary SpicyGov catalog.ddk.json${releaseShortId ? ` (release ${releaseShortId})` : ''}: ${catalogDdkUrl}`
    : `Primary SpicyGov release pointer (resolve catalog_artifacts.remote_key to catalog.ddk.json): ${SPICYGOV_POINTER_URL}`;

  const lines: string[] = [
    `Question: ${cleanQuestion}`,
    '',
    catalogLine,
    `Related public catalogs (optional federation pointer): ${FEDERATION_POINTER_URL}`,
    '',
    'Instructions:',
    '- Inspect the catalog metadata, relevant tables, declared keys, coverage, and units before writing code.',
    '- Verify joins, row counts, and totals directly against the Parquet files; keep distinct metrics and time periods separate.',
  ];

  if (isDefaultGaoQuestion(cleanQuestion)) {
    lines.push(
      '- For GAO open recommendations, filter strictly on listed_open=true rather than stale status text, and report agency and report counts separately from gao_reports.'
    );
  }

  lines.push(
    '- Cite the catalog release ID and table names used.',
    '- Build a small responsive dashboard with clear filters, official source links, and explicit coverage gaps.'
  );

  return lines.join('\n');
}

/**
 * Builds a static GitHub new-issue URL for proposing a dashboard idea.
 * Does not transmit any user input or submit anything automatically.
 */
export function buildProposeDashboardGithubUrl(): string {
  const params = new URLSearchParams({
    title: 'Dashboard idea',
    body: [
      '### What question should this dashboard answer?',
      '',
      '',
      '### Which public records or datasets would it use?',
      '',
      '',
      '### Who would use it?',
      '',
    ].join('\n'),
  });
  return `${PROPOSE_DASHBOARD_GITHUB_BASE}?${params.toString()}`;
}
