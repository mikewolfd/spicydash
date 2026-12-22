-- Public comments received by each agency, largest first.
-- Example query for DuckDB. The site does not run or read this file.
-- Agency codes that match no organization are kept, with an empty organization_name.
-- The counts are the ones published in the agency totals table.
-- Every table is pinned to a published release, so the result does not change between runs.
INSTALL httpfs; LOAD httpfs;

SELECT
  a.agency_code,
  o.canonical_name AS organization_name,
  a.comment_count,
  a.document_count,
  a.docket_count
FROM read_parquet('https://data.spicygov.ai/generations/agency-stats/277b557a33aa2aa8a54d963942300bd61439cc1bfc5cf8e51c5b3486e786afb8/agency_stats.parquet') AS a
LEFT JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v67-37f6048f37d4/organization_crosswalk.parquet') AS o
  ON o.agency_code = a.agency_code
ORDER BY a.comment_count DESC, a.agency_code
LIMIT 25;
