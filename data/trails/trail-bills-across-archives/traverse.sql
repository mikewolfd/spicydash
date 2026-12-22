-- Bills found in both the bill records and the congressional hearing archive, with the number
-- of committee meetings that list each one as a subject.
-- Example query for DuckDB. The site does not run or read this file.
-- bills_in_both is the full overlap; the 25 bills on the most meeting agendas are shown.
-- Meetings recorded as not held are left out.
-- Every table is pinned to a published release, so the result does not change between runs.
INSTALL httpfs; LOAD httpfs;

WITH agenda AS (
  SELECT event_id, unnest(subject_keys) AS bill_id
  FROM read_parquet('https://congressional-data.spicygov.ai/viewer-publications/releases/c190b3e667fdb0d2e2a0624575b38ad38fc28760937706c88f85fcc906815b1a/meetings.parquet')
  WHERE NOT coalesce(not_held, false)
),
meetings_per_bill AS (
  SELECT bill_id, count(DISTINCT event_id) AS committee_meetings
  FROM agenda
  GROUP BY bill_id
)
SELECT
  b.bill_id,
  b.title,
  coalesce(m.committee_meetings, 0) AS committee_meetings_in_archive,
  count(*) OVER () AS bills_in_both
FROM read_parquet('https://data.spicygov.ai/generations/bill-family/455c6f82affa010ec0f675055060cc437a070516b7b2a26a7fb8e2e676956d6c/congress_bills.parquet') AS b
JOIN read_parquet('https://congressional-data.spicygov.ai/viewer-publications/releases/c190b3e667fdb0d2e2a0624575b38ad38fc28760937706c88f85fcc906815b1a/bills.parquet') AS h
  ON h.bill_id = b.bill_id
LEFT JOIN meetings_per_bill AS m
  ON m.bill_id = b.bill_id
ORDER BY committee_meetings_in_archive DESC, b.bill_id
LIMIT 25;
