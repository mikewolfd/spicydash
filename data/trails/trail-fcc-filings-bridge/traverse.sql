-- How far two copies of FCC filings overlap: filings in both, and filings in only one.
-- Example query for DuckDB. The site does not run or read this file.
-- The second table is a live file that changes in place, so this result moves between runs.
-- The two copies also cover different dates, so a filing in only one is not an error by itself.
INSTALL httpfs; LOAD httpfs;

WITH first_copy AS (
  SELECT DISTINCT id_submission
  FROM read_parquet('https://data.spicygov.ai/generations/fcc-filings/61f48b5941888f0c523d969581caffedb71f5f5e50efd64d75b4f3a12cad99ec/fcc_filings.parquet')
),
second_copy AS (
  SELECT DISTINCT id_submission
  FROM read_parquet('https://data.spicy-regs.dev/fcc_filings.parquet')
)
SELECT
  count(a.id_submission) AS filings_in_first_copy,
  count(b.id_submission) AS filings_in_second_copy,
  sum(CASE WHEN a.id_submission = b.id_submission THEN 1 ELSE 0 END) AS in_both,
  sum(CASE WHEN b.id_submission IS NULL THEN 1 ELSE 0 END) AS only_in_first_copy,
  sum(CASE WHEN a.id_submission IS NULL THEN 1 ELSE 0 END) AS only_in_second_copy
FROM first_copy AS a
FULL OUTER JOIN second_copy AS b
  ON b.id_submission = a.id_submission;
