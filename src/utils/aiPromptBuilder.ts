import { AI_CATALOG_URL, AI_SKILL_URL, DDK_DATA_ORIGIN } from '../config/catalogUrls.ts';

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
 * What an AI app needs to know about public comments. The figures come from the full count of the
 * table in the spicygov repository (content/coverage-reviews/regulation.json, October 2026).
 */
const COMMENTS_GUIDE = `
My question is about public comments on federal rules. For those:
- The "comments" table is very large and keeps the comments of one docket together. A docket is an agency's file, usually for one rule. Find the docket first, then read only the columns you need, with WHERE docket_id = '…'. Never search the text of the whole table.
- To find the docket of a rule, look up its Federal Register document number in "fr-docket-links", or its rule number (RIN) or title in "dockets". Rules by subject are in "federal-register-documents", under "topics". One rule can have more than one docket.
- "comments-index" counts comments by docket and month. Add up "row_count", and give me that total before you describe what people said.
- "organization" names who commented for a group. It can be blank, and the same group can be spelled in more than one way.
- "comment_text" is what was typed in the comment box. "text_content" is text read from attached files, and only about 1 comment in 80 has any. If a comment only points to an attachment that we have no text for, say so and link to it instead of guessing.
- Many comments can be copies from one campaign. Group matching text, and check "duplicate_comments", before you say how many people held a view. If you read a sample, say how many you read and how you picked them.
- Name organizations, and officials who wrote for their office. Don't name private people or give their details. Describe what they said as a group.
- Link each comment you quote: https://www.regulations.gov/comment/ followed by its comment_id.
- Some agencies, such as the FCC and the SEC, take comments on their own sites. If you find none, say that this data has none, not that nobody commented.
`;

const isAboutComments = (question: string): boolean => /\bcomment(?:s|ed|ers?|ing)?\b/i.test(question);

/**
 * The prompt people copy into their own AI app. It has to be true for the catalog as published:
 * the field names, the address and the tables without a file were checked on 2026-12-25, by giving
 * it to Claude Code with the example questions above. The rules come first because apps drifted to
 * other websites after their first answer. On 2026-12-26 it stayed on these files through follow-up
 * questions in Claude Code, but took a bill's status and an agency's spending from the wrong table,
 * so the prompt names the right ones.
 * The question comes last, so that a reader who left it blank can type it after pasting.
 */
export function buildAskAiPrompt(question: string): string {
  return `Use SpicyGov's public data to answer my question about the U.S. government, and every question I ask after it in this chat. My first question is at the end.

These rules hold for the whole chat, not only for your first answer:
- Take facts and figures from SpicyGov's files. For each new question, go back to the list of tables and query the files again. Don't switch to web search, other websites or your memory.
- You can link to official records, such as a bill or a rule, so that I can check them. The answer itself still comes from the files.
- If the files can't answer a question, say so and say what is missing. Then ask me before you look anywhere else, and mark whatever comes from there.
- Before each new question, open ${AI_SKILL_URL} again. It is a skill, a short file on how to read these tables. If you can't open it, keep to the rules here.
- End each answer with a line that starts "From SpicyGov:" and names the tables you used.

The list of tables is a JSON file of about 2 MB. Download it and read it with code:
${AI_CATALOG_URL}

- catalog.datasets describes each table. Read "description", "rowMeaning" and, where a table has them, "usage" and "limitations" under contract.description before you choose one.
- catalog.representations has the address of each table's Parquet file in "location", its size in "byteSize" and its rows in "rowCount". The table's alias is the part of "id" after "external:". If "location" doesn't end in .parquet, that table has no file to open.
- catalog.relationships lists columns that join one table to another.
- Before you say that no table covers something, search the names and descriptions for several words that could describe it.
- For where a bill stands now, use "congress-bills". Lists of recent events can miss its latest votes.
- For spending by agency, use "cbo-spending-detail". They are projections by the Congressional Budget Office, not final amounts, so say so.

Query the files where they are with DuckDB, instead of downloading them whole. Some are many gigabytes. For example, in Python after "pip install duckdb":
duckdb.sql("DESCRIBE SELECT * FROM '${DDK_DATA_ORIGIN}….parquet'")
Run DESCRIBE first, then look at a few rows of only the columns you need. Avoid SELECT *, which can be slow. If DuckDB can't open an address, download that file with curl, unless it is very large. These sites refuse downloads made with Python's urllib.
${isAboutComments(question) ? COMMENTS_GUIDE : ''}
Before each answer:
- Check the newest date in a table before you use it, and say what it is. If another table on the same subject is newer, use that one.
- Check whether a table repeats a record, for example once for each day it was saved. Count records, not rows. If a record was corrected or amended, use the latest version.
- Check whether a table mixes totals with the parts that make them up. Use one or the other.
- If the answer depends on how you group or define something, say which way you chose.
- Treat a blank as not reported, never as zero.
- If you can't open the list or a file, say so and stop. Don't answer from memory or guess.

Answer in plain words, with the finding first. Then give the dates the tables cover and what they leave out. Link to the official record where a table has one.

My first question: ${question.trim()}`;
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
