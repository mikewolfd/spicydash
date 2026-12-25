import { AI_CATALOG_URL, DDK_DATA_ORIGIN } from '../config/catalogUrls.ts';

const PROPOSE_DASHBOARD_GITHUB_BASE =
  'https://github.com/mikewolfd/spicygov/issues/new';

/** Questions the public tables can answer, for people who are not sure what to ask. */
export const AI_EXAMPLE_QUESTIONS: readonly { label: string; question: string }[] = [
  {
    label: 'Unfixed problems',
    question:
      'Which agencies have the most open recommendations from the Government Accountability Office?',
  },
  {
    label: 'Lobbying',
    question: 'Which companies and groups spent the most on lobbying in the newest full quarter?',
  },
  {
    label: 'Drug costs',
    question: 'Which 10 prescription drugs did Medicare Part D spend the most on in the newest year?',
  },
];

/** Works in any AI app, because the reader pastes the page's own words under it. */
export const EXPLAIN_PAGE_PROMPT = `Explain the text below in plain words, for someone who doesn't follow politics.
Use only the text I pasted. If it doesn't answer something, say so instead of guessing.
Tell me what it says, why it might matter, and what it leaves out.

The text:
`;

/**
 * The prompt people copy into their own AI app. It has to be true for the catalog as published:
 * the field names, the address and the tables without a file were checked on 2026-12-25, by giving
 * it to Claude Code with the example questions above.
 * The question comes last, so that a reader who left it blank can type it after pasting.
 */
export function buildAskAiPrompt(question: string): string {
  return `Use SpicyGov's public data to answer my question about the U.S. government. My question is at the end.

The list of tables is a JSON file of about 2 MB. Download it and read it with code:
${AI_CATALOG_URL}

- catalog.datasets describes each table. Read "description", "rowMeaning" and, where a table has them, "usage" and "limitations" under contract.description before you choose one.
- catalog.representations has the address of each table's Parquet file in "location", its size in "byteSize" and its rows in "rowCount". The table's alias is the part of "id" after "external:". If "location" doesn't end in .parquet, that table has no file to open.
- catalog.relationships lists columns that join one table to another.

Query the files where they are with DuckDB, instead of downloading them whole. Some are many gigabytes. For example, in Python after "pip install duckdb":
duckdb.sql("DESCRIBE SELECT * FROM '${DDK_DATA_ORIGIN}….parquet'")
Run DESCRIBE first, then look at a few rows of only the columns you need. Avoid SELECT *, which can be slow. If DuckDB can't open an address, download that file with curl, unless it is very large.

Before you answer:
- Check the newest date in a table before you use it, and say what it is. If another table on the same subject is newer, use that one.
- Check whether a table repeats a record, for example once for each day it was saved. Count records, not rows. If a record was corrected or amended, use the latest version.
- Check whether a table mixes totals with the parts that make them up. Use one or the other.
- If the answer depends on how you group or define something, say which way you chose.
- Treat a blank as not reported, never as zero.
- If you can't open the list or a file, say so and stop. Don't answer from memory or guess.

Answer in plain words, with the finding first. Then name the tables you used, the dates they cover and what they leave out. Link to the official record where a table has one.

My question: ${question.trim()}`;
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
