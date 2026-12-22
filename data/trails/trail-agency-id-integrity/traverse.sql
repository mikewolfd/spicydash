-- Which regulations.gov agency codes resolve to an organization, and which do not.
-- Example query for DuckDB. The site does not run or read this file.
-- Lists every code. Codes with no match come first, busiest first; total_unmatched counts them.
-- Every table is pinned to a published release, so the result does not change between runs.
INSTALL httpfs; LOAD httpfs;

WITH agency_ids AS (
  SELECT source_identifier, org_id
  FROM read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v67-37f6048f37d4/entity_identifiers.parquet')
  WHERE entity_kind = 'organization'
    AND source_system = 'regulations_gov_agency'
)
SELECT
  a.agency_code,
  i.org_id,
  o.canonical_name AS organization_name,
  a.docket_count,
  count(*) OVER () AS total_codes,
  sum(CASE WHEN i.org_id IS NULL THEN 1 ELSE 0 END) OVER () AS total_unmatched
FROM read_parquet('https://data.spicygov.ai/generations/agency-stats/277b557a33aa2aa8a54d963942300bd61439cc1bfc5cf8e51c5b3486e786afb8/agency_stats.parquet') AS a
LEFT JOIN agency_ids AS i
  ON i.source_identifier = a.agency_code
LEFT JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v67-37f6048f37d4/organizations.parquet') AS o
  ON o.org_id = i.org_id
ORDER BY (i.org_id IS NOT NULL), a.docket_count DESC, a.agency_code;
