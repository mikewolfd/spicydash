-- Committee meetings held by the committees each lawmaker sat on, in the same Congress.
-- Example query for DuckDB. The site does not run or read this file.
-- This counts meetings of a lawmaker's committees and subcommittees. It is not attendance.
-- The rosters cover the 113th to 119th Congress. Meetings recorded as not held are left out.
-- Every table is pinned to a published release, so the result does not change between runs.
INSTALL httpfs; LOAD httpfs;

WITH held AS (
  SELECT event_id, congress, unnest(committees) AS committee
  FROM read_parquet('https://congressional-data.spicygov.ai/viewer-publications/releases/c190b3e667fdb0d2e2a0624575b38ad38fc28760937706c88f85fcc906815b1a/meetings.parquet')
  WHERE NOT coalesce(not_held, false)
),
committee_meetings AS (
  SELECT DISTINCT event_id, congress, committee.system_code AS system_code
  FROM held
)
SELECT
  m.bioguide_id,
  m.name AS lawmaker,
  count(DISTINCT c.event_id) AS meetings_of_their_committees
FROM read_parquet('https://congressional-data.spicygov.ai/viewer-publications/releases/c190b3e667fdb0d2e2a0624575b38ad38fc28760937706c88f85fcc906815b1a/members.parquet') AS m
JOIN read_parquet('https://congressional-data.spicygov.ai/viewer-publications/releases/c190b3e667fdb0d2e2a0624575b38ad38fc28760937706c88f85fcc906815b1a/rosters.parquet') AS r
  ON r.bioguide_id = m.bioguide_id
JOIN committee_meetings AS c
  ON c.system_code = r.system_code
 AND c.congress = r.congress
GROUP BY m.bioguide_id, m.name
ORDER BY meetings_of_their_committees DESC, lawmaker
LIMIT 25;
